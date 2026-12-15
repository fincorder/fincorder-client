import { useEffect, type ReactNode } from 'react'
import { X } from 'lucide-react'

/** Bottom sheet on mobile, centred modal on larger screens. Escape and backdrop close it. */
export function Dialog({ title, onClose, children, size = 'lg' }: { title: string; onClose: () => void; children: ReactNode; size?: 'sm' | 'lg' }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" role="presentation" onMouseDown={onClose}>
    <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => event.stopPropagation()} className={['max-h-[92svh] w-full animate-message-in overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl dark:bg-zinc-900 sm:rounded-2xl sm:p-6', size === 'sm' ? 'sm:max-w-sm' : 'sm:max-w-xl'].join(' ')}>
      <div className="mb-5 flex items-center justify-between gap-4"><h2 className="text-lg font-semibold tracking-tight">{title}</h2><button type="button" aria-label="Close" onClick={onClose} className="icon-btn"><X size={17} /></button></div>
      {children}
    </div>
  </div>
}
