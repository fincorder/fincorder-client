import { useMemo, useState } from 'react'
import { Archive, Check, Pencil, Search, SquarePen, X } from 'lucide-react'
import type { Conversation } from '../../types/conversations'

interface ConversationSidebarProps {
  conversations: Conversation[]
  activeId?: string
  search: string
  isLoading: boolean
  isCreating: boolean
  isOpen: boolean
  onSearch: (value: string) => void
  onCreate: () => void
  onSelect: (conversationId: string) => void
  onRename: (conversationId: string, title: string) => Promise<void>
  onArchive: (conversationId: string) => void
  onClose: () => void
}

function conversationTitle(conversation: Conversation) {
  return conversation.title?.trim() || 'New chat'
}

export function ConversationSidebar({ conversations, activeId, search, isLoading, isCreating, isOpen, onSearch, onCreate, onSelect, onRename, onArchive, onClose }: ConversationSidebarProps) {
  const [editingId, setEditingId] = useState<string>()
  const [editingTitle, setEditingTitle] = useState('')

  const filteredConversations = useMemo(() => {
    const query = search.trim().toLowerCase()
    if (!query) return conversations
    return conversations.filter((conversation) => conversationTitle(conversation).toLowerCase().includes(query))
  }, [conversations, search])

  function startRename(conversation: Conversation) {
    setEditingId(conversation.id)
    setEditingTitle(conversationTitle(conversation))
  }

  async function finishRename() {
    if (!editingId) return
    const title = editingTitle.trim()
    if (!title) return
    try {
      await onRename(editingId, title)
      setEditingId(undefined)
      setEditingTitle('')
    } catch {
      // The parent shows the error above the composer.
    }
  }

  return (
    <>
      {isOpen && <button type="button" aria-label="Close chats" onClick={onClose} className="fixed inset-0 z-40 bg-black/30 lg:hidden" />}
      <aside className={['z-50 w-72 shrink-0 flex-col border-r border-zinc-200/80 bg-zinc-50/60 dark:border-zinc-800 dark:bg-zinc-950', isOpen ? 'fixed inset-y-0 left-0 flex bg-white shadow-xl dark:bg-zinc-950' : 'hidden lg:flex'].join(' ')}>
        <div className="flex h-12 shrink-0 items-center justify-between px-3">
          <span className="px-1 text-sm font-medium">Chats</span>
          <div className="flex gap-0.5">
            <button type="button" aria-label="New chat" title="New chat" onClick={onCreate} disabled={isCreating} className="icon-btn"><SquarePen size={16} /></button>
            <button type="button" aria-label="Close chats" onClick={onClose} className="icon-btn lg:hidden"><X size={16} /></button>
          </div>
        </div>

        <label className="relative mx-3 mb-2 block">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={search} onChange={(event) => onSearch(event.target.value)} placeholder="Search" className="field h-8 bg-white pl-8 text-[13px] dark:bg-zinc-900" />
        </label>

        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 scroll-thin">
          {isLoading && <div className="space-y-1.5 px-1 pt-1">{[0, 1, 2].map((item) => <div key={item} className="h-8 animate-pulse rounded-lg bg-zinc-200/60 dark:bg-zinc-800" />)}</div>}
          {!isLoading && filteredConversations.length === 0 && <p className="px-3 py-6 text-center text-[13px] text-zinc-400">{search ? 'No chats match.' : 'Your chats will show up here.'}</p>}
          {!isLoading && filteredConversations.map((conversation) => {
            const title = conversationTitle(conversation)
            const isActive = conversation.id === activeId
            const isEditing = conversation.id === editingId
            return (
              <div key={conversation.id} className={['group flex items-center gap-1 rounded-lg pr-1 transition-colors', isActive ? 'bg-zinc-200/70 dark:bg-zinc-800' : 'hover:bg-zinc-100 dark:hover:bg-zinc-900'].join(' ')}>
                {isEditing ? (
                  <>
                    <input autoFocus value={editingTitle} onChange={(event) => setEditingTitle(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void finishRename(); if (event.key === 'Escape') setEditingId(undefined) }} className="field ml-1 h-7 text-[13px]" />
                    <button type="button" aria-label="Save name" onClick={() => void finishRename()} className="icon-btn size-7"><Check size={14} /></button>
                  </>
                ) : (
                  <>
                    <button type="button" onClick={() => onSelect(conversation.id)} aria-current={isActive ? 'page' : undefined} className={['min-w-0 flex-1 truncate px-2.5 py-2 text-left text-[13px]', isActive ? 'font-medium text-zinc-900 dark:text-white' : 'text-zinc-600 dark:text-zinc-400'].join(' ')}>{title}</button>
                    <button type="button" aria-label={`Rename ${title}`} onClick={() => startRename(conversation)} className="icon-btn size-7 opacity-0 group-hover:opacity-100 focus:opacity-100"><Pencil size={13} /></button>
                    <button type="button" aria-label={`Archive ${title}`} onClick={() => onArchive(conversation.id)} className="icon-btn size-7 opacity-0 group-hover:opacity-100 focus:opacity-100"><Archive size={13} /></button>
                  </>
                )}
              </div>
            )
          })}
        </div>
      </aside>
    </>
  )
}
