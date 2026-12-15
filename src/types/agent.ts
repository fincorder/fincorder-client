export type ActionKind = 'budget_alert' | 'weekly_checkin' | 'recurring_bill' | 'duplicate' | 'debt_reminder' | 'budget_proposal' | 'goal_proposal' | 'suggestion'

export interface AgentAction {
  id: string
  kind: ActionKind
  status: 'pending' | 'done' | 'dismissed'
  title: string
  body: string
  payload: Record<string, unknown>
  created_at: string
}

export interface ActionResult { message?: string; open_url?: string; text?: string }

export interface BudgetRow {
  budget_id: string
  category_id: string
  category: string
  currency: string
  limit: string
  spent: string
  left: string
  percent_used: number
  days_left: number
  on_track: boolean
  per_day_left: string
}

export interface GoalProgress {
  goal_id: string
  name: string
  currency: string
  target: string
  saved: string
  percent: number
  target_date: string
  expected_by_now: string
  on_track: boolean
  days_left: number
}

export interface RecurringBill { key: string; description: string; category: string | null; amount: string; currency: string; day: number; due: string; paid_this_month: boolean; months_seen: number }

export interface AgentOverview { today: string; currency: string; budgets: BudgetRow[]; goal: GoalProgress | null; bills: RecurringBill[] }
