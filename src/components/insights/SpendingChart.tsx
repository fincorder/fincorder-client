import { useState } from 'react'

export interface ChartBar { key: string; label: string; tooltip: string; value: number }

interface Props {
  bars: ChartBar[]
  format: (value: number) => string
  compact: (value: number) => string
}

/** Single-series bar chart: one hue, no legend, hover/focus tooltip per bar, sparse axis labels. */
export function SpendingChart({ bars, format, compact }: Props) {
  const [active, setActive] = useState<number>()
  if (!bars.length) return <p className="py-10 text-center text-sm text-zinc-400">No spending in this period.</p>

  const max = Math.max(...bars.map((bar) => bar.value))
  const scale = max > 0 ? max : 1
  const labelEvery = bars.length > 20 ? Math.ceil(bars.length / 6) : bars.length > 12 ? 2 : 1
  const hovered = active === undefined ? undefined : bars[active]
  const total = bars.reduce((sum, bar) => sum + bar.value, 0)
  const busiest = bars.reduce((best, bar) => (bar.value > best.value ? bar : best), bars[0])

  return (
    <figure>
      <div className="relative">
        {/* Recessive guide: the top value and a baseline. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center gap-2">
          <span className="money text-[11px] text-zinc-400">{compact(max)}</span>
          <span className="h-px flex-1 border-t border-dashed border-zinc-200 dark:border-zinc-800" />
        </div>
        <div className="flex h-44 items-end gap-[2px] border-b border-zinc-200 pt-5 dark:border-zinc-800" onMouseLeave={() => setActive(undefined)}>
          {bars.map((bar, index) => (
            <button
              key={bar.key}
              type="button"
              aria-label={`${bar.tooltip}: ${format(bar.value)}`}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(undefined)}
              className="group flex h-full min-w-0 flex-1 items-end outline-none"
            >
              <span
                className={['block w-full rounded-t-[4px] transition-colors', bar.value === 0 ? 'bg-zinc-100 dark:bg-zinc-800/70' : active === index ? 'bg-[#b8470a] dark:bg-[#ffb183]' : 'bg-accent dark:bg-[#fb8a4c]'].join(' ')}
                style={{ height: bar.value === 0 ? '2px' : `${Math.max((bar.value / scale) * 100, 2)}%` }}
              />
            </button>
          ))}
        </div>
        {hovered && active !== undefined && (
          <div
            role="status"
            className="pointer-events-none absolute top-0 z-10 -translate-x-1/2 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs text-white shadow-lg dark:bg-zinc-100 dark:text-zinc-900"
            style={{ left: `${Math.min(Math.max(((active + 0.5) / bars.length) * 100, 12), 88)}%` }}
          >
            <p className="whitespace-nowrap opacity-70">{hovered.tooltip}</p>
            <p className="money whitespace-nowrap font-semibold">{format(hovered.value)}</p>
          </div>
        )}
      </div>
      <div className="mt-1.5 flex gap-[2px]" aria-hidden="true">
        {bars.map((bar, index) => <span key={bar.key} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[11px] text-zinc-400">{index % labelEvery === 0 ? bar.label : ''}</span>)}
      </div>
      <figcaption className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
        {total > 0 ? <>Highest: <span className="font-medium text-zinc-700 dark:text-zinc-300">{busiest.tooltip}</span> at <span className="money">{format(busiest.value)}</span></> : 'No spending in this period.'}
      </figcaption>
    </figure>
  )
}
