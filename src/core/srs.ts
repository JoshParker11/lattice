// Flashcard scheduler: SM-2 / Anki-style with learning steps, four grades and an ease factor per
// card. Changes from Lattice: Easy on a card's first showing graduates to 1 day, not 4; and a new
// card needs two correct recalls on its first day (steps 1 and 10 minutes, Anki's current default),
// not three: extra same-day recalls add little once spaced reviews follow (see docs/METHODOLOGY.md).
// Construction (grammar) scheduling is separate (mastery.ts).

import { seededRandom, shuffled } from './ids'
import type { Card, Direction, Grade, Item, ItemStatus } from './types'

const MINUTE = 60_000
const DAY = 86_400_000

export const LEARNING_STEPS_MIN = [1, 10]
export const RELEARNING_STEPS_MIN = [10]
const GRADUATING_INTERVAL = 1
const EASY_INTERVAL = 4
/** Easy on a card's very first showing: you've only just met the word, so see it again tomorrow. */
const FIRST_SIGHT_EASY_INTERVAL = 1
const START_EASE = 2.5
const MIN_EASE = 1.3
/** Interval (days) at which a card counts as mature (the legacy "known" line). */
export const MATURE_DAYS = 21

export function newCard(itemId: string, direction: Direction): Card {
  return {
    id: `${itemId}:${direction}`,
    itemId,
    direction,
    state: 'new',
    due: new Date(0).toISOString(),
    interval: 0,
    ease: START_EASE,
    reps: 0,
    lapses: 0,
    step: 0,
    lastReview: '',
  }
}

const addMin = (now: number, m: number) => new Date(now + m * MINUTE).toISOString()
const addDays = (now: number, d: number) => new Date(now + d * DAY).toISOString()

function fuzz(days: number, rand: () => number): number {
  if (days < 3) return days
  const spread = Math.max(1, Math.round(days * 0.05))
  return days + Math.round((rand() * 2 - 1) * spread)
}

export function schedule(card: Card, grade: Grade, now = Date.now(), rand: () => number = Math.random): Card {
  const c: Card = { ...card, reps: card.reps + 1, lastReview: new Date(now).toISOString() }

  if (c.state === 'new' || c.state === 'learning' || c.state === 'relearning') {
    const steps = c.state === 'relearning' ? RELEARNING_STEPS_MIN : LEARNING_STEPS_MIN
    if (c.state === 'new') c.state = 'learning'
    // A card part-way through an older, longer set of steps carries on from the last step there is now.
    c.step = Math.min(c.step, steps.length - 1)
    if (grade === 1) {
      c.step = 0
      c.due = addMin(now, steps[0])
    } else if (grade === 2) {
      c.due = addMin(now, steps[c.step] * 1.5)
    } else if (grade === 3) {
      if (c.step + 1 < steps.length) {
        c.step += 1
        c.due = addMin(now, steps[c.step])
      } else {
        const ivl = c.state === 'relearning' ? Math.max(1, c.interval) : GRADUATING_INTERVAL
        Object.assign(c, { state: 'review', step: 0, interval: ivl, due: addDays(now, ivl) })
      }
    } else {
      const ivl = c.state === 'relearning' ? Math.max(1, c.interval) + 1 : card.reps === 0 ? FIRST_SIGHT_EASY_INTERVAL : EASY_INTERVAL
      Object.assign(c, { state: 'review', step: 0, interval: ivl, due: addDays(now, ivl) })
    }
    return c
  }

  const overdueDays = Math.max(0, (now - Date.parse(c.due)) / DAY)
  if (grade === 1) {
    c.lapses += 1
    c.ease = Math.max(MIN_EASE, c.ease - 0.2)
    c.interval = Math.max(1, Math.round(c.interval * 0.3))
    c.state = 'relearning'
    c.step = 0
    c.due = addMin(now, RELEARNING_STEPS_MIN[0])
    return c
  }
  let ivl: number
  if (grade === 2) {
    c.ease = Math.max(MIN_EASE, c.ease - 0.15)
    ivl = c.interval * 1.2
  } else if (grade === 3) {
    ivl = (c.interval + overdueDays / 2) * c.ease
  } else {
    c.ease += 0.15
    ivl = (c.interval + overdueDays) * c.ease * 1.3
  }
  c.interval = Math.max(c.interval + 1, fuzz(Math.round(ivl), rand))
  c.due = addDays(now, c.interval)
  return c
}

export function formatInterval(card: Card, now = Date.now()): string {
  const ms = Date.parse(card.due) - now
  if (ms < MINUTE) return '<1m'
  if (ms < 60 * MINUTE) return `${Math.round(ms / MINUTE)}m`
  if (ms < DAY) return `${Math.round(ms / (60 * MINUTE))}h`
  const d = ms / DAY
  if (d < 30) return `${Math.round(d)}d`
  if (d < 365) return `${Math.round(d / 30)}mo`
  return `${(d / 365).toFixed(1)}y`
}

