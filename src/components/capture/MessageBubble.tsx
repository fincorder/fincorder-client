import { useResources } from '../../hooks/useResources'
import type { CaptureMessage, TransactionProposal } from '../../types/capture'
import { AnswerCard } from './AnswerCard'
import { TransactionProposalCard } from './TransactionProposalCard'

interface MessageBubbleProps {
  message: CaptureMessage
  isLatest?: boolean
  onConfirmProposal?: (eventId: string, transactions: TransactionProposal[]) => void
  onRejectProposal?: (eventId: string) => void
  isProposalSubmitting?: boolean
  onSaveDraft?: (eventId: string, transactions: TransactionProposal[]) => void
  onResume?: (eventId: string) => void
  isResuming?: boolean
  onFill?: (eventId: string, field: FillField, value: string) => void
  onUndo?: (eventId: string) => void
}

type FillField = 'account' | 'category' | 'person'

/** Which missing detail can be answered with one tap, if any. */
function tappableField(message: CaptureMessage): FillField | null {
  const draft = message.proposal?.[0]
  if (!draft || message.captureStatus !== 'needs_clarification') return null
  const missing = new Set((message.missingFields ?? []).map((field) => field.split('.').pop()))
  if (missing.has('person') && ['lend', 'borrow', 'repayment'].includes(draft.type ?? '')) return 'person'
  if (missing.has('account')) return 'account'
  if ((missing.has('category') || missing.has('description')) && ['expense', 'income', null, undefined].includes(draft.type)) return 'category'
  return null
}

function FillChoices({ message, field, onFill, disabled }: { message: CaptureMessage; field: FillField; onFill: (value: string) => void; disabled: boolean }) {
  const resources = useResources()
  if (!resources) return null
  const type = message.proposal?.[0]?.type
  const options = field === 'person' ? resources.people.map((p) => p.name)
    : field === 'account' ? resources.accounts.map((a) => a.name)
    : resources.categories.filter((c) => c.type === (type === 'income' ? 'income' : 'expense')).map((c) => c.name)
  if (!options.length) return null
  return (
    <div className="mt-2 flex max-w-lg flex-wrap gap-1.5" role="group" aria-label={`Choose ${field}`}>
      {options.slice(0, 8).map((option) => (
        <button key={option} type="button" disabled={disabled} onClick={() => onFill(option)} className="rounded-full border border-zinc-200 px-3 py-1 text-[13px] text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800">{option}</button>
      ))}
    </div>
  )
}

export function MessageBubble({ message, isLatest = false, onConfirmProposal, onRejectProposal, onSaveDraft, onResume, onFill, onUndo, isProposalSubmitting = false, isResuming = false }: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const eventId = message.financialEventId
  const isOpenDraft = Boolean(eventId) && ['needs_clarification', 'awaiting_confirmation'].includes(message.captureStatus ?? '')
  const fillField = isUser ? null : tappableField(message)
  // The card already says "Saved" / "Check and save"; the stock sentence above it is noise.
  const hasCard = Boolean(message.proposal?.length && eventId)
  const cardSaysItAll = hasCard && (message.captureStatus === 'completed' || (message.captureStatus === 'awaiting_confirmation' && message.content.startsWith('Review the transaction details below')))

  if (isUser) {
    return (
      <div className={['flex justify-end', isLatest ? 'animate-message-in' : ''].join(' ')}>
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-[15px] leading-relaxed text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">{message.content}</div>
      </div>
    )
  }

  return (
    <div className={['flex flex-col items-start', isLatest ? 'animate-message-in' : ''].join(' ')}>
      {!cardSaysItAll && <div className="max-w-[92%] whitespace-pre-wrap break-words text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200">{message.content}</div>}
      {message.card && <AnswerCard card={message.card} />}
      {message.proposal?.length && eventId && onConfirmProposal && onRejectProposal ? (
        <TransactionProposalCard
          key={`${eventId}:${message.revision}:${message.captureStatus}`}
          transactions={message.proposal}
          status={message.captureStatus}
          onConfirm={(transactions) => onConfirmProposal(eventId, transactions)}
          onReject={() => onRejectProposal(eventId)}
          onSave={(transactions) => onSaveDraft?.(eventId, transactions)}
          isSubmitting={isProposalSubmitting}
          onUndo={onUndo ? () => onUndo(eventId) : undefined}
        />
      ) : null}
      {fillField && eventId && onFill && <FillChoices message={message} field={fillField} disabled={isProposalSubmitting} onFill={(value) => onFill(eventId, fillField, value)} />}
      {isOpenDraft && message.captureStatus === 'needs_clarification' && (
        <div className="mt-2 flex gap-1">
          <button type="button" disabled={isResuming} onClick={() => onResume?.(eventId!)} className="btn btn-ghost h-7 px-2 text-xs">{isResuming ? 'Replying to this' : 'Reply to this'}</button>
          <button type="button" disabled={isProposalSubmitting} onClick={() => onRejectProposal?.(eventId!)} className="btn btn-ghost h-7 px-2 text-xs">Discard</button>
        </div>
      )}
    </div>
  )
}
