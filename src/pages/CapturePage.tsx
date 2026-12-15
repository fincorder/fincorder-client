import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, PanelLeft, SquarePen } from 'lucide-react'
import { AppShell } from '../components/layout/AppShell'
import { ChatComposer, type ComposerHandle } from '../components/capture/ChatComposer'
import { ChatHome } from '../components/capture/ChatHome'
import { SuggestionRow } from '../components/capture/SuggestionRow'
import { ComposerContext } from '../context/ComposerContext'
import { useOnboarding } from '../hooks/useOnboarding'
import { VoiceModeDialog } from '../components/capture/VoiceModeDialog'
import { ConversationSidebar } from '../components/capture/ConversationSidebar'
import { MessageBubble } from '../components/capture/MessageBubble'
import { ApiError } from '../services/api/client'
import { captureTransaction, confirmCapture, fillDraft, getConversationFinancialEvents, getConversationMessages, rejectCapture, saveCaptureDraft, transcribeCaptureAudio, undoCapture } from '../services/api/capture'
import { loadResources } from '../hooks/useResources'
import { getSuggestions, notifyInboxChanged, type Suggestion } from '../services/api/agent'
import { formatMoney } from '../lib/format'
import { useAuth } from '../context/AuthContext'
import { archiveConversation, createConversation, getConversations, updateConversation } from '../services/api/conversations'
import type { CaptureLanguage, CaptureMessage, CaptureResponse, TransactionProposal } from '../types/capture'
import type { Conversation } from '../types/conversations'

const ACTIVE_CONVERSATION_KEY = 'fincorder_active_conversation'
const PAGE_SIZE = 30
const LOAD_OLDER_THRESHOLD = 160


type ScrollIntent = { kind: 'bottom'; smooth: boolean } | { kind: 'keep'; height: number; top: number } | null

function getConversationTitle(message: string) {
  const normalized = message.trim().replace(/\s+/g, ' ')
  return normalized.length > 42 ? `${normalized.slice(0, 42).trimEnd()}…` : normalized
}

/** Loads one page of messages and attaches the drafts/proposals that belong to them. */
async function loadMessagePage(conversationId: string, before?: string): Promise<CaptureMessage[]> {
  const page = await getConversationMessages(conversationId, { limit: PAGE_SIZE, before })
  const assistantIds = page.filter((message) => message.role === 'assistant').map((message) => message.id)
  const events = assistantIds.length ? await getConversationFinancialEvents(conversationId, assistantIds) : []
  const eventsByMessage = new Map(events.map((event) => [event.assistant_message_id, event]))
  return page
    .filter((message) => message.role === 'user' || message.role === 'assistant')
    .map((message) => {
      const event = eventsByMessage.get(message.id)
      return {
        id: message.id,
        role: message.role as CaptureMessage['role'],
        content: message.content,
        card: message.card,
        ...(event ? { proposal: event.extracted_data?.transactions, financialEventId: event.id, captureStatus: event.status, revision: event.revision, missingFields: event.missing_fields ?? [] } : {}),
      }
    })
}

