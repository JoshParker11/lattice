import { isDue } from './srs'
import { dateKey, type State } from './store'
import type { Card, Direction, ItemKind } from './types'

export type KindFilter = 'all' | ItemKind
export type DirFilter = 'both' | Direction

export interface QueueOptions {
  kind: KindFilter
  dir: DirFilter
}

function eligible(s: State, c: Card, o: QueueOptions) {
  const item = s.items[c.itemId]
  if (!item || item.suspended) return false
  if (o.kind !== 'all' && item.kind !== o.kind) return false
  if (o.dir !== 'both' && c.direction !== o.dir) return false
  return true
}

/** When each item was first answered (scheduled reviews only), as a date key. */
function startedOn(s: State) {
  const first = new Map<string, string>()
  for (const l of s.log) {
    if (l.mode === 'drill' || first.has(l.itemId)) continue
    first.set(l.itemId, dateKey(l.ts))
  }
  return first
}

/**
 * New words and sentences started today, by kind: items first answered today. Words added by
 * hand from Today ("+5 words") don't count: they're on top of the daily allowance.
 */
export function newToday(s: State, now = Date.now()) {
  const today = dateKey(now)
  const out = { word: 0, sentence: 0 }
  for (const [id, date] of startedOn(s)) {
    const kind = s.items[id]?.kind
    if (kind && date === today) out[kind]++
  }
  return out
}

/** Today's allowance of new items (words or sentences, not cards), by kind. */
export function newAllowance(s: State, now = Date.now()) {
  const taken = newToday(s, now)
  return {
    word: Math.max(0, s.settings.newPerDay - taken.word),
    sentence: Math.max(0, s.settings.newSentencesPerDay - taken.sentence),
  }
}

const FORMS = ['statement', 'negative', 'question', 'open-question']

/**
 * The order new cards arrive in: lesson by lesson (oldest first), and within a lesson in the
 * lesson's own order. Sentences go family by family ("1 · Go · past", then "2 · …"), each
 * family's statement, negative, question and open question together.
 */
function newOrder(s: State) {
  const index = new Map(Object.keys(s.items).map((id, i) => [id, i]))
  const famNum = (g: string) => {
    const n = parseInt(g, 10)
    return Number.isFinite(n) ? n : 9999
  }
  return (a: Card, b: Card) => {
    const ia = s.items[a.itemId]
    const ib = s.items[b.itemId]
    if (ia.added !== ib.added) return ia.added.localeCompare(ib.added)
    if (ia.kind === 'sentence' && ib.kind === 'sentence') {
      const f = famNum(ia.group) - famNum(ib.group)
      if (f) return f
      const g = FORMS.indexOf(ia.form) - FORMS.indexOf(ib.form)
      if (g) return g
    }
    return (index.get(ia.id) ?? 0) - (index.get(ib.id) ?? 0) || a.id.localeCompare(b.id)
  }
}

const isStarted = (s: State, itemId: string) => DIRS.some((d) => (s.cards[`${itemId}:${d}`]?.state ?? 'new') !== 'new')
const DIRS = ['recognize', 'produce'] as const

/** Cards that are due now, plus today's allowance of new cards. */
export function buildQueue(s: State, o: QueueOptions, now = Date.now()) {
  const cards = Object.values(s.cards).filter((c) => eligible(s, c, o))

  const due = cards
    .filter((c) => c.state !== 'new' && isDue(c, now))
    .sort((a, b) => {
      const learnA = a.state !== 'review' ? 0 : 1
      const learnB = b.state !== 'review' ? 0 : 1
      return learnA - learnB || a.due.localeCompare(b.due)
    })

  const allowance = newAllowance(s, now)
  const left = { ...allowance }
  // Meet an item in the recognize direction before being asked to produce it.
  const fresh = cards
    .filter((c) => c.state === 'new')
    .filter((c) => c.direction === 'recognize' || o.dir === 'produce' || s.cards[`${c.itemId}:recognize`]?.state !== 'new')
    .sort(newOrder(s))
    .filter((c) => {
      // The second card of an item you've already started comes free; a new item uses the allowance.
      if (isStarted(s, c.itemId)) return true
      const kind = s.items[c.itemId].kind
      if (left[kind] <= 0) return false
      left[kind] -= 1
      return true
    })

  // Sprinkle new cards between reviews (one after every three).
  const queue: string[] = []
  let n = 0
  for (const c of due) {
    queue.push(c.id)
    if (++n % 3 === 0 && fresh.length) queue.push(fresh.shift()!.id)
  }
  queue.push(...fresh.map((c) => c.id))
  return { queue, dueCount: due.length, newCount: queue.length - due.length }
}

