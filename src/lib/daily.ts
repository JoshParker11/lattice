// The day: what's required today (due words, due sentences, the shadow set), the compact study
// log by date, the streak, and the Known-word count over time. Everything here is worked out
// from the store; the only things stored are in `days` (shadowing, the shadow set, done).

import { buildQueue, newAllowance, nextNewItems } from './queue'
import { dateKey, getState, introduce, updateDay, type State } from './store'
import type { DayRecord, Item } from './types'

const DAY = 86_400_000

// ── Today ───────────────────────────────────────────────────────────────────

/** Smallest interval across an item's cards (0 while any is new or still learning). */
function minInterval(s: State, id: string) {
  const cs = [s.cards[`${id}:recognize`], s.cards[`${id}:produce`]].filter(Boolean)
  return cs.length ? Math.min(...cs.map((c) => (c.state === 'review' ? c.interval : 0))) : 0
}

const started = (s: State, id: string) => ['recognize', 'produce'].some((d) => (s.cards[`${id}:${d}`]?.state ?? 'new') !== 'new')

/**
 * Picks the day's shadow set: the sentences you've started that are least settled, then (on the
 * first days, before you've started enough) the next sentences in lesson order.
 */
export function pickShadowSet(s: State, n = s.settings.shadowSentences): string[] {
  const sentences = Object.values(s.items).filter((i) => i.kind === 'sentence' && !i.suspended)
  const order = new Map(sentences.map((i, k) => [i.id, k]))
  const fam = (i: Item) => {
    const x = parseInt(i.group, 10)
    return Number.isFinite(x) ? x : 9999
  }
  const byLesson = (a: Item, b: Item) => a.added.localeCompare(b.added) || fam(a) - fam(b) || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0)
  const begun = sentences.filter((i) => started(s, i.id)).sort((a, b) => minInterval(s, a.id) - minInterval(s, b.id) || byLesson(a, b))
  const next = sentences.filter((i) => !started(s, i.id)).sort(byLesson)
  return [...begun, ...next].slice(0, n).map((i) => i.id)
}

/** Today's shadow set, fixed for the day once chosen (and shared across devices through the sheet). */
export function shadowSetFor(s: State, now = Date.now()): string[] {
  const saved = s.days[dateKey(now)]?.shadowSet
  if (saved) return saved.split(' ').filter((id) => s.items[id])
  return pickShadowSet(s)
}

/** Stores today's shadow set if it isn't stored yet. */
export function ensureShadowSet(now = Date.now()) {
  const s = getState()
  const date = dateKey(now)
  if (s.days[date]?.shadowSet) return
  const set = pickShadowSet(s)
  if (set.length) updateDay(date, () => ({ shadowSet: set.join(' ') }))
}

export interface TodayWork {
  words: { due: number; fresh: number }
  sentences: { due: number; fresh: number }
  shadow: { ids: string[]; target: number; done: number; repsEach: number }
  /** Everything required is done. */
  complete: boolean
  /** Room for more new words today (the settings' allowance isn't used up). */
  wordsLeft: number
}

export function todayWork(s: State, now = Date.now()): TodayWork {
  const w = buildQueue(s, { kind: 'word', dir: 'both' }, now)
  const se = buildQueue(s, { kind: 'sentence', dir: 'both' }, now)
  const ids = shadowSetFor(s, now)
  const repsEach = s.settings.shadowReps
  const target = ids.length * repsEach
  const done = s.days[dateKey(now)]?.shadow ?? 0
  const words = { due: w.dueCount, fresh: w.newCount }
  const sentences = { due: se.dueCount, fresh: se.newCount }
  const complete = words.due + words.fresh + sentences.due + sentences.fresh === 0 && done >= target
  return { words, sentences, shadow: { ids, target, done, repsEach }, complete, wordsLeft: newAllowance(s, now).word }
}

/**
 * "+5 words": starts the next `n` new words now, on top of the daily allowance. Their cards go
 * straight into today's reviews. As many times a day as you like; the day's record counts them.
 */
export function addNewWords(n = 5, now = Date.now()): string[] {
  const ids = nextNewItems(getState(), 'word', n)
  if (!ids.length) return ids
  introduce(ids, 'added from Today', now)
  updateDay(dateKey(now), (d) => ({ extraNew: d.extraNew + ids.length }))
  return ids
}

// ── The study log, one row a day ────────────────────────────────────────────

export interface DaySummary {
  date: string
  /** Scheduled reviews (all kinds), and how they split. */
  reviews: number
  words: number
  sentences: number
  /** New cards met. */
  fresh: number
  /** Reviews answered Again. */
  again: number
  /** Extra practice (drills: no schedule change). */
  drills: number
  /** Minutes answering cards (each answer capped at a minute). */
  minutes: number
  shadow: number
  /** Known words (mature) at the end of the day. */
  known: number
  /** All required work done. */
  done: boolean
  studied: boolean
}

const STATUS_RE = /(\w+) → (\w+)/