export function CapturePage() {
  const { user } = useAuth()
  const [searchParams] = useSearchParams()
  const [resumeEventId, setResumeEventId] = useState<string>()
  const [retryContent, setRetryContent] = useState<string>()
  const requestRef = useRef<{ content: string; conversationId?: string; eventId?: string; id: string } | null>(null)
  const [messages, setMessages] = useState<CaptureMessage[]>([])
  const [hasOlder, setHasOlder] = useState(false)
  const [isLoadingOlder, setIsLoadingOlder] = useState(false)
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [conversationId, setConversationId] = useState<string>()
  const [search, setSearch] = useState('')
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [isConversationsLoading, setIsConversationsLoading] = useState(true)
  const [isCreating, setIsCreating] = useState(false)
  const [isLoadingMessages, setIsLoadingMessages] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [isVoiceModeOpen, setIsVoiceModeOpen] = useState(false)
  const [voiceSessionId, setVoiceSessionId] = useState(0)
  const [proposalSubmittingId, setProposalSubmittingId] = useState<string>()
  const [error, setError] = useState('')
  // Entries saved in this session can be undone; the toast offers it right after saving.
  const [undoable, setUndoable] = useState<Set<string>>(() => new Set())
  const [toast, setToast] = useState<{ eventId: string; text: string }>()
  const scrollRef = useRef<HTMLDivElement>(null)
  const composerRef = useRef<ComposerHandle>(null)
  const onboarding = useOnboarding(user?.id)
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [suggestionsVersion, setSuggestionsVersion] = useState(0)
  const scrollIntent = useRef<ScrollIntent>(null)
  // Messages loaded for a conversation the user has since left are dropped.
  const activeLoad = useRef<string | undefined>(undefined)
  // Set when the first message of a new chat creates it: what's on screen is already current.
  const skipLoadFor = useRef<string | undefined>(undefined)

  useEffect(() => {
    let isMounted = true
    getConversations()
      .then((nextConversations) => {
        if (!isMounted) return
        setConversations(nextConversations)
        const requestedConversationId = searchParams.get('conversation')
        const requestedEventId = searchParams.get('event')
        const storedId = requestedConversationId ?? localStorage.getItem(ACTIVE_CONVERSATION_KEY)
        if (storedId && nextConversations.some((conversation) => conversation.id === storedId)) {
          setIsLoadingMessages(true)
          setConversationId(storedId)
          if (requestedEventId) setResumeEventId(requestedEventId)
        } else {
          localStorage.removeItem(ACTIVE_CONVERSATION_KEY)
        }
      })
      .catch((requestError) => {
        if (isMounted) setError(requestError instanceof ApiError ? requestError.message : 'Could not load your chats.')
      })
      .finally(() => { if (isMounted) setIsConversationsLoading(false) })

    return () => { isMounted = false }
  }, [searchParams])

  // Opening a chat loads only its latest page, then jumps (no animation) to the bottom.
  useEffect(() => {
    activeLoad.current = conversationId
    if (!conversationId) return
    if (skipLoadFor.current === conversationId) { skipLoadFor.current = undefined; return }
    loadMessagePage(conversationId)
      .then((page) => {
        if (activeLoad.current !== conversationId) return
        scrollIntent.current = { kind: 'bottom', smooth: false }
        setMessages(page)
        setHasOlder(page.length >= PAGE_SIZE)
      })
      .catch(() => {
        if (activeLoad.current !== conversationId) return
        setConversations((current) => current.filter((conversation) => conversation.id !== conversationId))
        setConversationId(undefined)
        localStorage.removeItem(ACTIVE_CONVERSATION_KEY)
        setMessages([])
      })
      .finally(() => { if (activeLoad.current === conversationId) setIsLoadingMessages(false) })
  }, [conversationId])

  // Apply the pending scroll before paint so the user never sees the jump.
  useLayoutEffect(() => {
    const element = scrollRef.current
    const intent = scrollIntent.current
    if (!element || !intent) return
    scrollIntent.current = null
    if (intent.kind === 'keep') element.scrollTop = element.scrollHeight - intent.height + intent.top
    else element.scrollTo({ top: element.scrollHeight, behavior: intent.smooth ? 'smooth' : 'auto' })
  }, [messages, isSending, isLoadingMessages, toast])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), 6000)
    return () => window.clearTimeout(timer)
  }, [toast])

  // "Ask your agent" links from the Plan page arrive as ?ask=... and are sent once.
  const askedRef = useRef(false)
  const ask = searchParams.get('ask')
  useEffect(() => {
    if (!ask || askedRef.current || isConversationsLoading) return
    askedRef.current = true
    window.history.replaceState(null, '', '/app')
    selectConversation(undefined)
    void handleSend(ask)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, isConversationsLoading])

  // Next-best prompts from the user's data; refreshed after every reply.
  useEffect(() => {
    let active = true
    getSuggestions().then((result) => { if (active) setSuggestions(result.suggestions) }).catch(() => undefined)
    return () => { active = false }
  }, [suggestionsVersion])

  // Right after saving something, the most useful follow-up is about that category.
  const lastCategory = [...messages].reverse().find((message) => message.proposal?.length && message.captureStatus === 'completed')?.proposal?.[0]?.category
  // Until onboarding is done, the next step stays one tap away even mid-conversation.
  const onboardingChip = !onboarding.done.includes('ask')
    ? { label: 'How much did I spend today?', prompt: 'How much did I spend today?', send: true }
    : !onboarding.done.includes('plan') ? { label: 'Help me save 2,000 by June', prompt: 'Help me save 2,000 by June', send: true } : null
  const shownSuggestions = [
    ...(onboarding.done.includes('log') && onboardingChip ? [onboardingChip] : []),
    ...(lastCategory ? [{ label: `${lastCategory} this month?`, prompt: `How much have I spent on ${lastCategory} this month?`, send: true }] : []),
    ...suggestions,
  ].filter((item, index, all) => all.findIndex((other) => other.label === item.label) === index).slice(0, 4)

  // Warm the account/category/people cache so tap-to-fill choices appear instantly.
  useEffect(() => { void loadResources().catch(() => undefined) }, [])

  const loadOlder = useCallback(async () => {
    const element = scrollRef.current
    const oldest = messages[0]
    if (!conversationId || !element || !oldest || isLoadingOlder || !hasOlder || oldest.id.startsWith('user-')) return
    setIsLoadingOlder(true)
    const requestedFor = conversationId
    try {
      const page = await loadMessagePage(conversationId, oldest.id)
      if (activeLoad.current !== requestedFor) return
      scrollIntent.current = { kind: 'keep', height: element.scrollHeight, top: element.scrollTop }
      setMessages((current) => [...page, ...current])
      setHasOlder(page.length >= PAGE_SIZE)
    } catch {
      setHasOlder(false)
    } finally {
      setIsLoadingOlder(false)
    }
  }, [conversationId, hasOlder, isLoadingOlder, messages])

  function handleScroll() {
    if ((scrollRef.current?.scrollTop ?? Infinity) < LOAD_OLDER_THRESHOLD) void loadOlder()
  }

  const activeConversation = useMemo(() => conversations.find((conversation) => conversation.id === conversationId), [conversations, conversationId])

  function selectConversation(nextConversationId?: string) {
    if (isSending || proposalSubmittingId) return
    setResumeEventId(undefined)
    setRetryContent(undefined)
    setError('')
    setIsSidebarOpen(false)
    if (nextConversationId === conversationId) return
    setMessages([])
    setHasOlder(false)
    setIsLoadingMessages(Boolean(nextConversationId))
    setConversationId(nextConversationId)
    if (nextConversationId) localStorage.setItem(ACTIVE_CONVERSATION_KEY, nextConversationId)
    else localStorage.removeItem(ACTIVE_CONVERSATION_KEY)
  }

  async function handleCreateConversation() {
    if (isSending || proposalSubmittingId) return
    // An empty chat is already a fresh start; don't pile up blank conversations.
    if (!conversationId && messages.length === 0) { setIsSidebarOpen(false); return }
    setIsCreating(true)
    setError('')
    try {
      const conversation = await createConversation()
      setConversations((current) => [conversation, ...current.filter((item) => item.id !== conversation.id)])
      selectConversation(conversation.id)
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not create a new chat.')
    } finally {
      setIsCreating(false)
    }
  }

  async function handleRenameConversation(id: string, title: string) {
    setError('')
    try {
      const updatedConversation = await updateConversation(id, title)
      setConversations((current) => current.map((conversation) => conversation.id === id ? updatedConversation : conversation))
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not rename this chat.')
      throw requestError
    }
  }

  async function handleArchiveConversation(id: string) {
    const conversation = conversations.find((item) => item.id === id)
    if (!conversation || !window.confirm('Archive this chat? It will disappear from your chat list.')) return

    setError('')
    try {
      await archiveConversation(id)
      const remaining = conversations.filter((item) => item.id !== id)
      setConversations(remaining)
      if (conversationId === id) selectConversation(remaining[0]?.id)
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not archive this chat.')
    }
  }

  async function handleConfirmProposal(eventId: string, transactions: TransactionProposal[]) {
    setProposalSubmittingId(eventId)
    setError('')
    try {
      const revision = messages.find((message) => message.financialEventId === eventId)?.revision ?? 1
      const response = await confirmCapture(eventId, transactions, revision)
      setMessages((current) => current.map((message) => message.financialEventId === eventId ? { ...message, content: response.assistant_message, proposal: transactions, captureStatus: response.status, revision: response.revision } : message))
      if (resumeEventId === eventId) setResumeEventId(undefined)
      if (response.status === 'completed' && transactions.every((t) => t.operation === 'create')) setUndoable((current) => new Set(current).add(eventId))
      if (response.status === 'completed') onboarding.complete('log')
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not save this transaction.')
    } finally {
      setProposalSubmittingId(undefined)
    }
  }

  function announceSaved(eventId: string, transactions: TransactionProposal[]) {
    setUndoable((current) => new Set(current).add(eventId))
    const first = transactions[0]
    const label = transactions.length > 1 ? `${transactions.length} transactions` : `${first?.description || first?.category || 'Transaction'}${first?.amount ? ` · ${formatMoney(first.amount, first.currency || 'INR')}` : ''}`
    // The toast takes room above the composer: keep the latest message in view.
    scrollIntent.current = { kind: 'bottom', smooth: true }
    setToast({ eventId, text: `Saved ${label}` })
  }

  async function handleFill(eventId: string, field: 'account' | 'category' | 'person', value: string) {
    const message = messages.find((item) => item.financialEventId === eventId)
    if (!message) return
    setProposalSubmittingId(eventId)
    setError('')
    try {
      const response = await fillDraft(eventId, field, value, message.revision ?? 1)
      setMessages((current) => current.map((item) => item.financialEventId === eventId ? { ...item, content: response.assistant_message, proposal: response.proposed_transactions, captureStatus: response.status, revision: response.revision, missingFields: response.missing_fields } : item))
      if (resumeEventId === eventId) setResumeEventId(undefined)
      if (response.status === 'completed') { announceSaved(eventId, response.proposed_transactions); onboarding.complete('log') }
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not update this draft.')
    } finally {
      setProposalSubmittingId(undefined)
    }
  }

  async function handleUndo(eventId: string) {
    setProposalSubmittingId(eventId)
    setError('')
    setToast((current) => current?.eventId === eventId ? undefined : current)
    try {
      const response = await undoCapture(eventId)
      setMessages((current) => current.map((item) => item.financialEventId === eventId ? { ...item, content: response.assistant_message, captureStatus: response.status, revision: response.revision } : item))
      setUndoable((current) => { const next = new Set(current); next.delete(eventId); return next })
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not undo this entry.')
    } finally {
      setProposalSubmittingId(undefined)
    }
  }

  async function handleRejectProposal(eventId: string) {
    setProposalSubmittingId(eventId)
    setError('')
    try {
      const response = await rejectCapture(eventId)
      setMessages((current) => current.map((message) => message.financialEventId === eventId ? { ...message, content: response.assistant_message, captureStatus: response.status, revision: response.revision } : message))
      if (resumeEventId === eventId) setResumeEventId(undefined)
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not remove this proposal.')
    } finally {
      setProposalSubmittingId(undefined)
    }
  }

  async function handleSend(content: string, responseLanguage?: CaptureLanguage): Promise<CaptureResponse | null> {
    if (isSending) return null
    const userMessage: CaptureMessage = { id: `user-${crypto.randomUUID()}`, role: 'user', content }
    scrollIntent.current = { kind: 'bottom', smooth: true }
    setMessages((current) => [...current, userMessage])
    setError('')
    setIsSending(true)

    try {
      const previous = requestRef.current
      const request = previous && previous.content === content && previous.conversationId === conversationId && previous.eventId === resumeEventId ? previous : { content, conversationId, eventId: resumeEventId, id: crypto.randomUUID() }
      requestRef.current = request
      const response = await captureTransaction(content, conversationId, request.id, resumeEventId, responseLanguage)
      requestRef.current = null
      setRetryContent(undefined)
      setResumeEventId(undefined)
      const resolvedConversationId = response.conversation_id
      // A brand-new chat gets its id here; it must not trigger a reload of what we already show.
      if (resolvedConversationId !== conversationId) {
        skipLoadFor.current = resolvedConversationId
        setConversationId(resolvedConversationId)
      }
      localStorage.setItem(ACTIVE_CONVERSATION_KEY, resolvedConversationId)
      scrollIntent.current = { kind: 'bottom', smooth: true }
      setMessages((current) => [
        ...current.map((item) => response.financial_event_id && item.financialEventId === response.financial_event_id ? { ...item, proposal: undefined, financialEventId: undefined, captureStatus: undefined } : item),
        {
          id: response.assistant_message_id ?? `assistant-${Date.now()}`,
          role: 'assistant',
          content: response.assistant_message,
          ...(response.kind === 'answer'
            ? { card: response.card }
            : { proposal: response.proposed_transactions, financialEventId: response.financial_event_id ?? undefined, captureStatus: response.status, revision: response.revision, missingFields: response.missing_fields }),
        },
      ])

      if (response.kind !== 'answer' && response.status === 'completed' && response.financial_event_id && response.proposed_transactions.every((t) => t.operation === 'create')) {
        announceSaved(response.financial_event_id, response.proposed_transactions)
      }
      const currentConversation = conversations.find((conversation) => conversation.id === resolvedConversationId)
      if (!currentConversation || currentConversation.title === 'New Chat' || !currentConversation.title) {
        await updateConversation(resolvedConversationId, getConversationTitle(content)).catch(() => undefined)
      }
      void getConversations().then(setConversations).catch(() => undefined)
      // A save can trip a budget alert; an answer can create a proposal. Refresh the Plan badge.
      notifyInboxChanged()
      setSuggestionsVersion((version) => version + 1)
      if (response.kind === 'answer') onboarding.complete(response.card && ['proposal', 'afford', 'budgets', 'goal'].includes(response.card.kind) ? 'plan' : 'ask')
      else if (response.status === 'completed') onboarding.complete('log')
      return response
    } catch (requestError) {
      setRetryContent(content)
      setError(requestError instanceof ApiError ? requestError.message : 'Couldn\'t reach Fincorder. Check your connection and try again.')
      return null
    } finally {
      setIsSending(false)
    }
  }

  async function handleSaveDraft(eventId: string, transactions: TransactionProposal[]) {
    setProposalSubmittingId(eventId)
    setError('')
    try {
      const revision = messages.find((message) => message.financialEventId === eventId)?.revision ?? 1
      const response = await saveCaptureDraft(eventId, transactions, revision)
      setMessages((current) => current.map((message) => message.financialEventId === eventId ? { ...message, proposal: transactions, revision: response.revision } : message))
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not save draft.')
    } finally { setProposalSubmittingId(undefined) }
  }

  async function handleTranscribe(audio: File, language?: CaptureLanguage) {
    const response = await transcribeCaptureAudio(audio, language)
    return response.transcript
  }

  function openVoiceMode() {
    setVoiceSessionId((session) => session + 1)
    setIsVoiceModeOpen(true)
  }

  const isEmpty = !isLoadingMessages && messages.length === 0
  const firstName = user?.name?.split(' ')[0]

  return (
    <AppShell>
      <div className="flex h-full min-h-0">
        <ConversationSidebar
          conversations={conversations}
          activeId={conversationId}
          search={search}
          isLoading={isConversationsLoading}
          isCreating={isCreating}
          isOpen={isSidebarOpen}
          onSearch={setSearch}
          onCreate={() => void handleCreateConversation()}
          onSelect={selectConversation}
          onRename={handleRenameConversation}
          onArchive={(id) => void handleArchiveConversation(id)}
          onClose={() => setIsSidebarOpen(false)}
        />

        <ComposerContext.Provider value={{ fill: (text) => composerRef.current?.fill(text), send: (text) => { void handleSend(text) } }}>
        <section className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-12 shrink-0 items-center gap-1 border-b border-zinc-200/80 px-3 dark:border-zinc-800">
            <button type="button" aria-label="Show chats" onClick={() => setIsSidebarOpen(true)} className="icon-btn lg:hidden"><PanelLeft size={17} /></button>
            <h1 className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{activeConversation?.title || 'New chat'}</h1>
            {isSending && <span className="mr-1 text-xs text-zinc-400">Thinking…</span>}
            <button type="button" aria-label="New chat" title="New chat" disabled={isCreating} onClick={() => void handleCreateConversation()} className="icon-btn"><SquarePen size={16} /></button>
          </header>

          <div ref={scrollRef} onScroll={handleScroll} className="min-h-0 flex-1 overflow-y-auto scroll-thin">
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col px-4 py-6 sm:px-6">
              {isLoadingOlder && <div className="flex justify-center pb-4"><Loader2 size={16} className="animate-spin text-zinc-400" /></div>}
              {isLoadingMessages && <div className="flex flex-1 items-center justify-center"><Loader2 size={20} className="animate-spin text-zinc-400" /></div>}

              {isEmpty && <ChatHome firstName={firstName} done={onboarding.done} finished={onboarding.finished} onDismiss={onboarding.dismiss} />}

              {!isLoadingMessages && messages.length > 0 && (
                <div className="space-y-6">
                  {!hasOlder && <p className="text-center text-xs text-zinc-400">Start of this chat</p>}
                  {messages.map((message, index) => <MessageBubble key={message.id} message={message} isLatest={index === messages.length - 1} onConfirmProposal={(eventId, transactions) => void handleConfirmProposal(eventId, transactions)} onRejectProposal={(eventId) => void handleRejectProposal(eventId)} isProposalSubmitting={message.financialEventId === proposalSubmittingId} onSaveDraft={(eventId, transactions) => void handleSaveDraft(eventId, transactions)} onResume={setResumeEventId} isResuming={message.financialEventId === resumeEventId} onFill={(eventId, field, value) => void handleFill(eventId, field, value)} onUndo={message.financialEventId && undoable.has(message.financialEventId) ? (eventId) => void handleUndo(eventId) : undefined} />)}
                  {isSending && <div className="flex gap-1 py-2" aria-label="Fincorder is thinking"><span className="size-1.5 animate-pulse-soft rounded-full bg-zinc-400" /><span className="size-1.5 animate-pulse-soft rounded-full bg-zinc-400 [animation-delay:150ms]" /><span className="size-1.5 animate-pulse-soft rounded-full bg-zinc-400 [animation-delay:300ms]" /></div>}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 px-4 pb-4 sm:px-6">
            <div className="mx-auto w-full max-w-3xl">
              {toast && (
                <div role="status" className="mb-2 flex animate-message-in items-center justify-between gap-3 rounded-xl bg-zinc-900 px-4 py-2.5 text-sm text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900">
                  <span className="min-w-0 truncate">{toast.text}</span>
                  <button type="button" disabled={proposalSubmittingId === toast.eventId} onClick={() => void handleUndo(toast.eventId)} className="shrink-0 font-semibold underline-offset-2 hover:underline">Undo</button>
                </div>
              )}
              {(error || retryContent || resumeEventId) && (
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                  {error && <span className="text-red-600 dark:text-red-400">{error}</span>}
                  {retryContent && <button type="button" disabled={isSending} onClick={() => void handleSend(retryContent)} className="font-medium underline underline-offset-2">Try again</button>}
                  {resumeEventId && <span className="text-zinc-500 dark:text-zinc-400">Replying to a draft · <button type="button" onClick={() => setResumeEventId(undefined)} className="font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-100">start something new</button></span>}
                </div>
              )}
              {!isEmpty && <SuggestionRow suggestions={shownSuggestions} disabled={isSending} />}
              <ChatComposer ref={composerRef} disabled={isSending || isLoadingMessages || Boolean(proposalSubmittingId)} onSend={handleSend} onTranscribe={handleTranscribe} onVoiceMode={openVoiceMode} />
              <p className="mt-2 text-center text-[11px] text-zinc-400">{user?.review_transactions === false ? 'Auto-save is on. Change it in Settings.' : 'Nothing is saved until you confirm.'}</p>
            </div>
          </div>
        </section>
        </ComposerContext.Provider>
      </div>
      <VoiceModeDialog key={voiceSessionId} isOpen={isVoiceModeOpen} onClose={() => setIsVoiceModeOpen(false)} onTranscribe={handleTranscribe} onSend={handleSend} />
    </AppShell>
  )
}
