import { Check, ChevronDown, Loader2, Pencil, Plus } from 'lucide-react'
import { formatDay, formatMoney } from '../../lib/format'
import { useEffect, useMemo, useState } from 'react'
import { ApiError } from '../../services/api/client'
import { createAccount, createCategory, createPerson } from '../../services/api/resources'
import { loadResources } from '../../hooks/useResources'
import type { Account, Category, Person } from '../../types/resources'
import type { TransactionProposal, TransactionType } from '../../types/capture'

interface TransactionProposalCardProps {
  transactions: TransactionProposal[]
  onConfirm: (transactions: TransactionProposal[]) => void
  onReject: () => void
  isSubmitting?: boolean
  status?: string
  onSave?: (transactions: TransactionProposal[]) => void
  onUndo?: () => void
}

interface EntityComboboxProps {
  label: string
  value: string | null
  options: string[]
  placeholder: string
  onChange: (value: string | null) => void
  onCreate?: (name: string) => Promise<string>
}

const typeLabels: Record<TransactionType, string> = {
  expense: 'Expense', income: 'Income', transfer: 'Transfer', lend: 'Lend', borrow: 'Borrow', repayment: 'Repayment',
}

const inputClass = 'field mt-1.5'
const labelClass = 'text-[13px] font-medium text-zinc-700 dark:text-zinc-300'

function dateInputValue(value: string | null) {
  return value ? value.slice(0, 10) : ''
}

function EntityCombobox({ label, value, options, placeholder, onChange, onCreate }: EntityComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const query = value ?? ''
  const [isCreating, setIsCreating] = useState(false)
  const [creationError, setCreationError] = useState('')

  const filteredOptions = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()
    return options.filter((option) => option.toLowerCase().includes(normalizedQuery)).slice(0, 8)
  }, [options, query])
  const hasExactMatch = options.some((option) => option.toLowerCase() === query.trim().toLowerCase())
  const canAdd = Boolean(onCreate && query.trim() && !hasExactMatch)

  function choose(option: string) {
    onChange(option)
    setIsOpen(false)
  }

  async function addOption() {
    if (!onCreate || !query.trim()) return
    setIsCreating(true)
    setCreationError('')
    try {
      const createdName = await onCreate(query.trim())
      choose(createdName)
    } catch (error) {
      setCreationError(error instanceof ApiError ? error.message : 'Could not add this option.')
    } finally {
      setIsCreating(false)
    }
  }

  return <div className="relative">
    <label className={labelClass}>{label}</label>
    <div className="relative">
      <input value={query} placeholder={placeholder} onFocus={() => setIsOpen(true)} onChange={(event) => { onChange(event.target.value || null); setIsOpen(true) }} className={`${inputClass} pr-9`} />
      <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 mt-[3px] -translate-y-1/2 text-zinc-400" />
    </div>
    {isOpen && <>
      <button type="button" aria-label="Close options" className="fixed inset-0 z-10 cursor-default" onClick={() => setIsOpen(false)} />
      <div className="absolute left-0 right-0 top-full z-20 mt-1 overflow-hidden rounded-lg border border-zinc-200 bg-white p-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
        {filteredOptions.map((option) => <button key={option} type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => choose(option)} className="flex w-full items-center rounded-md px-2.5 py-1.5 text-left text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800">{option}</button>)}
        {canAdd && <button type="button" disabled={isCreating} onMouseDown={(event) => event.preventDefault()} onClick={() => void addOption()} className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm font-medium text-zinc-900 hover:bg-zinc-100 disabled:opacity-50 dark:text-zinc-100 dark:hover:bg-zinc-800">{isCreating ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />} Add “{query.trim()}”</button>}
        {!filteredOptions.length && !canAdd && <p className="px-2.5 py-1.5 text-sm text-zinc-400">No matches.</p>}
        {creationError && <p className="px-2.5 py-1.5 text-sm text-red-600">{creationError}</p>}
      </div>
    </>}
  </div>
}