export const isDue = (card: Card, now = Date.now()) => card.state !== 'new' && Date.parse(card.due) <= now

// ── Session order: shuffled, with an item's two sides kept apart ─────────────────────────────

/** The two sides of one word are kept at least this many cards apart in a session, where the queue allows. */
export const SIBLING_GAP = 8

const itemOfCard = (cardId: string) => cardId.slice(0, cardId.lastIndexOf(':'))

/**
 * Due cards in the order to show them: shuffled (seeded, so a reload keeps the order) so old and new
 * words, and both directions, are mixed rather than grouped by when they fell due; the two sides of
 * one word never sit next to each other, so answering one doesn't hand you the other.
 */
export function orderQueue(cardIds: string[], seed: string): string[] {
  const rand = seededRandom(seed)
  return spaceSiblings(shuffled(cardIds, rand), SIBLING_GAP, rand)
}

/**
 * Reorders so an item's two sides are at least `gap` cards apart (as far as the queue's length
 * allows). Picks are random, except that a word's second side comes as soon as it's `gap` cards
 * clear, and a word with both sides still to come starts early enough for the second to fit. A few
 * seeded attempts keep the best-spaced order.
 */
export function spaceSiblings(ids: string[], gap = SIBLING_GAP, rand: () => number = seededRandom('siblings')): string[] {
  const g = Math.max(1, Math.min(gap, Math.floor(ids.length / 2)))
  let best = ids
  let bestGap = -1
  for (let attempt = 0; attempt < 12 && bestGap < g; attempt++) {
    const q = spaceOnce(ids, g, rand)
    const m = minSiblingGap(q)
    if (m > bestGap) [best, bestGap] = [q, m]
  }
  return best
}

function spaceOnce(ids: string[], g: number, rand: () => number): string[] {
  const cards = new Map<string, string[]>()
  for (const id of ids) cards.set(itemOfCard(id), [...(cards.get(itemOfCard(id)) ?? []), id])
  const last = new Map<string, number>()
  const out: string[] = []
  const any = (xs: string[]) => xs[Math.floor(rand() * xs.length)]
  while (out.length < ids.length) {
    const pending = [...cards.keys()].filter((k) => cards.get(k)!.length)
    const unstarted = pending.filter((k) => cards.get(k)!.length > 1 && !last.has(k))
    const seconds = pending.filter((k) => last.has(k) && out.length - last.get(k)! >= g)
    const fresh = pending.filter((k) => !last.has(k))
    const pick =
      unstarted.length && ids.length - out.length - g <= unstarted.length
        ? any(unstarted)
        : seconds.length
          ? any(seconds)
          : fresh.length
            ? any(fresh)
            : pending.reduce((a, b) => (last.get(a)! <= last.get(b)! ? a : b))
    out.push(cards.get(pick)!.shift()!)
    last.set(pick, out.length - 1)
  }
  return out
}

/** The smallest distance between two sides of one item (Infinity when no item has both). */
function minSiblingGap(q: string[]): number {
  const first = new Map<string, number>()
  let m = Infinity
  q.forEach((id, i) => {
    const k = itemOfCard(id)
    if (first.has(k)) m = Math.min(m, i - first.get(k)!)
    else first.set(k, i)
  })
  return m
}

/**
 * Puts a card answered in this session back into the queue at `minPos` or later, never within
 * `gap` cards of its other side.
 */
export function insertSpaced(queue: string[], id: string, minPos: number, gap = SIBLING_GAP): string[] {
  const g = Math.max(1, Math.min(gap, Math.floor((queue.length + 1) / 2)))
  const near = (p: number) => queue.slice(Math.max(0, p - g), p + g).some((x) => x !== id && itemOfCard(x) === itemOfCard(id))
  let pos = Math.min(queue.length, Math.max(0, minPos))
  while (pos < queue.length && near(pos)) pos++
  return [...queue.slice(0, pos), id, ...queue.slice(pos)]
}

/** Identity of a card's current due state: changes whenever the card is reviewed. */
export const cardRevision = (card: Card) => `${card.reps}:${card.lastReview || 'never'}`

export function deriveStatus(item: Pick<Item, 'suspended'>, cards: Card[]): ItemStatus {
  if (item.suspended) return 'suspended'
  if (cards.length === 0 || cards.every((c) => c.state === 'new')) return 'new'
  if (cards.some((c) => c.state === 'learning' || c.state === 'relearning' || c.state === 'new')) return 'learning'
  if (cards.every((c) => c.interval >= MATURE_DAYS)) return 'mature'
  return 'review'
}