/** Known words at the end of each date, replayed from the history's status changes. */
function knownByDate(s: State): Map<string, number> {
  const known = new Set<string>()
  const out = new Map<string, number>()
  for (const h of s.history) {
    if (h.event !== 'status' || s.items[h.itemId]?.kind !== 'word') continue
    const m = STATUS_RE.exec(h.detail)
    if (!m) continue
    if (m[2] === 'mature') known.add(h.itemId)
    else if (m[1] === 'mature') known.delete(h.itemId)
    out.set(dateKey(h.ts), known.size)
  }
  return out
}

/** Every day you studied (or that has a record), oldest first. */
export function daySummaries(s: State, now = Date.now()): DaySummary[] {
  const rows = new Map<string, DaySummary>()
  const row = (date: string) => {
    let r = rows.get(date)
    if (!r) rows.set(date, (r = { date, reviews: 0, words: 0, sentences: 0, fresh: 0, again: 0, drills: 0, minutes: 0, shadow: 0, known: 0, done: false, studied: false }))
    return r
  }
  for (const l of s.log) {
    const r = row(dateKey(l.ts))
    r.minutes += Math.min(l.ms, 60_000) / 60_000
    if (l.mode === 'drill') {
      r.drills++
      continue
    }
    r.reviews++
    if (s.items[l.itemId]?.kind === 'sentence') r.sentences++
    else r.words++
    if (l.stateBefore === 'new') r.fresh++
    if (l.grade === 1) r.again++
  }
  for (const d of Object.values(s.days)) {
    const r = row(d.date)
    r.shadow = d.shadow
    r.done = d.done
  }
  const today = dateKey(now)
  if (!rows.has(today)) row(today)
  const known = knownByDate(s)
  let last = 0
  const out = [...rows.values()].sort((a, b) => a.date.localeCompare(b.date))
  // Known carries forward to days with no status change.
  const knownDates = [...known.keys()].sort()
  let k = 0
  for (const r of out) {
    while (k < knownDates.length && knownDates[k] <= r.date) last = known.get(knownDates[k++])!
    r.known = last
    r.minutes = Math.round(r.minutes)
    r.studied = r.reviews > 0 || r.drills > 0 || r.shadow > 0
  }
  return out
}

// ── Streak and calendar ─────────────────────────────────────────────────────

const shift = (date: string, days: number) => {
  const [y, m, d] = date.split('-').map(Number)
  return dateKey(new Date(y, m - 1, d + days).getTime())
}

export interface Streak {
  /** Days in a row with any study, ending today (or yesterday, if today hasn't started). */
  current: number
  longest: number
  /** Days with any study, ever. */
  total: number
  /** Days with all required work done. */
  complete: number
}

export function streakOf(days: DaySummary[], now = Date.now()): Streak {
  const studied = new Set(days.filter((d) => d.studied).map((d) => d.date))
  let day = dateKey(now)
  if (!studied.has(day)) day = shift(day, -1)
  let current = 0
  while (studied.has(day)) {
    current++
    day = shift(day, -1)
  }
  let longest = 0
  let run = 0
  let prev = ''
  for (const d of [...studied].sort()) {
    run = prev && shift(prev, 1) === d ? run + 1 : 1
    longest = Math.max(longest, run)
    prev = d
  }
  return { current, longest, total: studied.size, complete: days.filter((d) => d.done).length }
}

/** The last `weeks` weeks as calendar cells (Monday first), for the heatmap. */
export function calendar(days: DaySummary[], weeks = 12, now = Date.now()) {
  const by = new Map(days.map((d) => [d.date, d]))
  const today = dateKey(now)
  const dow = (new Date(now).getDay() + 6) % 7
  const start = shift(today, -(weeks - 1) * 7 - dow)
  const cells: { date: string; level: 0 | 1 | 2 | 3; future: boolean; summary?: DaySummary }[] = []
  for (let i = 0; i < weeks * 7; i++) {
    const date = shift(start, i)
    const d = by.get(date)
    const level = !d || !d.studied ? 0 : d.done ? 3 : d.reviews + d.shadow >= 30 ? 2 : 1
    cells.push({ date, level, future: date > today, summary: d })
  }
  return cells
}

// ── Known words ─────────────────────────────────────────────────────────────

export function knownWords(s: State) {
  return Object.values(s.items).filter((i) => i.kind === 'word' && !i.suspended && i.status === 'mature').length
}

/** Known words now, and how many more than a week ago. */
export function knownTrend(s: State, now = Date.now()) {
  const days = daySummaries(s, now)
  const weekAgo = shift(dateKey(now), -7)
  const before = [...days].reverse().find((d) => d.date <= weekAgo)?.known ?? 0
  const known = knownWords(s)
  return { known, week: known - before }
}

/** Milestones for the Known count. Front-loaded so the first come quickly. */
export const MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2000, 4000, 7000, 10000] as const
export const nextMilestone = (known: number) => MILESTONES.find((m) => m > known) ?? known + 1000

/** Marks today done once the required work is finished (kept even if more falls due later). */
export function noteComplete(work: TodayWork, s: State = getState(), now = Date.now()) {
  const date = dateKey(now)
  if (work.complete && !s.days[date]?.done) updateDay(date, () => ({ done: true }))
}

export type { DayRecord }
export { DAY }