export function TransactionProposalCard({ transactions, onConfirm, onReject, onSave, onUndo, status = 'awaiting_confirmation', isSubmitting = false }: TransactionProposalCardProps) {
  const canReview = status === 'awaiting_confirmation'
  const [drafts, setDrafts] = useState(transactions)
  const [isEditing, setIsEditing] = useState(false)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [isLoadingResources, setIsLoadingResources] = useState(canReview)
  const [resourceError, setResourceError] = useState('')
  const [isResourceSaving, setIsResourceSaving] = useState(false)

  useEffect(() => {
    if (!canReview) return
    let mounted = true
    loadResources()
      .then((next) => { if (mounted) { setAccounts(next.accounts); setCategories(next.categories); setPeople(next.people) } })
      .catch((requestError) => { if (mounted) setResourceError(requestError instanceof ApiError ? requestError.message : 'Could not load your options.') })
      .finally(() => { if (mounted) setIsLoadingResources(false) })
    return () => { mounted = false }
  }, [canReview])

  function update(index: number, field: keyof TransactionProposal, value: string | null) {
    setDrafts((current) => current.map((transaction, transactionIndex) => transactionIndex === index ? {
      ...transaction,
      [field]: field === 'amount' ? (value === '' ? null : value) : (value || null),
      clear_fields: transaction.operation === 'update' && ['category', 'person', 'description'].includes(field)
        ? [...transaction.clear_fields.filter((item) => item !== field), ...(!value ? [field] : [])]
        : transaction.clear_fields,
    } : transaction))
  }

  async function addAccount(name: string, currency = 'INR') {
    setIsResourceSaving(true)
    try { const created = await createAccount(name, currency); setAccounts((current) => [...current, created]); return created.name } finally { setIsResourceSaving(false) }
  }

  async function addCategory(name: string, type: 'expense' | 'income') {
    setIsResourceSaving(true)
    try { const created = await createCategory(name, type); setCategories((current) => [...current, created]); return created.name } finally { setIsResourceSaving(false) }
  }

  async function addPerson(name: string) {
    setIsResourceSaving(true)
    try { const created = await createPerson(name); setPeople((current) => [...current, created]); return created.name } finally { setIsResourceSaving(false) }
  }

  function renderEditor(transaction: TransactionProposal, index: number) {
    const categoryType = transaction.type === 'income' ? 'income' : 'expense'
    return <div className="grid gap-3 sm:grid-cols-2">
      <label className={labelClass}>Amount<input value={transaction.amount ?? ''} onChange={(event) => update(index, 'amount', event.target.value)} inputMode="decimal" placeholder="0.00" className={inputClass} /></label>
      <label className={labelClass}>Currency<input value={transaction.currency ?? ''} onChange={(event) => update(index, 'currency', event.target.value.toUpperCase())} maxLength={3} className={inputClass} /></label>
      <label className={labelClass}>Type<select value={transaction.type ?? ''} onChange={(event) => update(index, 'type', event.target.value || null)} className={inputClass}><option value="">Select type</option>{Object.entries(typeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <div><p className={labelClass}>Money</p><div className="segmented mt-1.5 grid h-10 w-full grid-cols-2"><button type="button" onClick={() => update(index, 'direction', 'debit')} className={['segment', transaction.direction === 'debit' ? 'segment-active' : ''].join(' ')}>Going out</button><button type="button" onClick={() => update(index, 'direction', 'credit')} className={['segment', transaction.direction === 'credit' ? 'segment-active' : ''].join(' ')}>Coming in</button></div></div>
      <EntityCombobox label="Account" value={transaction.account} options={accounts.map((item) => item.name)} placeholder={isLoadingResources ? 'Loading…' : 'Search or add'} onChange={(value) => update(index, 'account', value)} onCreate={(name) => addAccount(name, transaction.currency || 'INR')} />
      <EntityCombobox label="Category" value={transaction.category} options={categories.filter((item) => item.type === categoryType).map((item) => item.name)} placeholder={isLoadingResources ? 'Loading…' : 'Search or add'} onChange={(value) => update(index, 'category', value)} onCreate={(name) => addCategory(name, categoryType)} />
      <EntityCombobox label="Person" value={transaction.person} options={people.map((item) => item.name)} placeholder={isLoadingResources ? 'Loading…' : 'Search or add'} onChange={(value) => update(index, 'person', value)} onCreate={addPerson} />
      <label className={labelClass}>Date<input type="date" value={dateInputValue(transaction.transaction_date)} onChange={(event) => update(index, 'transaction_date', event.target.value || null)} className={inputClass} /></label>
      <label className={`${labelClass} sm:col-span-2`}>Description<input value={transaction.description ?? ''} onChange={(event) => update(index, 'description', event.target.value)} placeholder="What was this for?" className={inputClass} /></label>
    </div>
  }

  const statusLabel = canReview ? 'Check and save' : status === 'completed' ? 'Saved' : status === 'rejected' ? 'Discarded' : 'Waiting for details'
  const isDone = status === 'completed' || status === 'rejected'

  return <div className={['mt-3 w-full max-w-lg rounded-xl border bg-white dark:bg-zinc-900', canReview ? 'border-zinc-200 shadow-sm dark:border-zinc-700' : 'border-zinc-200/70 dark:border-zinc-800'].join(' ')}>
    <div className="flex items-center justify-between gap-2 px-4 pt-3">
      <p className={['flex items-center gap-1.5 text-xs font-medium', status === 'completed' ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-500 dark:text-zinc-400'].join(' ')}>{status === 'completed' && <Check size={13} strokeWidth={2.5} />}{statusLabel}</p>
      {canReview && <button type="button" disabled={isSubmitting} onClick={() => setIsEditing((current) => !current)} className="btn btn-ghost h-7 px-2 text-xs"><Pencil size={12} /> {isEditing ? 'Done editing' : 'Edit'}</button>}
      {status === 'completed' && onUndo && <button type="button" disabled={isSubmitting} onClick={onUndo} className="btn btn-ghost h-7 px-2 text-xs">Undo</button>}
    </div>

    <div className={['divide-y divide-zinc-100 px-4 dark:divide-zinc-800', isDone ? 'opacity-70' : ''].join(' ')}>
      {resourceError && isEditing && <p className="alert-error my-2">{resourceError}</p>}
      {drafts.map((transaction, index) => {
        const isCredit = transaction.direction === 'credit'
        const personTitle = transaction.person && ({ lend: `Lent to ${transaction.person}`, borrow: `Borrowed from ${transaction.person}`, repayment: isCredit ? `Repaid by ${transaction.person}` : `Repaid to ${transaction.person}` } as Record<string, string>)[transaction.type ?? '']
        const title = transaction.description || personTitle || (transaction.type ? typeLabels[transaction.type] : 'Transaction')
        const details = [transaction.type && typeLabels[transaction.type], transaction.category, transaction.account, transaction.person, transaction.transaction_date && formatDay(dateInputValue(transaction.transaction_date))].filter(Boolean)
        return <div key={`${transaction.transaction_id ?? 'new'}-${index}`} className="py-3">
          {transaction.operation !== 'create' && <p className="mb-1 text-xs font-medium text-amber-600 dark:text-amber-400">{transaction.operation === 'delete' ? 'Remove this transaction' : 'Change an existing transaction'}</p>}
          {isEditing && canReview && transaction.operation !== 'delete' ? renderEditor(transaction, index) : <>
            <div className="flex items-baseline justify-between gap-4">
              <p className={['min-w-0 truncate text-[15px] font-medium', status === 'rejected' ? 'line-through' : ''].join(' ')}>{title}</p>
              <p className={['money shrink-0 text-[15px] font-semibold', isCredit ? 'text-emerald-600 dark:text-emerald-400' : ''].join(' ')}>{transaction.amount === null || transaction.amount === undefined || transaction.amount === '' ? <span className="font-normal text-zinc-400">Amount?</span> : `${isCredit ? '+' : ''}${formatMoney(transaction.amount, transaction.currency || 'INR')}`}</p>
            </div>
            {details.length > 0 && <p className="mt-0.5 truncate text-[13px] text-zinc-500 dark:text-zinc-400">{details.join(' · ')}</p>}
          </>}
        </div>
      })}
    </div>

    {canReview && <div className="flex gap-2 border-t border-zinc-100 p-3 dark:border-zinc-800">
      {isEditing && onSave && <button type="button" disabled={isSubmitting || isResourceSaving} onClick={() => onSave(drafts)} className="btn btn-ghost">Save for later</button>}
      <button type="button" disabled={isSubmitting || isResourceSaving} onClick={onReject} className="btn btn-secondary ml-auto">Discard</button>
      <button type="button" disabled={isSubmitting || isResourceSaving} onClick={() => onConfirm(drafts)} className="btn btn-primary">{isSubmitting ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} {isResourceSaving ? 'Adding…' : drafts.some((item) => item.operation === 'update') ? 'Apply' : drafts.some((item) => item.operation === 'delete') ? 'Remove' : 'Save'}</button>
    </div>}
  </div>
}
