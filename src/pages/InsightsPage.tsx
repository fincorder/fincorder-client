import { useEffect, useMemo, useState } from 'react'
import { ArrowDownRight, ArrowUpRight, Download, Loader2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AppShell, PageHeader } from '../components/layout/AppShell'
import { SpendingChart, type ChartBar } from '../components/insights/SpendingChart'
import { useAuth } from '../context/AuthContext'
import { formatDay, formatMoney } from '../lib/format'
import { exportReport, getReport, getReportOptions } from '../services/api/reports'
import type { ReportData, ReportFilters, ReportOptions } from '../types/reports'

type Period = 'month' | 'last' | 'quarter' | 'year' | 'all'
type Granularity = ReportFilters['granularity']

const PERIODS: { id: Period; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: 'last', label: 'Last month' },
  { id: 'quarter', label: '3 months' },
  { id: 'year', label: 'This year' },
  { id: 'all', label: 'All time' },
]

const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/** Today's date in the user's timezone, as a local Date at midnight. */
function todayIn(timeZone?: string) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date())
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value)
  return new Date(part('year'), part('month') - 1, part('day'))
}

function periodRange(period: Period, timeZone?: string): { from?: string; to?: string; granularity: Granularity } {
  const today = todayIn(timeZone)
  const y = today.getFullYear()
  const m = today.getMonth()
  // Periods still in progress end today, so comparisons are like-for-like (same number of days).
  if (period === 'month') return { from: iso(new Date(y, m, 1)), to: iso(today), granularity: 'day' }
  if (period === 'last') return { from: iso(new Date(y, m - 1, 1)), to: iso(new Date(y, m, 0)), granularity: 'day' }
  if (period === 'quarter') return { from: iso(new Date(y, m - 2, 1)), to: iso(today), granularity: 'week' }
  if (period === 'year') return { from: iso(new Date(y, 0, 1)), to: iso(today), granularity: 'month' }
  return { granularity: 'month' }
}

