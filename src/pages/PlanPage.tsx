import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, RefreshCw } from 'lucide-react'
import { AppShell, PageHeader } from '../components/layout/AppShell'
import { ActionCard, BudgetList, GoalCard } from '../components/agent/AgentCards'
import { formatMoney } from '../lib/format'
import { ApiError } from '../services/api/client'
import { archiveGoal, deleteBudget, getInbox, getOverview, notifyInboxChanged, scanNow, type Inbox } from '../services/api/agent'
import type { AgentOverview } from '../types/agent'
import { completeOnboardingStep } from '../hooks/useOnboarding'
import { useAuth } from '../context/AuthContext'

const STARTERS = [
  { label: 'Make me a budget', ask: 'Make me a budget based on my spending' },
  { label: 'Plan a savings goal', ask: 'Help me save 5000 in 6 months' },
  { label: 'Can I afford something?', ask: 'Can I afford a 1500 purchase this month?' },
]

function ordinal(day: number) {
  const suffix = day % 10 === 1 && day !== 11 ? 'st' : day % 10 === 2 && day !== 12 ? 'nd' : day % 10 === 3 && day !== 13 ? 'rd' : 'th'
  return `${day}${suffix}`
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  )
}

function AskLink({ ask, children }: { ask: string; children: React.ReactNode }) {
  return <Link to={`/app?ask=${encodeURIComponent(ask)}`} className="rounded-full border border-zinc-200 px-3 py-1.5 text-[13px] text-zinc-700 transition-colors hover:border-zinc-400 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800">{children}</Link>
}

export function PlanPage() {
  const { user } = useAuth()
  // Visiting this page is the last getting-started step.
  useEffect(() => { completeOnboardingStep(user?.id, 'explore') }, [user?.id])
  const [inbox, setInbox] = useState<Inbox>()
  const [overview, setOverview] = useState<AgentOverview>()
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async (scan = false) => {
    try {
      const [nextInbox, nextOverview] = await Promise.all([scan ? scanNow() : getInbox(), getOverview()])
      setInbox(nextInbox)
      setOverview(nextOverview)
      setError('')
    } catch (requestError) {
      setError(requestError instanceof ApiError ? requestError.message : 'Could not load your plan.')
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([getInbox(), getOverview()])
      .then(([nextInbox, nextOverview]) => { if (active) { setInbox(nextInbox); setOverview(nextOverview) } })
      .catch((requestError) => { if (active) setError(requestError instanceof ApiError ? requestError.message : 'Could not load your plan.') })
    const refresh = () => { void getOverview().then(setOverview).catch(() => undefined) }
    window.addEventListener('fincorder:inbox', refresh)
    return () => { active = false; window.removeEventListener('fincorder:inbox', refresh) }
  }, [])

  async function checkNow() {
    setChecking(true)
    await load(true)
    notifyInboxChanged()
    setChecking(false)
  }

  async function removeBudget(id: string) {
    await deleteBudget(id).catch(() => undefined)
    void load()
  }

  async function endGoal(id: string) {
    if (!window.confirm('End this goal? Your transactions are not affected.')) return
    await archiveGoal(id).catch(() => undefined)
    void load()
  }

  const loading = !inbox || !overview

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-8 sm:py-8">
        <PageHeader
          title="Plan"
          description="Your agent keeps an eye on budgets, goals, bills and money owed, and asks before it does anything."
          actions={<button type="button" disabled={checking || loading} onClick={() => void checkNow()} className="btn btn-secondary">{checking ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Check now</button>}
        />
        {error && <p className="alert-error mb-4">{error}</p>}

        {loading ? <div className="flex justify-center py-20"><Loader2 size={20} className="animate-spin text-zinc-400" /></div> : (
          <div className="space-y-8 animate-message-in">
            <Section title={inbox.pending ? `Needs you · ${inbox.pending}` : 'Needs you'}>
              {inbox.actions.length === 0
                ? <p className="surface px-4 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">Nothing needs you right now. I'll flag budgets running low, bills due, double charges and money people owe you.</p>
                : <div className="space-y-3">{inbox.actions.map((action) => <ActionCard key={action.id} action={action} />)}</div>}
            </Section>

            <Section title="Savings goal">
              <div className="surface p-4">
                {overview.goal
                  ? <GoalCard goal={overview.goal} onArchive={() => void endGoal(overview.goal!.goal_id)} />
                  : <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-zinc-500 dark:text-zinc-400">No goal yet. Tell the agent what you're saving for.</p><AskLink ask="Help me save 5000 in 6 months">Plan a goal</AskLink></div>}
              </div>
            </Section>

            <Section title={`Budgets · ${new Intl.DateTimeFormat('en', { month: 'long' }).format(new Date(`${overview.today}T12:00:00`))}`}>
              <div className="surface p-4">
                {overview.budgets.length
                  ? <BudgetList rows={overview.budgets} onDelete={(row) => void removeBudget(row.budget_id)} />
                  : <div className="flex flex-wrap items-center justify-between gap-3"><p className="text-sm text-zinc-500 dark:text-zinc-400">No budgets yet. The agent can suggest one from your spending.</p><AskLink ask="Make me a budget based on my spending">Make me a budget</AskLink></div>}
              </div>
            </Section>

            {overview.bills.length > 0 && (
              <Section title="Bills that repeat">
                <ul className="surface divide-y divide-zinc-100 px-4 dark:divide-zinc-800">
                  {overview.bills.map((bill) => (
                    <li key={bill.key} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0"><p className="truncate text-sm">{bill.description}</p><p className="text-xs text-zinc-500 dark:text-zinc-400">{bill.paid_this_month ? 'Paid this month' : `Usually around the ${ordinal(bill.day)}`}</p></div>
                      <span className={['money shrink-0 text-sm', bill.paid_this_month ? 'text-zinc-400' : 'font-medium'].join(' ')}>{formatMoney(bill.amount, bill.currency)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            <Section title="Ask your agent">
              <div className="flex flex-wrap gap-2">{STARTERS.map((starter) => <AskLink key={starter.label} ask={starter.ask}>{starter.label}</AskLink>)}</div>
            </Section>
          </div>
        )}
      </div>
    </AppShell>
  )
}
