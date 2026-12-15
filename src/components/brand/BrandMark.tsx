export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <span className="grid size-7 place-items-center rounded-lg bg-zinc-900 text-[13px] font-semibold text-white dark:bg-white dark:text-zinc-900">f</span>
      {!compact && <span className="text-[15px] font-semibold tracking-tight text-zinc-900 dark:text-white">fincorder<span className="text-accent">.</span></span>}
    </div>
  )
}
