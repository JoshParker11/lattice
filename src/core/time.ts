// Dates. Study days are local calendar dates in the learner's time zone (default: the device's),
// never UTC file timestamps. Every function takes `now` so the engine can run on a fake clock.

export const MINUTE = 60_000
export const HOUR = 3_600_000
export const DAY = 86_400_000

export function deviceTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/** YYYY-MM-DD for `t` in `timeZone`. */
export function localDate(t: number | string = Date.now(), timeZone = deviceTimeZone()): string {
  const d = new Date(t)
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(d)
    const get = (k: string) => parts.find((p) => p.type === k)?.value ?? ''
    return `${get('year')}-${get('month')}-${get('day')}`
  } catch {
    return d.toISOString().slice(0, 10)
  }
}

/** Shifts a YYYY-MM-DD date by whole days. */
export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number)
  const t = Date.UTC(y, m - 1, d) + days * DAY
  return new Date(t).toISOString().slice(0, 10)
}

export function daysBetween(a: string, b: string): number {
  const [y1, m1, d1] = a.split('-').map(Number)
  const [y2, m2, d2] = b.split('-').map(Number)
  return Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / DAY)
}

/** Monday of the week containing `date`. */
export function weekStart(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const dow = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7
  return addDays(date, -dow)
}

export const iso = (t: number) => new Date(t).toISOString()
