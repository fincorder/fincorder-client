import { useEffect, useState } from 'react'
import { Check, Loader2, MessageSquare, Search } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { AppShell, PageHeader } from '../components/layout/AppShell'
import { formatMoney } from '../lib/format'
import { ApiError } from '../services/api/client'
import { confirmCapture, getReviewEvents, rejectCapture } from '../services/api/capture'
import type { ReviewEvent } from '../types/capture'

const PAGE_SIZE = 25

const statusMeta: Record<ReviewEvent['status'], { label: string; className: string }> = {
  awaiting_confirmation: { label: 'Ready to save', className: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300' },
  needs_clarification: { label: 'Needs details', className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' },
  failed: { label: 'Failed', className: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300' },
}

function relativeTime(value: string) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60_000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours}h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days}d ago`
  return new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }).format(new Date(value))
}

export function ReviewPage() {
  const navigate = useNavigate()
  const [events, setEvents] = useState<ReviewEvent[]>([])
  const [total, setTotal] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [refresh, setRefresh] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [busyId, setBusyId] = useState<string>()
  const [error, setError] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => { if (searchInput.trim() !== search) { setSearch(searchInput.trim()); setPage(0); setIsLoading(true) } }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  useEffect(() => {
    let active = true
    getReviewEvents({ search, limit: PAGE_SIZE, offset: page * PAGE_SIZE })
      .then((response) => { if (!active) return; setEvents((current) => page === 0 ? response.items : [...current, ...response.items]); setTotal(response.total); setHasNext(response.has_next) })
      .catch((requestError) => { if (active) setError(requestError instanceof ApiError ? requestError.message : 'Could not load your review queue.') })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [search, page, refresh])

  function reload() { setPage(0); setRefresh((current) => current + 1) }

  async function act(event: ReviewEvent, action: 'save' | 'discard') {
    setBusyId(event.id)
    setError('')
    try {
      if (action === 'save') await confirmCapture(event.id, event.extracted_data?.transactions ?? [], event.revision)
      else await rejectCapture(event.id)
      setEvents((current) => current.filter((item) => item.id !== event.id))
      setTotal((current) => Math.max(0, current - 1))
      if (events.length <= 1) reload()
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'That didn\'t work. Please try again.')
    } finally {
      setBusyId(undefined)
    }
  }

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
        <PageHeader title="Review" description={isLoading && page === 0 ? undefined : total ? `${total} waiting for you` : undefined} />

        <label className="relative mb-4 block">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search" aria-label="Search review items" className="field h-9 pl-9" />
        </label>

        {error && <p className="alert-error mb-4">{error}</p>}

        {isLoading && page === 0 ? <div className="flex justify-center py-20"><Loader2 size={20} className="animate-spin text-zinc-400" /></div>
          : events.length === 0 ? (
            <div className="py-20 text-center">
              <div className="mx-auto grid size-10 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"><Check size={18} /></div>
              <p className="mt-3 font-medium">{search ? 'Nothing matches' : 'All caught up'}</p>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{search ? 'Try a different search.' : 'Drafts that need your OK or more details will wait here.'}</p>
            </div>
          ) : (
            <ul className="space-y-3">
              {events.map((event) => {
                const meta = statusMeta[event.status]
                const isBusy = busyId === event.id
                const transactions = event.extracted_data?.transactions ?? []
                return (
                  <li key={event.id} className="surface p-4">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                      <span className={`rounded-md px-1.5 py-0.5 font-medium ${meta.className}`}>{meta.label}</span>
                      <span>{relativeTime(event.created_at)}</span>
                      {event.conversation_title && <span className="truncate">· {event.conversation_title}</span>}
                    </div>
                    <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">“{event.raw_text}”</p>
                    {transactions.length > 0 && <ul className="mt-2 space-y-1">
                      {transactions.map((transaction, index) => (
                        <li key={index} className="flex items-baseline justify-between gap-3 text-sm">
                          <span className="min-w-0 truncate font-medium">{transaction.operation === 'delete' ? 'Remove: ' : transaction.operation === 'update' ? 'Change: ' : ''}{transaction.description || transaction.category || transaction.type || 'Transaction'}</span>
                          {transaction.amount !== null && transaction.amount !== undefined && <span className={['money shrink-0 font-medium', transaction.direction === 'credit' ? 'text-emerald-600 dark:text-emerald-400' : ''].join(' ')}>{transaction.direction === 'credit' ? '+' : ''}{formatMoney(transaction.amount, transaction.currency || 'INR')}</span>}
                        </li>
                      ))}
                    </ul>}
                    {event.missing_fields?.length ? <p className="mt-1 text-xs text-amber-700 dark:text-amber-400">Missing {event.missing_fields.join(', ')}</p> : null}
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button type="button" disabled={isBusy} onClick={() => navigate(`/app?conversation=${event.conversation_id}&event=${event.id}`)} className="btn btn-ghost h-8 px-2.5"><MessageSquare size={14} /> {event.status === 'needs_clarification' ? 'Add details' : 'Open chat'}</button>
                      <button type="button" disabled={isBusy} onClick={() => void act(event, 'discard')} className="btn btn-secondary ml-auto h-8">Discard</button>
                      {event.status === 'awaiting_confirmation' && transactions.length > 0 && <button type="button" disabled={isBusy} onClick={() => void act(event, 'save')} className="btn btn-primary h-8">{isBusy ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Save</button>}
                    </div>
                  </li>
                )
              })}
              {hasNext && <li className="flex justify-center pt-2"><button type="button" disabled={isLoading} onClick={() => { setIsLoading(true); setPage((current) => current + 1) }} className="btn btn-secondary">Load more</button></li>}
            </ul>
          )}
      </div>
    </AppShell>
  )
}
