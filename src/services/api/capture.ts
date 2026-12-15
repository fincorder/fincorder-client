import { apiRequest } from './client'
import type { AnswerCard, CaptureLanguage, CaptureResponse, ConfirmCaptureResponse, ReviewEventPage, TransactionProposal } from '../../types/capture'

interface ConversationMessageResponse {
  id: string
  role: string
  content: string
  card?: AnswerCard | null
}

interface FinancialEventResponse {
  id: string
  status: string
  missing_fields: string[] | null
  extracted_data?: { transactions?: TransactionProposal[] }
  assistant_message_id: string | null
  revision: number
}

export function captureTransaction(message: string, conversationId?: string, requestId: string = crypto.randomUUID(), financialEventId?: string, responseLanguage?: CaptureLanguage) {
  return apiRequest<CaptureResponse>('/capture', {
    method: 'POST',
    body: JSON.stringify({
      message,
      conversation_id: conversationId ?? null,
      request_id: requestId,
      financial_event_id: financialEventId ?? null,
      response_language: responseLanguage ?? null,
    }),
  })
}

export function transcribeCaptureAudio(file: File, language: CaptureLanguage = 'auto') {
  const formData = new FormData()
  formData.append('file', file)
  if (language !== 'auto') formData.append('language', language)
  return apiRequest<{ transcript: string }>('/capture/transcribe', { method: 'POST', body: formData })
}

/** Newest `limit` messages (oldest-first), optionally only those older than `before`. */
export function getConversationMessages(conversationId: string, options: { limit?: number; before?: string } = {}) {
  const query = new URLSearchParams()
  if (options.limit) query.set('limit', String(options.limit))
  if (options.before) query.set('before', options.before)
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return apiRequest<ConversationMessageResponse[]>(`/conversations/${conversationId}/messages${suffix}`)
}

/** Financial events for a conversation, limited to the given assistant messages when provided. */
export function getConversationFinancialEvents(conversationId: string, messageIds?: string[]) {
  const query = new URLSearchParams()
  messageIds?.forEach((id) => query.append('message_id', id))
  const suffix = query.toString() ? `?${query.toString()}` : ''
  return apiRequest<FinancialEventResponse[]>(`/financial-events/conversation/${conversationId}${suffix}`)
}

export function getReviewEvents(params: { search?: string; month?: string; limit?: number; offset?: number } = {}) {
  const query = new URLSearchParams()
  if (params.search?.trim()) query.set('search', params.search.trim())
  if (params.month) query.set('month', params.month)
  query.set('limit', String(params.limit ?? 25))
  query.set('offset', String(params.offset ?? 0))
  return apiRequest<ReviewEventPage>(`/financial-events/review?${query.toString()}`)
}

export function confirmCapture(financialEventId: string, transactions: TransactionProposal[], revision = 1) {
  return apiRequest<ConfirmCaptureResponse>(`/capture/${financialEventId}/confirm`, {
    method: 'POST',
    body: JSON.stringify({ transactions, revision }),
  })
}

export function rejectCapture(financialEventId: string) {
  return apiRequest<ConfirmCaptureResponse>(`/capture/${financialEventId}/reject`, { method: 'POST' })
}

export function saveCaptureDraft(financialEventId: string, transactions: TransactionProposal[], revision: number) {
  return apiRequest<ConfirmCaptureResponse>(`/capture/${financialEventId}/draft`, { method: 'PATCH', body: JSON.stringify({ transactions, revision }) })
}
