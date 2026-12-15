import { useEffect, useState, type ReactNode } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { BarChart3, Inbox, MessageSquare, ReceiptText, Target } from 'lucide-react'
import { BrandMark } from '../brand/BrandMark'
import { useAuth } from '../../context/AuthContext'
import { initials } from '../../lib/format'
import { getInbox } from '../../services/api/agent'

const navItems = [
  { to: '/app', label: 'Chat', icon: MessageSquare, end: true },
  { to: '/app/transactions', label: 'Transactions', icon: ReceiptText, end: false },
  { to: '/app/plan', label: 'Plan', icon: Target, end: false },
  { to: '/app/review', label: 'Review', icon: Inbox, end: false },
  { to: '/app/insights', label: 'Insights', icon: BarChart3, end: false },
]

function Avatar({ size = 'size-7' }: { size?: string }) {
  const { user } = useAuth()
  return (
    <span className={`${size} grid shrink-0 place-items-center overflow-hidden rounded-full bg-zinc-200 text-[11px] font-semibold text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200`}>
      {user?.avatar_url ? <img src={user.avatar_url} alt="" className="size-full object-cover" /> : initials(user?.name)}
    </span>
  )
}

interface AppShellProps { children: ReactNode }

/** Desktop: slim left sidebar. Mobile: top bar + bottom tabs. Pages own their own scrolling. */
/** Pending agent actions, for the Plan badge. Refreshes when the inbox changes anywhere. */
function usePendingActions() {
  const [pending, setPending] = useState(0)
  useEffect(() => {
    let active = true
    const refresh = () => { void getInbox(false).then((inbox) => { if (active) setPending(inbox.pending) }).catch(() => undefined) }
    refresh()
    window.addEventListener('fincorder:inbox', refresh)
    return () => { active = false; window.removeEventListener('fincorder:inbox', refresh) }
  }, [])
  return pending
}

function Badge({ count }: { count: number }) {
  if (!count) return null
  return <span className="ml-auto grid min-w-5 place-items-center rounded-full bg-accent px-1.5 text-[11px] font-semibold leading-5 text-white">{count > 9 ? '9+' : count}</span>
}

export function AppShell({ children }: AppShellProps) {
  const { user } = useAuth()
  const pending = usePendingActions()
  return (
    <div className="flex h-svh w-full bg-white text-zinc-900 dark:bg-[#0b0b0d] dark:text-zinc-100">
      <aside className="hidden w-56 shrink-0 flex-col border-r border-zinc-200/80 px-3 py-4 md:flex dark:border-zinc-800">
        <Link to="/app" className="px-2 pb-6"><BrandMark /></Link>
        <nav className="flex flex-col gap-0.5">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => ['flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium transition-colors', isActive ? 'bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-white' : 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900 dark:hover:text-zinc-100'].join(' ')}>
              <Icon size={17} strokeWidth={1.8} /> {label}
              {to === '/app/plan' && <Badge count={pending} />}
            </NavLink>
          ))}
        </nav>
        <NavLink to="/app/profile" className={({ isActive }) => ['mt-auto flex items-center gap-2.5 rounded-lg px-2 py-2 transition-colors', isActive ? 'bg-zinc-100 dark:bg-zinc-800' : 'hover:bg-zinc-50 dark:hover:bg-zinc-900'].join(' ')}>
          <Avatar />
          <span className="min-w-0">
            <span className="block truncate text-sm font-medium">{user?.name}</span>
            <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">Settings</span>
          </span>
        </NavLink>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200/80 px-4 md:hidden dark:border-zinc-800">
          <Link to="/app"><BrandMark /></Link>
          <Link to="/app/profile" aria-label="Settings"><Avatar size="size-8" /></Link>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto scroll-thin">{children}</main>
        <nav className="grid shrink-0 grid-cols-5 border-t border-zinc-200/80 bg-white pb-[env(safe-area-inset-bottom)] md:hidden dark:border-zinc-800 dark:bg-[#0b0b0d]">
          {navItems.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} className={({ isActive }) => ['relative flex flex-col items-center gap-1 py-2 text-[11px] font-medium transition-colors', isActive ? 'text-zinc-900 dark:text-white' : 'text-zinc-400 dark:text-zinc-500'].join(' ')}>
              <Icon size={20} strokeWidth={1.8} /> {label}
              {to === '/app/plan' && pending > 0 && <span className="absolute right-[calc(50%-18px)] top-1.5 size-2 rounded-full bg-accent" />}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}

/** Standard page heading: title, optional one-line description, actions on the right. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-6">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}
