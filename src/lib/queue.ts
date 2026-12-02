import { isDue } from './srs'
import { todayStats, type State } from './store'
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

/** Cards that are due now, plus today's allowance of new cards. */
export function buildQueue(s: State, o: QueueOptions, now = Date.now()) {
  const cards = Object.values(s.cards).filter((c) => eligible(s, c, o))

  const due = cards
    .filter((c) => isDue(c, now))
    .sort((a, b) => {
      const learnA = a.state !== 'review' ? 0 : 1
      const learnB = b.state !== 'review' ? 0 : 1
      return learnA - learnB || a.due.localeCompare(b.due)
    })

  const allowance = Math.max(0, s.settings.newPerDay - todayStats(s).newToday)
  // Meet an item in the recognize direction before being asked to produce it.
  const fresh = cards
    .filter((c) => c.state === 'new')
    .filter((c) => c.direction === 'recognize' || o.dir === 'produce' || s.cards[`${c.itemId}:recognize`]?.state !== 'new')
    .sort((a, b) => {
      const ia = s.items[a.itemId]
      const ib = s.items[b.itemId]
      return ia.added.localeCompare(ib.added) || (ia.kind === 'word' ? 0 : 1) - (ib.kind === 'word' ? 0 : 1) || a.id.localeCompare(b.id)
    })
    .slice(0, allowance)

  // Sprinkle new cards between reviews (one after every three).
  const queue: string[] = []
  let n = 0
  for (const c of due) {
    queue.push(c.id)
    if (++n % 3 === 0 && fresh.length) queue.push(fresh.shift()!.id)
  }
  queue.push(...fresh.map((c) => c.id))
  return { queue, dueCount: due.length, newCount: Math.min(allowance, queue.length - due.length) }
}
