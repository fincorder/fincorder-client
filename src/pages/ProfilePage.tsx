import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Check, LogOut, Moon, Pencil, Plus, Star, Sun, Trash2 } from 'lucide-react'
import { AppShell, PageHeader } from '../components/layout/AppShell'
import { CapturePreferences } from '../components/capture/CapturePreferences'
import { ApiError } from '../services/api/client'
import { createAccount, createCategory, createPerson, deleteAccount, deleteCategory, deletePerson, getAccounts, getCategories, getPeople, updateAccount, updateCategory, updatePerson } from '../services/api/resources'
import { useAuth } from '../context/AuthContext'
import { useTheme } from '../hooks/useTheme'
import { initials } from '../lib/format'
import type { Account, Category, CategoryType, Person } from '../types/resources'

type Section = 'profile' | 'accounts' | 'people' | 'categories'
type Kind = 'account' | 'person' | 'category'

const SECTIONS: { id: Section; label: string }[] = [
  { id: 'profile', label: 'Profile' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'people', label: 'People' },
  { id: 'categories', label: 'Categories' },
]

function Card({ title, description, children }: { title?: string; description?: string; children: React.ReactNode }) {
  return <section className="surface px-5 py-4">
    {title && <div className="pb-2"><h2 className="text-[15px] font-semibold">{title}</h2>{description && <p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">{description}</p>}</div>}
    {children}
  </section>
}

export function ProfilePage() {
  const { user, saveProfile, saveAvatar, removeAvatar, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const [section, setSection] = useState<Section>('profile')
  const [isAvatarSaving, setIsAvatarSaving] = useState(false)
  const [name, setName] = useState(user?.name ?? '')
  const [isSaving, setIsSaving] = useState(false)
  const [accounts, setAccounts] = useState<Account[]>([])
  const [people, setPeople] = useState<Person[]>([])
  const [categories, setCategories] = useState<Category[]>([])
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [newName, setNewName] = useState('')
  const [accountCurrency, setAccountCurrency] = useState('')
  const [categoryType, setCategoryType] = useState<CategoryType>('expense')
  const [editingId, setEditingId] = useState('')
  const [editingName, setEditingName] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    Promise.all([getAccounts(), getPeople(), getCategories()])
      .then(([nextAccounts, nextPeople, nextCategories]) => { setAccounts(nextAccounts); setPeople(nextPeople); setCategories(nextCategories) })
      .catch(showError)
  }, [])

  const defaultCurrency = accounts.find((account) => account.is_default)?.currency ?? accounts[0]?.currency ?? 'INR'

  function showError(requestError: unknown) {
    setError(requestError instanceof ApiError ? requestError.message : 'Something went wrong. Please try again.')
    setNotice('')
  }

  function clearFeedback() { setError(''); setNotice('') }

  function changeSection(next: Section) { setSection(next); clearFeedback(); setNewName(''); setEditingId('') }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setError('Choose a JPEG, PNG or WebP image.'); return }
    if (file.size > 5 * 1024 * 1024) { setError('Photos must be 5 MB or smaller.'); return }
    clearFeedback()
    setIsAvatarSaving(true)
    try { await saveAvatar(file); setNotice('Photo updated.') } catch (requestError) { showError(requestError) } finally { setIsAvatarSaving(false) }
  }

  async function handleRemoveAvatar() {
    clearFeedback()
    setIsAvatarSaving(true)
    try { await removeAvatar(); setNotice('Photo removed.') } catch (requestError) { showError(requestError) } finally { setIsAvatarSaving(false) }
  }

  async function handleProfileSave(event: FormEvent) {
    event.preventDefault(); clearFeedback(); setIsSaving(true)
    try { await saveProfile(name.trim()); setNotice('Name updated.') } catch (requestError) { showError(requestError) } finally { setIsSaving(false) }
  }

  async function handleAdd(event: FormEvent) {
    event.preventDefault()
    const value = newName.trim()
    if (!value) return
    clearFeedback()
    try {
      if (section === 'accounts') { const account = await createAccount(value, (accountCurrency || defaultCurrency).toUpperCase()); setAccounts((current) => [...current, account]) }
      if (section === 'people') { const person = await createPerson(value); setPeople((current) => [...current, person]) }
      if (section === 'categories') { const category = await createCategory(value, categoryType); setCategories((current) => [...current, category]) }
      setNewName('')
    } catch (requestError) { showError(requestError) }
  }

  async function removeResource(kind: Kind, id: string, label: string) {
    if (!window.confirm(`Remove “${label}”?`)) return
    clearFeedback()
    try {
      if (kind === 'account') { await deleteAccount(id); setAccounts((current) => current.filter((item) => item.id !== id)) }
      if (kind === 'person') { await deletePerson(id); setPeople((current) => current.filter((item) => item.id !== id)) }
      if (kind === 'category') { await deleteCategory(id); setCategories((current) => current.filter((item) => item.id !== id)) }
    } catch (requestError) { showError(requestError) }
  }

  async function saveResource(kind: Kind, id: string) {
    if (!editingName.trim()) return
    clearFeedback()
    try {
      if (kind === 'account') { const updated = await updateAccount(id, { name: editingName.trim() }); setAccounts((current) => current.map((item) => item.id === id ? updated : item)) }
      if (kind === 'person') { const updated = await updatePerson(id, editingName.trim()); setPeople((current) => current.map((item) => item.id === id ? updated : item)) }
      if (kind === 'category') { const updated = await updateCategory(id, editingName.trim()); setCategories((current) => current.map((item) => item.id === id ? updated : item)) }
      setEditingId(''); setEditingName('')
    } catch (requestError) { showError(requestError) }
  }

  async function makeDefaultAccount(id: string) {
    clearFeedback()
    try {
      const updated = await updateAccount(id, { is_default: true })
      setAccounts((current) => current.map((item) => item.id === updated.id ? updated : { ...item, is_default: false }))
    } catch (requestError) { showError(requestError) }
  }

  function renderRows<T extends { id: string; name: string }>(items: T[], kind: Kind, empty: string, detail: (item: T) => string, extra?: (item: T) => React.ReactNode) {
    if (items.length === 0) return <p className="py-8 text-center text-sm text-zinc-400">{empty}</p>
    return <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{items.map((item) => {
      const key = `${kind}:${item.id}`
      const isEditing = editingId === key
      return <li key={item.id} className="group flex items-center gap-2 py-2.5">
        <div className="min-w-0 flex-1">
          {isEditing
            ? <input autoFocus className="field h-8" value={editingName} onChange={(event) => setEditingName(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') void saveResource(kind, item.id); if (event.key === 'Escape') setEditingId('') }} />
            : <><p className="truncate text-sm font-medium">{item.name}</p><p className="text-xs text-zinc-500 dark:text-zinc-400">{detail(item)}</p></>}
        </div>
        {extra?.(item)}
        {isEditing
          ? <button type="button" aria-label="Save" onClick={() => void saveResource(kind, item.id)} className="icon-btn"><Check size={15} /></button>
          : <button type="button" aria-label={`Rename ${item.name}`} onClick={() => { setEditingId(key); setEditingName(item.name); clearFeedback() }} className="icon-btn sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"><Pencil size={14} /></button>}
        <button type="button" aria-label={`Remove ${item.name}`} onClick={() => void removeResource(kind, item.id, item.name)} className="icon-btn hover:text-red-600 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"><Trash2 size={14} /></button>
      </li>
    })}</ul>
  }

  const addForm = section !== 'profile' && <form onSubmit={(event) => void handleAdd(event)} className="flex flex-wrap gap-2 pb-2">
    <input className="field h-9 min-w-40 flex-1" placeholder={section === 'accounts' ? 'New account, e.g. Emirates NBD' : section === 'people' ? 'Add a person' : 'New category'} value={newName} onChange={(event) => setNewName(event.target.value)} aria-label="Name" />
    {section === 'accounts' && <input className="field h-9 w-20 uppercase" maxLength={3} placeholder={defaultCurrency} value={accountCurrency} onChange={(event) => setAccountCurrency(event.target.value.toUpperCase())} aria-label="Currency" />}
    {section === 'categories' && <select className="field field-sm" value={categoryType} onChange={(event) => setCategoryType(event.target.value as CategoryType)} aria-label="Category type"><option value="expense">Expense</option><option value="income">Income</option></select>}
    <button className="btn btn-primary" type="submit" disabled={!newName.trim()}><Plus size={15} /> Add</button>
  </form>

  return <AppShell>
    <div className="mx-auto w-full max-w-2xl px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader title="Settings" />
      <div className="segmented mb-6 max-w-full overflow-x-auto" role="tablist">
        {SECTIONS.map((item) => <button key={item.id} type="button" role="tab" aria-selected={section === item.id} onClick={() => changeSection(item.id)} className={['segment', section === item.id ? 'segment-active' : ''].join(' ')}>{item.label}</button>)}
      </div>

      {error && <p className="alert-error mb-4">{error}</p>}
      {notice && <p className="alert-success mb-4">{notice}</p>}

      {section === 'profile' && <div className="space-y-4">
        <Card>
          <form onSubmit={(event) => void handleProfileSave(event)} className="py-2">
            <div className="flex items-center gap-4">
              <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-zinc-200 text-lg font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200">{user?.avatar_url ? <img src={user.avatar_url} alt="" className="size-full object-cover" /> : initials(user?.name)}</div>
              <div className="flex flex-wrap gap-2">
                <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => void handleAvatarChange(event)} />
                <button type="button" disabled={isAvatarSaving} onClick={() => fileInputRef.current?.click()} className="btn btn-secondary h-8">{isAvatarSaving ? 'Uploading…' : 'Change photo'}</button>
                {user?.avatar_url && <button type="button" disabled={isAvatarSaving} onClick={() => void handleRemoveAvatar()} className="btn btn-ghost h-8">Remove</button>}
              </div>
            </div>
            <label className="mt-5 block"><span className="label">Name</span><input className="field" value={name} onChange={(event) => setName(event.target.value)} required maxLength={100} /></label>
            {user?.email && <label className="mt-4 block"><span className="label">Email</span><input className="field cursor-not-allowed opacity-60" value={user?.email ?? ''} readOnly /></label>}
            {name.trim() !== user?.name && <button type="submit" disabled={isSaving || !name.trim()} className="btn btn-primary mt-4">{isSaving ? 'Saving…' : 'Save'}</button>}
          </form>
        </Card>

        <Card title="Preferences">
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800">
            <div className="flex items-center justify-between gap-4 py-4">
              <div><p className="text-sm font-medium">Appearance</p><p className="mt-0.5 text-[13px] text-zinc-500 dark:text-zinc-400">Light or dark.</p></div>
              <div className="segmented"><button type="button" onClick={() => { if (theme === 'dark') toggleTheme() }} className={['segment flex items-center gap-1.5', theme === 'light' ? 'segment-active' : ''].join(' ')}><Sun size={14} /> Light</button><button type="button" onClick={() => { if (theme === 'light') toggleTheme() }} className={['segment flex items-center gap-1.5', theme === 'dark' ? 'segment-active' : ''].join(' ')}><Moon size={14} /> Dark</button></div>
            </div>
            <CapturePreferences />
          </div>
        </Card>

        <button type="button" onClick={() => void signOut()} className="btn btn-ghost text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-500/10"><LogOut size={15} /> Sign out</button>
      </div>}

      {section === 'accounts' && <Card title="Accounts" description="Where your money lives. The default account is used when you don't name one.">
        {addForm}
        {renderRows(accounts, 'account', 'No accounts yet.', (item) => `${item.currency}${item.is_default ? ' · Default' : ''}`, (item) => item.is_default
          ? <span className="icon-btn text-amber-500 hover:bg-transparent hover:text-amber-500" title="Default account"><Star size={14} fill="currentColor" /></span>
          : <button type="button" aria-label={`Make ${item.name} the default`} title="Make default" onClick={() => void makeDefaultAccount(item.id)} className="icon-btn sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100"><Star size={14} /></button>)}
      </Card>}

      {section === 'people' && <Card title="People" description="Friends and family you lend to, borrow from or split with. Add them here so Fincorder recognises their names in chat.">
        {addForm}
        {renderRows(people, 'person', 'No people yet.', () => 'Person')}
      </Card>}

      {section === 'categories' && <Card title="Categories" description="Labels Fincorder uses to sort your spending and income.">
        {addForm}
        {renderRows(categories, 'category', 'No categories yet.', (item) => item.type === 'expense' ? 'Expense' : 'Income')}
      </Card>}
    </div>
  </AppShell>
}
