import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Loader2, Plus, Search, SlidersHorizontal } from 'lucide-react'
import { Dialog } from '../components/ui/Dialog'
import { AppShell, PageHeader } from '../components/layout/AppShell'
import { useAuth } from '../context/AuthContext'
import { formatDay, formatMoney } from '../lib/format'
import { ApiError } from '../services/api/client'
import { getAccounts, getCategories, getPeople } from '../services/api/resources'
import { archiveTransaction, createManualTransaction, getTransactionsPage, updateTransaction } from '../services/api/transactions'
import type { Account, Category, Person } from '../types/resources'
import type { TransactionType } from '../types/capture'
import type { TransactionFilterType, TransactionPayload, TransactionRecord } from '../types/transactions'

type TransactionDraft = Omit<TransactionPayload, 'transaction_date'> & { transaction_date: string }
type DatePreset = 'current_month' | 'last_month' | 'month' | 'all'
type Sort = 'transaction_date:desc' | 'transaction_date:asc' | 'amount:desc' | 'amount:asc'

const PAGE_SIZE = 40
const typeLabels: Record<TransactionType, string> = { expense: 'Expense', income: 'Income', transfer: 'Transfer', lend: 'Lent', borrow: 'Borrowed', repayment: 'Repayment' }

function today() { return new Date().toISOString().slice(0, 10) }
function dateOnly(value: string) { return value.slice(0, 10) }
function toDateTime(value: string) { return value.length === 10 ? `${value}T12:00:00Z` : value }
function monthValue(offset = 0) {
  const now = new Date()
  const date = new Date(now.getFullYear(), now.getMonth() + offset, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function monthRange(month: string) {
  if (!month) return { from: undefined, to: undefined }
  const [year, monthNumber] = month.split('-').map(Number)
  const lastDay = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
  return { from: `${month}-01`, to: `${month}-${String(lastDay).padStart(2, '0')}` }
}

function emptyDraft(accounts: Account[]): TransactionDraft {
  const defaultAccount = accounts.find((account) => account.is_default) ?? accounts[0]
  return { account_id: defaultAccount?.id ?? '', category_id: null, person_id: null, type: 'expense', direction: 'debit', amount: '', currency: defaultAccount?.currency ?? 'INR', description: '', transaction_date: today() }
}

function draftFromTransaction(transaction: TransactionRecord): TransactionDraft {
  return { account_id: transaction.account_id, category_id: transaction.category_id, person_id: transaction.person_id, type: transaction.type, direction: transaction.direction, amount: transaction.amount, currency: transaction.currency, description: transaction.description ?? '', transaction_date: dateOnly(transaction.transaction_date) }
}

function transactionPayload(draft: TransactionDraft): TransactionPayload {
  return { ...draft, amount: draft.amount.trim(), description: draft.description?.trim() || null, transaction_date: toDateTime(draft.transaction_date) }
}

interface TransactionFieldsProps { draft: TransactionDraft; setDraft: (next: TransactionDraft) => void; accounts: Account[]; categories: Category[]; people: Person[] }

function TransactionFields({ draft, setDraft, accounts, categories, people }: TransactionFieldsProps) {
  function update<K extends keyof TransactionDraft>(field: K, value: TransactionDraft[K]) { setDraft({ ...draft, [field]: value }) }
  const categoryType = draft.type === 'income' ? 'income' : 'expense'
  const availableCategories = categories.filter((category) => category.type === categoryType)
  return <div className="grid gap-4 sm:grid-cols-2">
    <label className="sm:col-span-2"><span className="label">Description</span><input autoFocus value={draft.description ?? ''} onChange={(event) => update('description', event.target.value)} placeholder="What was it for?" className="field" /></label>
    <label><span className="label">Amount</span><input required min="0.01" step="0.01" type="number" inputMode="decimal" value={draft.amount} onChange={(event) => update('amount', event.target.value)} placeholder="0.00" className="field money" /></label>
    <label><span className="label">Currency</span><input required maxLength={3} value={draft.currency} onChange={(event) => update('currency', event.target.value.toUpperCase())} className="field" /></label>
    <label><span className="label">Type</span><select value={draft.type} onChange={(event) => update('type', event.target.value as TransactionType)} className="field">{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    <div><span className="label">Money</span><div className="segmented grid h-10 w-full grid-cols-2"><button type="button" onClick={() => update('direction', 'debit')} className={['segment', draft.direction === 'debit' ? 'segment-active' : ''].join(' ')}>Going out</button><button type="button" onClick={() => update('direction', 'credit')} className={['segment', draft.direction === 'credit' ? 'segment-active' : ''].join(' ')}>Coming in</button></div></div>
    <label><span className="label">Account</span><select required value={draft.account_id} onChange={(event) => { const account = accounts.find((item) => item.id === event.target.value); setDraft({ ...draft, account_id: event.target.value, currency: account?.currency ?? draft.currency }) }} className="field"><option value="">Choose an account</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select></label>
    <label><span className="label">Date</span><input required type="date" value={draft.transaction_date} onChange={(event) => update('transaction_date', event.target.value)} className="field" /></label>
    <label><span className="label">Category</span><select value={draft.category_id ?? ''} onChange={(event) => update('category_id', event.target.value || null)} className="field"><option value="">None</option>{availableCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
    <label><span className="label">Person</span><select value={draft.person_id ?? ''} onChange={(event) => update('person_id', event.target.value || null)} className="field"><option value="">None</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
  </div>
}

export function TransactionsPage() {
  const { user } = useAuth()
  const [items, setItems] = useState<TransactionRecord[]>([])
  const [total, setTotal] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [searchInput, setSearchInput] = useState('')
  const [search, setSearch] = useState('')
  const [type, setType] = useState<TransactionFilterType>('all')
  const [accountFilter, setAccountFilter] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('')
  const [personFilter, setPersonFilter] = useState('')
  const [datePreset, setDatePreset] = useState<DatePreset>('current_month')
  const [selectedMonth, setSelectedMonth] = useState(monthValue())
  const [sort, setSort] = useState<Sort>('transaction_date:desc')
  const [page, setPage] = useState(0)
  const [reload, setReload] = useState(0)
  const [showFilters, setShowFilters] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [modal, setModal] = useState<'create' | 'edit' | 'archive' | null>(null)
  const [editTransaction, setEditTransaction] = useState<TransactionRecord | null>(null)
  const [draft, setDraft] = useState<TransactionDraft>(() => emptyDraft([]))
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    Promise.all([getAccounts(), getCategories(), getPeople()]).then(([nextAccounts, nextCategories, nextPeople]) => { setAccounts(nextAccounts); setCategories(nextCategories); setPeople(nextPeople) }).catch(showError)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => { if (searchInput.trim() !== search) { setSearch(searchInput.trim()); resetList() } }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput, search])

  const dateRange = useMemo(() => {
    if (datePreset === 'current_month') return monthRange(monthValue())
    if (datePreset === 'last_month') return monthRange(monthValue(-1))
    if (datePreset === 'month') return monthRange(selectedMonth)
    return { from: undefined, to: undefined }
  }, [datePreset, selectedMonth])

  useEffect(() => {
    let mounted = true
    const [sortBy, sortOrder] = sort.split(':') as ['transaction_date' | 'amount', 'asc' | 'desc']
    getTransactionsPage({ limit: PAGE_SIZE, offset: page * PAGE_SIZE, search: search || undefined, type, accountId: accountFilter || undefined, categoryId: categoryFilter || undefined, personId: personFilter || undefined, dateFrom: dateRange.from, dateTo: dateRange.to, sortBy, sortOrder })
      .then((next) => { if (!mounted) return; setItems((current) => page === 0 ? next.items : [...current, ...next.items]); setTotal(next.total); setHasNext(next.has_next) })
      .catch((requestError) => { if (mounted) showError(requestError) })
      .finally(() => { if (mounted) setIsLoading(false) })
    return () => { mounted = false }
  }, [accountFilter, categoryFilter, dateRange.from, dateRange.to, page, personFilter, search, sort, type, reload])

  function showError(requestError: unknown) { setError(requestError instanceof ApiError ? requestError.message : 'Something went wrong. Please try again.'); setNotice('') }
  function resetList() { setPage(0); setIsLoading(true) }
  function setFilter<T>(setter: (value: T) => void, value: T) { setter(value); resetList() }
  function refresh() { setReload((current) => current + 1); resetList() }
  function closeModal() { if (isSaving) return; setModal(null); setEditTransaction(null) }

  function openCreate() { setError(''); setNotice(''); setDraft(emptyDraft(accounts)); setModal('create') }
  function openEdit(transaction: TransactionRecord) { setError(''); setNotice(''); setEditTransaction(transaction); setDraft(draftFromTransaction(transaction)); setModal('edit') }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault(); setError(''); setIsSaving(true)
    try {
      if (modal === 'edit' && editTransaction) { await updateTransaction(editTransaction.id, transactionPayload(draft)); setNotice('Transaction updated.') }
      else { await createManualTransaction(transactionPayload(draft)); setNotice('Transaction added.') }
      setModal(null); setEditTransaction(null); refresh()
    } catch (requestError) { showError(requestError) } finally { setIsSaving(false) }
  }

  async function confirmArchive() {
    if (!editTransaction) return
    setIsSaving(true); setError('')
    try { await archiveTransaction(editTransaction.id); setModal(null); setEditTransaction(null); setNotice('Transaction archived.'); refresh() } catch (requestError) { showError(requestError) } finally { setIsSaving(false) }
  }

  const accountMap = useMemo(() => new Map(accounts.map((account) => [account.id, account])), [accounts])
  const categoryMap = useMemo(() => new Map(categories.map((category) => [category.id, category])), [categories])
  const personMap = useMemo(() => new Map(people.map((person) => [person.id, person])), [people])
  const groupByDay = sort.startsWith('transaction_date')
  const groups = useMemo(() => {
    if (!groupByDay) return [{ key: 'all', label: '', items }]
    const result: { key: string; label: string; items: TransactionRecord[] }[] = []
    for (const item of items) {
      const key = dateOnly(item.transaction_date)
      if (result.at(-1)?.key !== key) result.push({ key, label: formatDay(key, user?.timezone), items: [] })
      result.at(-1)!.items.push(item)
    }
    return result
  }, [groupByDay, items, user?.timezone])
  const activeFilterCount = [accountFilter, categoryFilter, personFilter, type !== 'all' ? type : '', sort !== 'transaction_date:desc' ? sort : ''].filter(Boolean).length

  return <AppShell>
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader title="Transactions" description={isLoading && page === 0 ? undefined : `${total} ${total === 1 ? 'transaction' : 'transactions'}`} actions={<button type="button" onClick={openCreate} className="btn btn-primary"><Plus size={15} /> Add</button>} />

      <div className="mb-4 flex flex-wrap gap-2">
        <label className="relative min-w-48 flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search" aria-label="Search transactions" className="field h-9 pl-9" />
        </label>
        <select aria-label="Period" value={datePreset} onChange={(event) => setFilter(setDatePreset, event.target.value as DatePreset)} className="field field-sm"><option value="current_month">This month</option><option value="last_month">Last month</option><option value="month">Pick a month</option><option value="all">All time</option></select>
        {datePreset === 'month' && <input type="month" aria-label="Month" value={selectedMonth} onChange={(event) => setFilter(setSelectedMonth, event.target.value)} className="field field-sm pr-3" />}
        <button type="button" onClick={() => setShowFilters((current) => !current)} aria-expanded={showFilters} className={['btn btn-secondary', activeFilterCount ? 'border-zinc-400 dark:border-zinc-500' : ''].join(' ')}><SlidersHorizontal size={14} /> Filters{activeFilterCount ? ` · ${activeFilterCount}` : ''}</button>
      </div>

      {showFilters && <div className="surface mb-4 flex flex-wrap items-center gap-2 p-3">
        <select aria-label="Type" value={type} onChange={(event) => setFilter(setType, event.target.value as TransactionFilterType)} className="field field-sm"><option value="all">All types</option>{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <select aria-label="Account" value={accountFilter} onChange={(event) => setFilter(setAccountFilter, event.target.value)} className="field field-sm max-w-44"><option value="">All accounts</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select>
        <select aria-label="Category" value={categoryFilter} onChange={(event) => setFilter(setCategoryFilter, event.target.value)} className="field field-sm max-w-44"><option value="">All categories</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select>
        <select aria-label="Person" value={personFilter} onChange={(event) => setFilter(setPersonFilter, event.target.value)} className="field field-sm max-w-44"><option value="">Anyone</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
        <select aria-label="Sort" value={sort} onChange={(event) => setFilter(setSort, event.target.value as Sort)} className="field field-sm"><option value="transaction_date:desc">Newest first</option><option value="transaction_date:asc">Oldest first</option><option value="amount:desc">Largest first</option><option value="amount:asc">Smallest first</option></select>
        {activeFilterCount > 0 && <button type="button" onClick={() => { setType('all'); setAccountFilter(''); setCategoryFilter(''); setPersonFilter(''); setSort('transaction_date:desc'); resetList() }} className="btn btn-ghost h-9">Clear</button>}
      </div>}

      {error && <p className="alert-error mb-4">{error}</p>}
      {notice && <p className="alert-success mb-4">{notice}</p>}

      {isLoading && page === 0 ? <div className="flex justify-center py-20"><Loader2 size={20} className="animate-spin text-zinc-400" /></div>
        : items.length === 0 ? <div className="py-20 text-center"><p className="font-medium">No transactions found</p><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Try another period or filter, or add one from chat.</p></div>
        : <div className="space-y-6">
          {groups.map((group) => <section key={group.key}>
            {group.label && <h2 className="mb-1 px-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">{group.label}</h2>}
            <ul className="divide-y divide-zinc-100 dark:divide-zinc-800/80">
              {group.items.map((transaction) => {
                const account = accountMap.get(transaction.account_id)
                const category = categoryMap.get(transaction.category_id ?? '')
                const person = personMap.get(transaction.person_id ?? '')
                const isCredit = transaction.direction === 'credit'
                const title = transaction.description || category?.name || typeLabels[transaction.type]
                const meta = [transaction.type !== 'expense' ? typeLabels[transaction.type] : null, category?.name, person?.name, account?.name, groupByDay ? null : formatDay(dateOnly(transaction.transaction_date), user?.timezone)].filter((item) => item && item !== title)
                return <li key={transaction.id}>
                  <button type="button" onClick={() => openEdit(transaction)} className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900">
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-zinc-100 text-[13px] font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{(category?.name ?? title).charAt(0).toUpperCase()}</span>
                    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title}</span>{meta.length > 0 && <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">{meta.join(' · ')}</span>}</span>
                    <span className={['money shrink-0 text-sm font-medium', isCredit ? 'text-emerald-600 dark:text-emerald-400' : ''].join(' ')}>{isCredit ? '+' : '−'}{formatMoney(transaction.amount, transaction.currency)}</span>
                  </button>
                </li>
              })}
            </ul>
          </section>)}
          {hasNext && <div className="flex justify-center"><button type="button" disabled={isLoading} onClick={() => { setIsLoading(true); setPage((current) => current + 1) }} className="btn btn-secondary">{isLoading ? <Loader2 size={14} className="animate-spin" /> : null} Load more</button></div>}
        </div>}
    </div>

    {(modal === 'create' || modal === 'edit') && <Dialog title={modal === 'create' ? 'Add transaction' : 'Edit transaction'} onClose={closeModal}>
      <form onSubmit={(event) => void handleSubmit(event)}>
        <TransactionFields draft={draft} setDraft={setDraft} accounts={accounts} categories={categories} people={people} />
        {error && <p className="alert-error mt-4">{error}</p>}
        <div className="mt-6 flex items-center gap-2">
          {modal === 'edit' && <button type="button" disabled={isSaving} onClick={() => setModal('archive')} className="btn btn-ghost text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/10">Archive</button>}
          <button type="button" disabled={isSaving} onClick={closeModal} className="btn btn-secondary ml-auto">Cancel</button>
          <button type="submit" disabled={isSaving || !draft.account_id} className="btn btn-primary">{isSaving && <Loader2 size={14} className="animate-spin" />} {modal === 'create' ? 'Add' : 'Save'}</button>
        </div>
      </form>
    </Dialog>}

    {modal === 'archive' && editTransaction && <Dialog title="Archive this transaction?" size="sm" onClose={() => { if (!isSaving) setModal('edit') }}>
      <p className="text-sm text-zinc-600 dark:text-zinc-300">“{editTransaction.description || typeLabels[editTransaction.type]}” for <span className="money font-medium">{formatMoney(editTransaction.amount, editTransaction.currency)}</span> will be removed from your history and totals.</p>
      <div className="mt-6 flex justify-end gap-2"><button type="button" disabled={isSaving} onClick={() => setModal('edit')} className="btn btn-secondary">Keep it</button><button type="button" disabled={isSaving} onClick={() => void confirmArchive()} className="btn btn-danger">{isSaving && <Loader2 size={14} className="animate-spin" />} Archive</button></div>
    </Dialog>}
  </AppShell>
}
