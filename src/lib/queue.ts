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

/** New cards of each kind taken today (scheduled reviews of cards that were new). */
export function newToday(s: State, now = Date.now()) {
  const today = dateKey(now)
  const seen = { word: new Set<string>(), sentence: new Set<string>() }
  for (const l of s.log) {
    if (l.stateBefore !== 'new' || l.mode === 'drill' || dateKey(l.ts) !== today) continue
    const kind = s.items[l.itemId]?.kind
    if (kind) seen[kind].add(l.cardId)
  }
  return { word: seen.word.size, sentence: seen.sentence.size }
}

/** Today's allowance of new cards, by kind: the settings, plus any "learn more" taken today. */
export function newAllowance(s: State, now = Date.now()) {
  const taken = newToday(s, now)
  const extra = s.days[dateKey(now)]?.extraNew ?? 0
  return {
    word: Math.max(0, s.settings.newPerDay + extra - taken.word),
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
