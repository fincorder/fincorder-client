import { ArrowDownRight, ArrowUpRight } from 'lucide-react'
import { formatDay, formatMoney } from '../../lib/format'
import type { AnswerCard as Card } from '../../types/capture'
import { ActionCard, AffordCard, BudgetList, GoalCard } from '../agent/AgentCards'
import { CapabilityGroups } from './ChatHome'

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3 w-full max-w-lg rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="mb-2 text-xs font-medium text-zinc-500 dark:text-zinc-400">{capitalise(title)}</p>
      {children}
    </div>
  )
}

function SummaryCard({ card }: { card: Extract<Card, { kind: 'summary' }> }) {
  const filters = Object.values(card.filters ?? {})
  return (
    <Shell title={[card.title, ...filters].join(' · ')}>
      <div className="space-y-4">
        {card.rows.map((row) => {
          const spent = Number(row.spent)
          return (
            <div key={row.currency}>
              <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                <div><p className="text-xs text-zinc-500 dark:text-zinc-400">Spent</p><p className="money text-xl font-semibold tracking-tight">{formatMoney(row.spent, row.currency)}</p></div>
                {Number(row.income) > 0 && <div><p className="text-xs text-zinc-500 dark:text-zinc-400">Income</p><p className="money text-xl font-semibold tracking-tight text-emerald-600 dark:text-emerald-400">{formatMoney(row.income, row.currency)}</p></div>}
              </div>
              {row.change_percent !== null && row.previous_label && (
                <p className="mt-1 inline-flex items-center gap-0.5 text-xs text-zinc-500 dark:text-zinc-400">{row.change_percent > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(row.change_percent)}% {row.change_percent > 0 ? 'more' : 'less'} than {row.previous_label}</p>
              )}
              {row.categories.length > 0 && spent > 0 && (
                <ul className="mt-3 space-y-2">
                  {row.categories.map((category) => (
                    <li key={category.label}>
                      <div className="flex justify-between gap-3 text-[13px]"><span className="truncate">{category.label}</span><span className="money shrink-0 text-zinc-600 dark:text-zinc-300">{formatMoney(category.amount, row.currency)}</span></div>
                      <div className="mt-1 h-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-full rounded-full bg-accent dark:bg-[#fb8a4c]" style={{ width: `${Math.max(category.share, 2)}%` }} /></div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </Shell>
  )
}

function PeopleCard({ card }: { card: Extract<Card, { kind: 'people' }> }) {
  if (!card.owed_to_you.length && !card.you_owe.length) return null
  const list = (rows: typeof card.owed_to_you, tone: string) => (
    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
      {rows.map((row) => <li key={`${row.person}-${row.currency}`} className="flex justify-between gap-3 py-1.5 text-sm"><span className="truncate">{row.person}</span><span className={`money shrink-0 font-medium ${tone}`}>{formatMoney(row.amount, row.currency)}</span></li>)}
    </ul>
  )
  return (
    <Shell title={card.title}>
      <div className="space-y-3">
        {card.owed_to_you.length > 0 && <div><p className="text-xs text-zinc-500 dark:text-zinc-400">Owes you</p>{list(card.owed_to_you, 'text-emerald-600 dark:text-emerald-400')}</div>}
        {card.you_owe.length > 0 && <div><p className="text-xs text-zinc-500 dark:text-zinc-400">You owe</p>{list(card.you_owe, 'text-red-600 dark:text-red-400')}</div>}
      </div>
    </Shell>
  )
}

function TransactionsCard({ card }: { card: Extract<Card, { kind: 'transactions' }> }) {
  if (!card.items.length) return null
  return (
    <Shell title={`${card.title} · ${card.count} ${card.count === 1 ? 'match' : 'matches'}`}>
      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {card.items.map((item, index) => {
          const isCredit = item.direction === 'credit'
          return (
            <li key={index} className="flex items-center justify-between gap-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm">{item.description || item.category || item.type}</p>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{[formatDay(item.date), item.category, item.person].filter(Boolean).join(' · ')}</p>
              </div>
              <span className={`money shrink-0 text-sm font-medium ${isCredit ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>{isCredit ? '+' : ''}{formatMoney(item.amount, item.currency)}</span>
            </li>
          )
        })}
      </ul>
      {card.count > card.items.length && <p className="pt-2 text-xs text-zinc-500 dark:text-zinc-400">Showing {card.items.length} of {card.count}{card.totals.map((total) => Number(total.money_out) > 0 ? ` · ${formatMoney(total.money_out, total.currency)} out in total` : '').join('')}</p>}
    </Shell>
  )
}

function periodLabel(period: string, granularity: 'day' | 'week' | 'month') {
  if (granularity === 'month') return new Intl.DateTimeFormat('en', { month: 'short' }).format(new Date(`${period}-01T12:00:00`))
  if (granularity === 'day') return String(Number(period.slice(8, 10)))
  return period.replace(/^\d{4}-/, '')
}

function TrendCard({ card }: { card: Extract<Card, { kind: 'trend' }> }) {
  if (!card.bars.length) return null
  const max = Math.max(...card.bars.map((bar) => Number(bar.spent)), 1)
  return (
    <Shell title={card.title}>
      <div className="flex h-24 items-end gap-[2px]">
        {card.bars.map((bar) => (
          <div key={bar.period} className="flex h-full min-w-0 flex-1 items-end" title={`${bar.period}: ${formatMoney(bar.spent, card.currency)}`}>
            <span className="block w-full rounded-t-[4px] bg-accent dark:bg-[#fb8a4c]" style={{ height: `${Math.max((Number(bar.spent) / max) * 100, 3)}%` }} />
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-zinc-400" aria-hidden="true">
        {card.bars.map((bar, index) => <span key={bar.period} className="min-w-0 flex-1 truncate text-center">{card.bars.length <= 12 || index % Math.ceil(card.bars.length / 6) === 0 ? periodLabel(bar.period, card.granularity) : ''}</span>)}
      </div>
      <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">Total <span className="money font-medium text-zinc-700 dark:text-zinc-300">{formatMoney(card.total, card.currency)}</span></p>
    </Shell>
  )
}

export function AnswerCard({ card }: { card: Card }) {
  if (card.kind === 'summary') return <SummaryCard card={card} />
  if (card.kind === 'people') return <PeopleCard card={card} />
  if (card.kind === 'transactions') return <TransactionsCard card={card} />
  if (card.kind === 'trend') return <TrendCard card={card} />
  if (card.kind === 'budgets') return <Shell title={card.title}><BudgetList rows={card.rows} /></Shell>
  if (card.kind === 'goal') return <Shell title="Savings goal"><GoalCard goal={card} /></Shell>
  if (card.kind === 'afford') return <AffordCard data={card} />
  if (card.kind === 'capabilities') return <div className="mt-3 w-full max-w-2xl"><CapabilityGroups groups={card.groups} /></div>
  if (card.kind === 'proposal') {
    const { action_id: id, action_kind: kind, title, ...payload } = card
    return <ActionCard compact action={{ id, kind, title, body: '', status: 'pending', payload, created_at: '' }} />
  }
  return null
}
