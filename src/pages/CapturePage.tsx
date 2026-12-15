import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, PanelLeft, SquarePen } from 'lucide-react'
import { AppShell } from '../components/layout/AppShell'
import { ChatComposer } from '../components/capture/ChatComposer'
import { VoiceModeDialog } from '../components/capture/VoiceModeDialog'
import { ConversationSidebar } from '../components/capture/ConversationSidebar'
import { MessageBubble } from '../components/capture/MessageBubble'
import { ApiError } from '../services/api/client'
import { captureTransaction, confirmCapture, getConversationFinancialEvents, getConversationMessages, rejectCapture, saveCaptureDraft, transcribeCaptureAudio } from '../services/api/capture'
import { useAuth } from '../context/AuthContext'
import { archiveConversation, createConversation, getConversations, updateConversation } from '../services/api/conversations'
import type { CaptureLanguage, CaptureMessage, CaptureResponse, TransactionProposal } from '../types/capture'
import type { Conversation } from '../types/conversations'

const ACTIVE_CONVERSATION_KEY = 'fincorder_active_conversation'
const PAGE_SIZE = 30
const LOAD_OLDER_THRESHOLD = 160

const EXAMPLES = ['Spent 45 on lunch today', 'Lent Rahul 500 yesterday', 'How much did I spend this month?', 'Who owes me money?']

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
        ...(event ? { proposal: event.extracted_data?.transactions, financialEventId: event.id, captureStatus: event.status, revision: event.revision } : {}),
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
  const scrollRef = useRef<HTMLDivElement>(null)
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
  }, [messages, isSending, isLoadingMessages])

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
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not save this transaction.')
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
            : { proposal: response.proposed_transactions, financialEventId: response.financial_event_id ?? undefined, captureStatus: response.status, revision: response.revision }),
        },
      ])

      const currentConversation = conversations.find((conversation) => conversation.id === resolvedConversationId)
      if (!currentConversation || currentConversation.title === 'New Chat' || !currentConversation.title) {
        await updateConversation(resolvedConversationId, getConversationTitle(content)).catch(() => undefined)
      }
      void getConversations().then(setConversations).catch(() => undefined)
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

              {isEmpty && (
                <div className="flex flex-1 flex-col items-center justify-center pb-10 text-center">
                  <h2 className="text-2xl font-semibold tracking-tight">{firstName ? `Hi ${firstName}, what happened today?` : 'What happened today?'}</h2>
                  <p className="mt-2 max-w-md text-sm text-zinc-500 dark:text-zinc-400">Tell me what you spent, lent or received, or ask about your money. English, Hindi, Tamil, Urdu or Arabic all work.</p>
                  <div className="mt-6 flex max-w-lg flex-wrap justify-center gap-2">
                    {EXAMPLES.map((example) => <button key={example} type="button" disabled={isSending} onClick={() => void handleSend(example)} className="rounded-full border border-zinc-200 px-3.5 py-1.5 text-[13px] text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800">{example}</button>)}
                  </div>
                </div>
              )}

              {!isLoadingMessages && messages.length > 0 && (
                <div className="space-y-6">
                  {!hasOlder && <p className="text-center text-xs text-zinc-400">Start of this chat</p>}
                  {messages.map((message, index) => <MessageBubble key={message.id} message={message} isLatest={index === messages.length - 1} onConfirmProposal={(eventId, transactions) => void handleConfirmProposal(eventId, transactions)} onRejectProposal={(eventId) => void handleRejectProposal(eventId)} isProposalSubmitting={message.financialEventId === proposalSubmittingId} onSaveDraft={(eventId, transactions) => void handleSaveDraft(eventId, transactions)} onResume={setResumeEventId} isResuming={message.financialEventId === resumeEventId} />)}
                  {isSending && <div className="flex gap-1 py-2" aria-label="Fincorder is thinking"><span className="size-1.5 animate-pulse-soft rounded-full bg-zinc-400" /><span className="size-1.5 animate-pulse-soft rounded-full bg-zinc-400 [animation-delay:150ms]" /><span className="size-1.5 animate-pulse-soft rounded-full bg-zinc-400 [animation-delay:300ms]" /></div>}
                </div>
              )}
            </div>
          </div>

          <div className="shrink-0 px-4 pb-4 sm:px-6">
            <div className="mx-auto w-full max-w-3xl">
              {(error || retryContent || resumeEventId) && (
                <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px]">
                  {error && <span className="text-red-600 dark:text-red-400">{error}</span>}
                  {retryContent && <button type="button" disabled={isSending} onClick={() => void handleSend(retryContent)} className="font-medium underline underline-offset-2">Try again</button>}
                  {resumeEventId && <span className="text-zinc-500 dark:text-zinc-400">Replying to a draft · <button type="button" onClick={() => setResumeEventId(undefined)} className="font-medium text-zinc-900 underline underline-offset-2 dark:text-zinc-100">start something new</button></span>}
                </div>
              )}
              <ChatComposer disabled={isSending || isLoadingMessages || Boolean(proposalSubmittingId)} onSend={handleSend} onTranscribe={handleTranscribe} onVoiceMode={openVoiceMode} />
              <p className="mt-2 text-center text-[11px] text-zinc-400">{user?.review_transactions === false ? 'Auto-save is on. Change it in Settings.' : 'Nothing is saved until you confirm.'}</p>
            </div>
          </div>
        </section>
      </div>
      <VoiceModeDialog key={voiceSessionId} isOpen={isVoiceModeOpen} onClose={() => setIsVoiceModeOpen(false)} onTranscribe={handleTranscribe} onSend={handleSend} />
    </AppShell>
  )
}
