// Spaced-repetition scheduler: an SM-2 / Anki-style algorithm with learning
// steps, four grades and an ease factor per card.

import type { Card, Direction, Grade, Item, ItemStatus } from './types'

const MINUTE = 60_000
const DAY = 86_400_000

/**
 * A new card has to be answered Good three times in its first session (then 5 and 15 minutes
 * later; Again sends it back to 1 minute) before it graduates to tomorrow. Three correct recalls is the initial criterion used
 * in the successive-relearning studies (Rawson & Dunlosky); the spaced days after it do most
 * of the long-term work.
 */
export const LEARNING_STEPS_MIN = [1, 5, 15]
export const RELEARNING_STEPS_MIN = [10]
const GRADUATING_INTERVAL = 1
const EASY_INTERVAL = 4
const START_EASE = 2.5
const MIN_EASE = 1.3
/** Interval (days) at which a card counts as mature. */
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

/** Small random spread so cards learned together don't stay bunched up. */
function fuzz(days: number): number {
  if (days < 3) return days
  const spread = Math.max(1, Math.round(days * 0.05))
  return days + Math.round((Math.random() * 2 - 1) * spread)
}

/** Returns the card as it would be after answering with `grade` at `now`. */
export function schedule(card: Card, grade: Grade, now = Date.now()): Card {
  const c: Card = { ...card, reps: card.reps + 1, lastReview: new Date(now).toISOString() }

  if (c.state === 'new' || c.state === 'learning' || c.state === 'relearning') {
    const steps = c.state === 'relearning' ? RELEARNING_STEPS_MIN : LEARNING_STEPS_MIN
    if (c.state === 'new') c.state = 'learning'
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
      const ivl = c.state === 'relearning' ? Math.max(1, c.interval) + 1 : EASY_INTERVAL
      Object.assign(c, { state: 'review', step: 0, interval: ivl, due: addDays(now, ivl) })
    }
    return c
  }

  // Review state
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
  c.interval = Math.max(c.interval + 1, fuzz(Math.round(ivl)))
  c.due = addDays(now, c.interval)
  return c
}

/** Short human label for the time until a card is due, e.g. "10m", "3d", "2mo". */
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

export function isDue(card: Card, now = Date.now()): boolean {
  return card.state !== 'new' && Date.parse(card.due) <= now
}

export function deriveStatus(item: Item, cards: Card[]): ItemStatus {
  if (item.suspended) return 'suspended'
  if (cards.length === 0 || cards.every((c) => c.state === 'new')) return 'new'
  if (cards.some((c) => c.state === 'learning' || c.state === 'relearning' || c.state === 'new')) return 'learning'
  if (cards.every((c) => c.interval >= MATURE_DAYS)) return 'mature'
  return 'review'
}
