import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, CalendarClock, Check, ChevronDown, Copy, Lightbulb, Loader2, MessageCircle, PiggyBank, Sparkles, Target, Wallet } from 'lucide-react'
import { formatMoney } from '../../lib/format'
import { ApiError } from '../../services/api/client'
import { approveAction, dismissAction } from '../../services/api/agent'
import type { ActionKind, ActionResult, AgentAction, BudgetRow, GoalProgress } from '../../types/agent'

const ICONS: Record<ActionKind, typeof Sparkles> = {
  budget_alert: AlertTriangle,
  weekly_checkin: Sparkles,
  recurring_bill: CalendarClock,
  duplicate: Copy,
  debt_reminder: MessageCircle,
  budget_proposal: Wallet,
  goal_proposal: Target,
  suggestion: Lightbulb,
}

const BUTTONS: Record<ActionKind, { approve: string; dismiss: string | null }> = {
  budget_proposal: { approve: 'Set this budget', dismiss: 'Not now' },
  goal_proposal: { approve: 'Start this goal', dismiss: 'Not now' },
  debt_reminder: { approve: 'Send on WhatsApp', dismiss: 'Not now' },
  duplicate: { approve: 'Remove duplicate', dismiss: 'Keep both' },
  budget_alert: { approve: 'Got it', dismiss: null },
  weekly_checkin: { approve: 'Got it', dismiss: null },
  recurring_bill: { approve: 'Got it', dismiss: null },
  suggestion: { approve: 'Show me', dismiss: 'Not now' },
}

type Payload = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

/** The agent's reasoning, collapsed by default: shows judges and users how it decided. */
export function Steps({ steps, open = false }: { steps?: string[]; open?: boolean }) {
  const [expanded, setExpanded] = useState(open)
  if (!steps?.length) return null
  return (
    <div className="mt-3">
      <button type="button" onClick={() => setExpanded((current) => !current)} className="inline-flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">
        <ChevronDown size={13} className={expanded ? 'rotate-180 transition' : 'transition'} /> How I worked this out
      </button>
      {expanded && <ol className="mt-2 space-y-1.5 border-l border-zinc-200 pl-3 text-[13px] text-zinc-600 dark:border-zinc-700 dark:text-zinc-300">{steps.map((step, index) => <li key={index}>{step}</li>)}</ol>}
    </div>
  )
}

function Bar({ percent, warn }: { percent: number; warn?: boolean }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
      <div className={['h-full rounded-full', percent >= 100 ? 'bg-red-500' : warn ? 'bg-amber-500' : 'bg-accent dark:bg-[#fb8a4c]'].join(' ')} style={{ width: `${Math.min(Math.max(percent, 2), 100)}%` }} />
    </div>
  )
}

