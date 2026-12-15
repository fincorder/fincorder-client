const moneyFormats = new Map<string, Intl.NumberFormat>()

/** Formats an amount in its own currency; INR keeps lakh grouping. */
export function formatMoney(value: string | number | null | undefined, currency = 'INR', options: { signed?: boolean; compact?: boolean } = {}) {
  const amount = Number(value ?? 0)
  const key = `${currency}:${options.compact ? 'c' : 'f'}`
  let format = moneyFormats.get(key)
  if (!format) {
    try {
      format = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', { style: 'currency', currency, maximumFractionDigits: options.compact ? 1 : 2, notation: options.compact ? 'compact' : 'standard' })
    } catch {
      format = new Intl.NumberFormat('en', { maximumFractionDigits: 2 })
    }
    moneyFormats.set(key, format)
  }
  const text = format.format(Math.abs(amount))
  if (amount < 0) return `−${text}`
  return options.signed && amount > 0 ? `+${text}` : text
}

export function formatDay(value: string, timeZone?: string) {
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value)
  const today = new Date()
  const key = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(d)
  const yesterday = new Date(today.getTime() - 86_400_000)
  if (key(date) === key(today)) return 'Today'
  if (key(date) === key(yesterday)) return 'Yesterday'
  const sameYear = new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(date) === new Intl.DateTimeFormat('en', { year: 'numeric', timeZone }).format(today)
  return new Intl.DateTimeFormat('en', { weekday: sameYear ? 'short' : undefined, day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric', timeZone }).format(date)
}

export function initials(name?: string | null) {
  return (name ?? '').split(' ').filter(Boolean).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || 'FC'
}