/**
 * Extra practice when you have time: cards you've already learned, the ones due soonest first.
 * Answered as drills, so their schedules don't move.
 */
export function aheadQueue(s: State, o: QueueOptions, limit = 20, now = Date.now()) {
  return Object.values(s.cards)
    .filter((c) => eligible(s, c, o) && c.state !== 'new' && !isDue(c, now))
    .sort((a, b) => a.due.localeCompare(b.due))
    .slice(0, limit)
    .map((c) => c.id)
}

/** The next `n` items of a kind that haven't been started, in lesson order. */
export function nextNewItems(s: State, kind: ItemKind, n: number): string[] {
  const out: string[] = []
  const cards = Object.values(s.cards)
    .filter((c) => c.direction === 'recognize' && c.state === 'new')
    .filter((c) => {
      const i = s.items[c.itemId]
      return i && !i.suspended && i.kind === kind && !isStarted(s, i.id)
    })
    .sort(newOrder(s))
  for (const c of cards) {
    if (out.length >= n) break
    out.push(c.itemId)
  }
  return out
}

const shuffle = <T,>(xs: T[]) => {
  const a = [...xs]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * A quick drill: cards of items you're still learning (started, not yet Known), the least
 * settled first, shuffled a little. Answered as drills, so nothing about the schedule changes.
 */
export function drillQueue(s: State, o: QueueOptions, limit = 20) {
  const pool = Object.values(s.cards).filter((c) => {
    const item = s.items[c.itemId]
    return eligible(s, c, o) && c.state !== 'new' && item.status !== 'mature'
  })
  // Weakest half first (short intervals, lapses), each half shuffled so drills don't repeat.
  const weak = (c: Card) => (c.state === 'review' ? c.interval : 0) - c.lapses * 2
  const sorted = [...pool].sort((a, b) => weak(a) - weak(b))
  const cut = Math.ceil(sorted.length / 2)
  return [...shuffle(sorted.slice(0, cut)), ...shuffle(sorted.slice(cut))].slice(0, limit).map((c) => c.id)
}

/**
 * Studying one quest step: the step's due cards, then new ones from its pool (up to `fresh`
 * new items, ignoring the daily allowance; you chose to). When there's nothing due or new, a
 * drill of the pool instead (`drill` is true then: answers don't move schedules).
 */
export function poolQueue(s: State, itemIds: string[], fresh = 10, now = Date.now()): { queue: string[]; drill: boolean } {
  const ids = new Set(itemIds)
  const cards = Object.values(s.cards).filter((c) => ids.has(c.itemId) && !s.items[c.itemId]?.suspended)
  const due = cards.filter((c) => c.state !== 'new' && isDue(c, now)).sort((a, b) => a.due.localeCompare(b.due))
  let left = fresh
  const news = cards
    .filter((c) => c.state === 'new' && (c.direction === 'recognize' || isStarted(s, c.itemId)))
    .sort(newOrder(s))
    .filter((c) => isStarted(s, c.itemId) || left-- > 0)
  const queue = [...due, ...news].map((c) => c.id)
  if (queue.length) return { queue, drill: false }
  const started = cards.filter((c) => c.state !== 'new')
  return { queue: shuffle(started).slice(0, 20).map((c) => c.id), drill: true }
}

/** A drill of exactly these items' started cards, shuffled (nothing new; schedules don't change). */
export function itemsDrill(s: State, itemIds: string[], limit = 40): string[] {
  const ids = new Set(itemIds)
  return shuffle(Object.values(s.cards).filter((c) => ids.has(c.itemId) && c.state !== 'new' && !s.items[c.itemId]?.suspended))
    .slice(0, limit)
    .map((c) => c.id)
}