function isoWeekKey(date: Date) {
  const target = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const day = target.getUTCDay() || 7
  target.setUTCDate(target.getUTCDate() + 4 - day)
  const yearStart = new Date(Date.UTC(target.getUTCFullYear(), 0, 1))
  const week = Math.ceil(((target.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7)
  return `${target.getUTCFullYear()}-W${String(week).padStart(2, '0')}`
}

/** Every period in the range, including empty ones, so the chart's time axis is honest. */
function chartBars(data: ReportData, granularity: Granularity, from?: string, to?: string): ChartBar[] {
  const values = new Map(data.trend.map((row) => [row.period, Number(row.spending)]))
  if (!from || !to) {
    return data.trend.map((row) => ({ key: row.period, label: new Intl.DateTimeFormat('en', { month: 'short', year: '2-digit' }).format(new Date(`${row.period}-01T12:00:00`)), tooltip: new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(new Date(`${row.period}-01T12:00:00`)), value: Number(row.spending) }))
  }
  const bars: ChartBar[] = []
  const seen = new Set<string>()
  for (let date = new Date(`${from}T12:00:00`); iso(date) <= to; date.setDate(date.getDate() + 1)) {
    const key = granularity === 'day' ? iso(date) : granularity === 'week' ? isoWeekKey(date) : iso(date).slice(0, 7)
    if (seen.has(key)) continue
    seen.add(key)
    const label = granularity === 'day' ? String(date.getDate()) : granularity === 'week' ? new Intl.DateTimeFormat('en', { day: 'numeric', month: 'short' }).format(date) : new Intl.DateTimeFormat('en', { month: 'short' }).format(date)
    const tooltip = granularity === 'day' ? new Intl.DateTimeFormat('en', { weekday: 'short', day: 'numeric', month: 'short' }).format(date) : granularity === 'week' ? `Week of ${label}` : new Intl.DateTimeFormat('en', { month: 'long', year: 'numeric' }).format(date)
    bars.push({ key, label, tooltip, value: values.get(key) ?? 0 })
  }
  return bars
}

function baseFilters(currency: string, period: Period, timeZone?: string): ReportFilters {
  const range = periodRange(period, timeZone)
  return { date_from: range.from, date_to: range.to, currency, granularity: range.granularity, sort_by: 'amount', sort_order: 'desc', limit: 25, offset: 0, pivot_row: 'category', pivot_column: 'month', pivot_measure: 'amount' }
}

function Stat({ label, value, note, tone }: { label: string; value: string; note?: React.ReactNode; tone?: 'positive' | 'negative' }) {
  return (
    <div className="surface p-4">
      <p className="text-[13px] text-zinc-500 dark:text-zinc-400">{label}</p>
      <p className={['money mt-1 break-words text-lg font-semibold tracking-tight sm:text-2xl', tone === 'positive' ? 'text-emerald-600 dark:text-emerald-400' : tone === 'negative' ? 'text-red-600 dark:text-red-400' : ''].join(' ')}>{value}</p>
      {note && <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{note}</p>}
    </div>
  )
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="surface p-5">
      <div className="mb-4 flex items-center justify-between gap-2"><h2 className="text-[15px] font-semibold">{title}</h2>{action}</div>
      {children}
    </section>
  )
}

export function InsightsPage() {
  const { user } = useAuth()
  const timeZone = user?.timezone
  const [period, setPeriod] = useState<Period>('month')
  const [currency, setCurrency] = useState<string>()
  const [options, setOptions] = useState<ReportOptions>()
  const [overview, setOverview] = useState<ReportData>()
  const [people, setPeople] = useState<ReportData>()
  const [loading, setLoading] = useState(true)
  const [exporting, setExporting] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getReportOptions()
      .then((next) => {
        setOptions(next)
        const preferred = next.accounts.find(() => true)?.currency ?? next.currencies[0] ?? 'INR'
        setCurrency((current) => current ?? preferred)
      })
      .catch(() => setCurrency((current) => current ?? 'INR'))
  }, [])

  const filters = useMemo(() => currency ? baseFilters(currency, period, timeZone) : undefined, [currency, period, timeZone])

  useEffect(() => {
    if (!filters) return
    let active = true
    Promise.all([getReport('overview', filters), getReport('people', { ...filters, sort_by: 'owed_to_you', limit: 50 })])
      .then(([nextOverview, nextPeople]) => { if (active) { setOverview(nextOverview); setPeople(nextPeople); setError('') } })
      .catch((cause) => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load your insights.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [filters])

  function choosePeriod(next: Period) {
    if (next === period) return
    setLoading(true)
    setPeriod(next)
  }

  function chooseCurrency(next: string) {
    setLoading(true)
    setCurrency(next)
  }

  async function download() {
    if (!filters) return
    setExporting(true)
    try { await exportReport('activity', filters, `transactions-${period}`) }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not export.') }
    finally { setExporting(false) }
  }

  const periodMeta = PERIODS.find((item) => item.id === period)!
  const money = (value: string | number | undefined) => formatMoney(value, currency)
  const range = periodRange(period, timeZone)
  const days = range.from && range.to ? Math.round((new Date(`${range.to}T12:00:00`).getTime() - new Date(`${range.from}T12:00:00`).getTime()) / 86_400_000) + 1 : 0
  const previousLabel = period === 'last' ? 'the month before' : `the ${days} days before`
  const bars = overview ? chartBars(overview, range.granularity, range.from, range.to) : []

  const spending = Number(overview?.metrics.spending ?? 0)
  const previousSpending = Number(overview?.comparison?.spending ?? 0)
  const change = previousSpending > 0 ? (spending - previousSpending) / previousSpending : null

  const categoryRows = useMemo(() => {
    if (!overview) return []
    const source = overview.breakdowns.category_comparison.length ? overview.breakdowns.category_comparison : overview.breakdowns.categories
    const rows = source.filter((row) => Number(row.spending) > 0).sort((a, b) => Number(b.spending) - Number(a.spending))
    if (rows.length <= 7) return rows
    const rest = rows.slice(6)
    return [...rows.slice(0, 6), { ...rest[0], key: 'other', label: `Other (${rest.length})`, spending: String(rest.reduce((sum, row) => sum + Number(row.spending), 0)), previous_spending: undefined }]
  }, [overview])

  const owedToYou = (people?.rows ?? []).filter((row) => Number(row.owed_to_you) > 0)
  const youOwe = (people?.rows ?? []).filter((row) => Number(row.you_owe) > 0)
  const largest = overview?.rows ?? []
  const hasAnyData = spending > 0 || Number(overview?.metrics.income ?? 0) > 0 || owedToYou.length > 0 || youOwe.length > 0

  return (
    <AppShell>
      <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-8 sm:py-8">
        <PageHeader
          title="Insights"
          actions={<>
            {options && options.currencies.length > 1 && (
              <select aria-label="Currency" value={currency} onChange={(event) => chooseCurrency(event.target.value)} className="field field-sm">{options.currencies.map((code) => <option key={code} value={code}>{code}</option>)}</select>
            )}
            <button type="button" disabled={exporting || !filters} onClick={() => void download()} className="btn btn-secondary">{exporting ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />} Export</button>
          </>}
        />

        <div className="segmented mb-6 max-w-full overflow-x-auto" role="tablist" aria-label="Period">
          {PERIODS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={item.id === period} onClick={() => choosePeriod(item.id)} className={['segment whitespace-nowrap', item.id === period ? 'segment-active' : ''].join(' ')}>{item.label}</button>)}
        </div>

        {error && <p role="alert" className="alert-error mb-4">{error}</p>}

        {loading || !overview || !people ? (
          <div className="flex justify-center py-24"><Loader2 size={20} className="animate-spin text-zinc-400" /></div>
        ) : !hasAnyData ? (
          <div className="surface px-6 py-16 text-center">
            <p className="font-medium">Nothing recorded for {periodMeta.label.toLowerCase()}</p>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Tell Fincorder what you spent and your insights will show up here.</p>
            <Link to="/app" className="btn btn-primary mt-5">Go to chat</Link>
          </div>
        ) : (
          <div className="space-y-4 animate-message-in">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <Stat label="Spent" value={money(spending)} note={change === null ? (previousSpending === 0 && overview.comparison ? `Nothing spent ${previousLabel}` : undefined) : <span className="inline-flex items-center gap-0.5">{change > 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{Math.abs(Math.round(change * 100))}% {change > 0 ? 'more' : 'less'} than {previousLabel}</span>} />
              <Stat label="Income" value={money(overview.metrics.income)} />
              <Stat label="Owed to you" value={money(people.metrics.owed_to_you)} tone={Number(people.metrics.owed_to_you) > 0 ? 'positive' : undefined} note={owedToYou.length ? `${owedToYou.length} ${owedToYou.length === 1 ? 'person' : 'people'}` : undefined} />
              <Stat label="You owe" value={money(people.metrics.you_owe)} tone={Number(people.metrics.you_owe) > 0 ? 'negative' : undefined} note={youOwe.length ? `${youOwe.length} ${youOwe.length === 1 ? 'person' : 'people'}` : undefined} />
            </div>

            <Section title="Spending over time">
              <SpendingChart bars={bars} format={(value) => money(value)} compact={(value) => formatMoney(value, currency, { compact: true })} />
            </Section>

            <div className="grid gap-4 lg:grid-cols-2">
              <Section title="Where it went">
                {categoryRows.length === 0 ? <p className="py-6 text-center text-sm text-zinc-400">No spending in this period.</p> : (
                  <ul className="space-y-3.5">
                    {categoryRows.map((row) => {
                      const amount = Number(row.spending)
                      const share = spending > 0 ? amount / spending : 0
                      const previous = row.previous_spending === undefined ? undefined : Number(row.previous_spending)
                      const delta = previous ? (amount - previous) / previous : null
                      return (
                        <li key={row.key}>
                          <div className="flex items-baseline justify-between gap-3 text-sm">
                            <span className="min-w-0 truncate">{row.label}</span>
                            <span className="flex shrink-0 items-baseline gap-2">
                              {delta !== null && Math.abs(delta) >= 0.05 && <span className="text-xs text-zinc-400">{delta > 0 ? '↑' : '↓'} {Math.abs(Math.round(delta * 100))}%</span>}
                              {previous === 0 && overview.comparison && <span className="text-xs text-zinc-400">new</span>}
                              <span className="money font-medium">{money(amount)}</span>
                            </span>
                          </div>
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"><div className="h-full rounded-full bg-accent dark:bg-[#fb8a4c]" style={{ width: `${Math.max(share * 100, 1.5)}%` }} /></div>
                            <span className="money w-9 text-right text-xs text-zinc-400">{Math.round(share * 100)}%</span>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </Section>

              <Section title="People" action={<span className="text-xs text-zinc-400">All-time balances</span>}>
                {owedToYou.length === 0 && youOwe.length === 0 ? <p className="py-6 text-center text-sm text-zinc-400">You're all settled up.</p> : (
                  <div className="space-y-5">
                    {owedToYou.length > 0 && <div>
                      <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">Owes you</p>
                      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{owedToYou.map((row) => <li key={String(row.key)} className="flex justify-between gap-3 py-2 text-sm"><span className="truncate">{String(row.label)}</span><span className="money font-medium text-emerald-600 dark:text-emerald-400">{money(row.owed_to_you as string)}</span></li>)}</ul>
                    </div>}
                    {youOwe.length > 0 && <div>
                      <p className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">You owe</p>
                      <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{youOwe.map((row) => <li key={String(row.key)} className="flex justify-between gap-3 py-2 text-sm"><span className="truncate">{String(row.label)}</span><span className="money font-medium text-red-600 dark:text-red-400">{money(row.you_owe as string)}</span></li>)}</ul>
                    </div>}
                  </div>
                )}
              </Section>
            </div>

            {largest.length > 0 && (
              <Section title="Biggest expenses" action={<Link to="/app/transactions" className="text-[13px] text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100">See all</Link>}>
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {largest.slice(0, 5).map((row, index) => (
                    <li key={String(row.id ?? index)} className="flex items-center justify-between gap-3 py-2.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm">{String(row.description || row.category || 'Expense')}</p>
                        <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">{[row.category, row.transaction_date ? formatDay(String(row.transaction_date), timeZone) : null].filter(Boolean).join(' · ')}</p>
                      </div>
                      <span className="money shrink-0 text-sm font-medium">{money(row.amount as string)}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
          </div>
        )}
      </div>
    </AppShell>
  )
}
