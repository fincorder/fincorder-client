import type { ActionKind, BudgetRow, GoalProgress } from './agent'
export type MessageRole = 'user' | 'assistant'
/** Transcription hint for voice: which language the recording is in ('auto' lets it detect). */
export type CaptureLanguage = 'auto' | 'en' | 'hi' | 'ar'

export type TransactionOperation = 'create' | 'update' | 'delete'
export type TransactionType = 'expense' | 'income' | 'transfer' | 'lend' | 'borrow' | 'repayment'
export type TransactionDirection = 'debit' | 'credit'

export interface TransactionProposal {
  draft_id?: string | null
  changed_fields?: string[]
  operation: TransactionOperation
  transaction_id: string | null
  type: TransactionType | null
  amount: string | number | null
  currency: string | null
  account: string | null
  category: string | null
  person: string | null
  description: string | null
  transaction_date: string | null
  clear_fields: string[]
  direction: TransactionDirection | null
}

/** Data shown under an answer to a question. Built by the server from exact tool results. */
export type AnswerCard =
  | { kind: 'summary'; title: string; period: CardPeriod; filters?: Record<string, string>; rows: { currency: string; spent: string; income: string; count: number; change_percent: number | null; previous_label: string | null; categories: { label: string; amount: string; share: number }[] }[] }
  | { kind: 'people'; title: string; owed_to_you: CardBalance[]; you_owe: CardBalance[]; totals: { currency: string; owed_to_you: string; you_owe: string }[] }
  | { kind: 'transactions'; title: string; period: CardPeriod; count: number; totals: { currency: string; money_out: string; money_in: string }[]; items: CardTransaction[] }
  | { kind: 'trend'; title: string; period: CardPeriod; currency: string; granularity: 'day' | 'week' | 'month'; bars: { period: string; spent: string }[]; total: string }
  | { kind: 'budgets'; title: string; rows: BudgetRow[] }
  | ({ kind: 'goal'; title: string } & GoalProgress)
  | { kind: 'afford'; title: string; verdict: string; amount: string; currency: string; steps: string[]; [key: string]: unknown }
  | { kind: 'proposal'; action_id: string; action_kind: ActionKind; title: string; [key: string]: unknown }
  | { kind: 'capabilities'; title: string; groups: { group: string; description: string; examples: string[] }[] }

export interface CardPeriod { label: string; from: string | null; to: string | null }
export interface CardBalance { person: string; currency: string; amount: string }
export interface CardTransaction { date: string; description: string | null; type: string; direction: 'debit' | 'credit'; amount: string; currency: string; category: string | null; account: string; person: string | null }

export interface CaptureMessage {
  id: string
  role: MessageRole
  content: string
  card?: AnswerCard | null
  missingFields?: string[]
  proposal?: TransactionProposal[]
  financialEventId?: string
  captureStatus?: string
  revision?: number
}

export interface CaptureResponse {
  kind?: 'capture' | 'answer'
  conversation_id: string
  message_id: string
  assistant_message_id: string | null
  financial_event_id: string | null
  status: string
  assistant_message: string
  needs_clarification: boolean
  missing_fields: string[]
  awaiting_confirmation: boolean
  proposed_transactions: TransactionProposal[]
  revision: number
  transaction_ids: string[]
  card?: AnswerCard | null
}

export interface ConfirmCaptureResponse {
  financial_event_id: string
  status: string
  assistant_message: string
  transaction_ids: string[]
  revision: number
}

export type ReviewEventStatus = 'awaiting_confirmation' | 'needs_clarification' | 'failed'

export interface ReviewEvent {
  id: string
  conversation_id: string
  conversation_title: string | null
  source_message_id: string
  status: ReviewEventStatus
  raw_text: string
  extracted_data: { transactions?: TransactionProposal[] } | null
  missing_fields: string[] | null
  error: string | null
  assistant_message_id: string | null
  revision: number
  created_at: string
  updated_at: string
}

export interface ReviewEventPage {
  items: ReviewEvent[]
  total: number
  limit: number
  offset: number
  has_next: boolean
}
