import type { ReactNode } from 'react'
import { BrandMark } from '../brand/BrandMark'
import { ThemeToggle } from '../ui/ThemeToggle'

interface AuthShellProps { children: ReactNode; title: string; description: string; footer?: ReactNode }

export function AuthShell({ children, title, description, footer }: AuthShellProps) {
  return (
    <main className="flex min-h-svh w-full flex-col bg-white px-5 py-5 text-zinc-900 dark:bg-[#0b0b0d] dark:text-zinc-100 sm:px-8">
      <header className="flex items-center justify-between"><BrandMark /><ThemeToggle /></header>
      <div className="flex flex-1 items-center justify-center py-10">
        <div className="w-full max-w-sm">
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">{description}</p>
          <div className="mt-8">{children}</div>
          {footer && <p className="mt-8 text-center text-sm text-zinc-500 dark:text-zinc-400">{footer}</p>}
        </div>
      </div>
      <p className="text-center text-xs text-zinc-400">Track money by just saying what happened.</p>
    </main>
  )
}