function ActionDetails({ kind, payload }: { kind: ActionKind; payload: Payload }) {
  const currency = payload.currency as string
  if (kind === 'budget_proposal') {
    return (
      <>
        <ul className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800">
          {(payload.items as Payload[]).map((item) => (
            <li key={item.category_id} className="flex items-baseline justify-between gap-3 py-1.5 text-sm">
              <span className="truncate">{item.category}{item.essential && <span className="ml-1.5 text-xs text-zinc-400">essential</span>}</span>
              <span className="flex shrink-0 items-baseline gap-2"><span className="money text-xs text-zinc-400">usually {formatMoney(item.average, currency)}</span><span className="money font-medium">{formatMoney(item.amount, currency)}</span></span>
            </li>
          ))}
        </ul>
        <p className="mt-2 flex justify-between text-sm font-medium"><span>Per month</span><span className="money">{formatMoney(payload.total, currency)}</span></p>
        <Steps steps={payload.steps} />
      </>
    )
  }
  if (kind === 'goal_proposal') {
    return (
      <>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div><p className="text-xs text-zinc-500 dark:text-zinc-400">Put aside monthly</p><p className="money text-lg font-semibold">{formatMoney(payload.monthly_needed, currency)}</p></div>
          <div><p className="text-xs text-zinc-500 dark:text-zinc-400">You usually save</p>{payload.history_months === 0 ? <p className="pt-1 text-[13px] text-zinc-500 dark:text-zinc-400">Not enough history yet</p> : <p className="money text-lg font-semibold">{formatMoney(payload.usual_monthly_savings, currency)}</p>}</div>
        </div>
        {(payload.cuts as Payload[] | undefined)?.length ? (
          <div className="mt-3"><p className="text-xs text-zinc-500 dark:text-zinc-400">Where it could come from</p>
            <ul className="mt-1 space-y-1 text-sm">{(payload.cuts as Payload[]).map((cut) => <li key={cut.category} className="flex justify-between"><span>{cut.category} <span className="text-xs text-zinc-400">(usually {formatMoney(cut.usual, currency)})</span></span><span className="money font-medium">−{formatMoney(cut.cut, currency)}</span></li>)}</ul>
          </div>
        ) : null}
        {payload.history_months === 0
          ? <p className="mt-3 text-[13px] text-zinc-500 dark:text-zinc-400">I'll check this against your real savings once a month of history is in.</p>
          : <p className={['mt-3 text-[13px]', payload.achievable ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'].join(' ')}>{payload.achievable ? 'Realistic with your current habits.' : 'A stretch at the moment; see the steps for options.'}</p>}
        <Steps steps={payload.steps} />
      </>
    )
  }
  if (kind === 'debt_reminder' && payload.message) {
    return <blockquote className="mt-3 rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200">{payload.message as string}</blockquote>
  }
  if (kind === 'budget_alert' && typeof payload.percent_used === 'number') {
    return <div className="mt-3"><Bar percent={payload.percent_used} warn /></div>
  }
  if (kind === 'weekly_checkin' && (payload.top_categories as Payload[] | undefined)?.length) {
    return (
      <ul className="mt-3 space-y-1 text-sm">{(payload.top_categories as Payload[]).map((row) => <li key={row.category} className="flex justify-between"><span>{row.category}</span><span className="money text-zinc-600 dark:text-zinc-300">{formatMoney(row.spent, currency)}</span></li>)}</ul>
    )
  }
  return null
}

/** One inbox item: a nudge to read or a proposal to approve. Used on the Plan page and in chat. */
export function ActionCard({ action, onResolved, compact = false }: { action: AgentAction; onResolved?: (action: AgentAction, result: ActionResult) => void; compact?: boolean }) {
  const [status, setStatus] = useState(action.status)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<ActionResult>()
  const [error, setError] = useState('')
  const Icon = ICONS[action.kind] ?? Sparkles
  const buttons = BUTTONS[action.kind] ?? { approve: 'Approve', dismiss: 'Dismiss' }
  const navigate = useNavigate()
  const isProposal = action.kind.endsWith('_proposal') || action.kind === 'debt_reminder' || action.kind === 'duplicate' || action.kind === 'suggestion'
  const cta = action.kind === 'suggestion' ? (action.payload as Payload).cta as string | undefined : undefined

  async function resolve(approve: boolean) {
    setBusy(true)
    setError('')
    // Open the window synchronously so pop-up blockers allow WhatsApp to open.
    const popup = approve && action.kind === 'debt_reminder' ? window.open('', '_blank') : null
    try {
      const response = approve ? await approveAction(action.id) : await dismissAction(action.id)
      setStatus(response.action.status)
      setResult(response.result)
      if (popup && response.result.open_url) popup.location.href = response.result.open_url
      else popup?.close()
      onResolved?.(response.action, response.result)
      const prompt = (action.payload as Payload).prompt as string | undefined
      if (approve && action.kind === 'suggestion' && prompt) navigate(`/app?ask=${encodeURIComponent(prompt)}`)
    } catch (requestError) {
      popup?.close()
      setError(requestError instanceof ApiError ? requestError.message : 'That didn\'t work. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={['w-full rounded-xl border bg-white p-4 dark:bg-zinc-900', isProposal && status === 'pending' ? 'border-zinc-300 shadow-sm dark:border-zinc-600' : 'border-zinc-200 dark:border-zinc-800', compact ? 'mt-3 max-w-lg' : ''].join(' ')}>
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"><Icon size={15} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium leading-snug">{action.title}</p>
          {action.body && <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">{action.body}</p>}
        </div>
      </div>
      <ActionDetails kind={action.kind} payload={action.payload as Payload} />
      {error && <p className="alert-error mt-3">{error}</p>}
      {status === 'pending' ? (
        <div className="mt-4 flex justify-end gap-2">
          {buttons.dismiss && <button type="button" disabled={busy} onClick={() => void resolve(false)} className="btn btn-ghost">{buttons.dismiss}</button>}
          <button type="button" disabled={busy} onClick={() => void resolve(true)} className={isProposal ? 'btn btn-primary' : 'btn btn-secondary'}>{busy ? <Loader2 size={14} className="animate-spin" /> : isProposal && !cta ? <Check size={14} /> : null} {cta ?? buttons.approve}</button>
        </div>
      ) : (
        <p className="mt-3 flex items-center gap-1.5 text-[13px] text-zinc-500 dark:text-zinc-400">{status === 'done' ? <><Check size={13} className="text-emerald-600" /> {result?.message ?? 'Done'}</> : 'Dismissed'}</p>
      )}
    </div>
  )
}

export function BudgetList({ rows, onDelete }: { rows: BudgetRow[]; onDelete?: (row: BudgetRow) => void }) {
  return (
    <ul className="space-y-4">
      {rows.map((row) => (
        <li key={row.budget_id} className="group">
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium">{row.category}</span>
            <span className="money shrink-0 text-zinc-600 dark:text-zinc-300">{formatMoney(row.spent, row.currency)} <span className="text-zinc-400">/ {formatMoney(row.limit, row.currency)}</span></span>
          </div>
          <div className="mt-1.5"><Bar percent={row.percent_used} warn={!row.on_track} /></div>
          <p className="mt-1 flex justify-between text-xs text-zinc-500 dark:text-zinc-400">
            <span>{row.percent_used >= 100 ? `Over by ${formatMoney(Math.abs(Number(row.left)), row.currency)}` : `${formatMoney(row.left, row.currency)} left · about ${formatMoney(row.per_day_left, row.currency)}/day`}</span>
            {onDelete && <button type="button" onClick={() => onDelete(row)} className="opacity-0 transition-opacity hover:text-red-600 group-hover:opacity-100 focus:opacity-100">Remove</button>}
          </p>
        </li>
      ))}
    </ul>
  )
}

export function GoalCard({ goal, onArchive }: { goal: GoalProgress; onArchive?: () => void }) {
  return (
    <div>
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400"><PiggyBank size={17} /></span>
        <div className="min-w-0 flex-1">
          <p className="font-medium">{goal.name}</p>
          <p className="text-[13px] text-zinc-500 dark:text-zinc-400"><span className="money">{formatMoney(goal.saved, goal.currency)}</span> of <span className="money">{formatMoney(goal.target, goal.currency)}</span> · {goal.days_left} days left</p>
        </div>
        <span className="money text-lg font-semibold">{goal.percent}%</span>
      </div>
      <div className="mt-3"><Bar percent={goal.percent} /></div>
      <p className={['mt-2 text-xs', goal.on_track ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-400'].join(' ')}>
        {goal.on_track ? 'On track' : `A little behind: about ${formatMoney(goal.expected_by_now, goal.currency)} would be on track by now`}
        {onArchive && <button type="button" onClick={onArchive} className="ml-3 text-zinc-400 hover:text-red-600">End goal</button>}
      </p>
    </div>
  )
}

const VERDICT = {
  yes: { label: 'Yes, you can', className: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300' },
  tight: { label: 'Possible, but tight', className: 'bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300' },
  no: { label: 'Not this month', className: 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300' },
  unknown: { label: 'Not enough data', className: 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300' },
} as const

export function AffordCard({ data }: { data: Payload }) {
  // With no income on record the numbers would be meaningless; show only the reasoning.
  const verdict = VERDICT[(data.verdict as keyof typeof VERDICT) ?? 'unknown'] ?? VERDICT.unknown
  return (
    <div className="mt-3 w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-center justify-between gap-3">
        <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${verdict.className}`}>{verdict.label}</span>
        <span className="money text-lg font-semibold">{formatMoney(data.amount, data.currency)}</span>
      </div>
      {data.verdict !== 'unknown' && <div className="mt-3 grid grid-cols-2 gap-3 text-[13px]">
        <div><p className="text-zinc-500 dark:text-zinc-400">Free this month</p><p className="money font-medium">{formatMoney(data.free_before, data.currency)}</p></div>
        <div><p className="text-zinc-500 dark:text-zinc-400">Left after buying</p><p className={['money font-medium', Number(data.free_after) < 0 ? 'text-red-600 dark:text-red-400' : ''].join(' ')}>{formatMoney(data.free_after, data.currency)}</p></div>
      </div>}
      <Steps steps={data.steps} />
    </div>
  )
}

