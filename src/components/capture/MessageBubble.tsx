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
}

export function MessageBubble({ message, isLatest = false, onConfirmProposal, onRejectProposal, onSaveDraft, onResume, isProposalSubmitting = false, isResuming = false }: MessageBubbleProps) {
  const isUser = message.role === 'user'
  const eventId = message.financialEventId
  const isOpenDraft = Boolean(eventId) && ['needs_clarification', 'awaiting_confirmation'].includes(message.captureStatus ?? '')

  if (isUser) {
    return (
      <div className={['flex justify-end', isLatest ? 'animate-message-in' : ''].join(' ')}>
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-zinc-100 px-4 py-2.5 text-[15px] leading-relaxed text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">{message.content}</div>
      </div>
    )
  }

  return (
    <div className={['flex flex-col items-start', isLatest ? 'animate-message-in' : ''].join(' ')}>
      <div className="max-w-[92%] whitespace-pre-wrap break-words text-[15px] leading-relaxed text-zinc-800 dark:text-zinc-200">{message.content}</div>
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
        />
      ) : null}
      {isOpenDraft && message.captureStatus === 'needs_clarification' && (
        <div className="mt-2 flex gap-1">
          <button type="button" disabled={isResuming} onClick={() => onResume?.(eventId!)} className="btn btn-ghost h-7 px-2 text-xs">{isResuming ? 'Replying to this' : 'Reply to this'}</button>
          <button type="button" disabled={isProposalSubmitting} onClick={() => onRejectProposal?.(eventId!)} className="btn btn-ghost h-7 px-2 text-xs">Discard</button>
        </div>
      )}
    </div>
  )
}
