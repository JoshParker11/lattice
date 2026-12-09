// One-time carry-over of flashcard progress from the earlier version of Lattice on this device.
//
// That version kept its state in IndexedDB ("lattice", key "state"). The lesson item IDs and the
// card format are the same here, so its cards (schedule, ease, lapses) and its review log attach
// directly: the newest review of each card wins, the log is unioned by id, nothing is double
// counted. Runs once per device; the merged result then syncs to the Language Hub like any other
// progress. Earlier quest, speaking and island data are not carried over.

import { merge, type HubSnapshot } from './hub'
import { applyMerged, getState } from '../state/store'
import type { Card, ReviewLog } from '../core/types'

const DONE_KEY = 'lattice.legacy-imported'

interface OldLog extends Omit<ReviewLog, 'id' | 'mode'> {
  mode?: 'srs' | 'drill'
}
interface OldState {
  cards?: Record<string, Card>
  log?: OldLog[]
}

/** The earlier version's saved state, or undefined if this device never ran it. */
function readOld(): Promise<OldState | undefined> {
  return new Promise((resolve) => {
    let req: IDBOpenDBRequest
    try {
      req = indexedDB.open('lattice')
    } catch {
      return resolve(undefined)
    }
    let fresh = false
    req.onupgradeneeded = () => {
      // The database didn't exist: don't leave an empty one behind.
      fresh = true
      req.transaction?.abort()
    }
    req.onerror = () => resolve(undefined)
    req.onsuccess = () => {
      const db = req.result
      if (fresh || !db.objectStoreNames.contains('kv')) {
        db.close()
        return resolve(undefined)
      }
      const get = db.transaction('kv', 'readonly').objectStore('kv').get('state')
      get.onsuccess = () => {
        db.close()
        resolve(get.result as OldState | undefined)
      }
      get.onerror = () => {
        db.close()
        resolve(undefined)
      }
    }
  })
}

/** Maps the earlier version's cards and review log onto this one's (only cards for items that still exist). */
export function legacySnapshot(old: OldState, itemIds: Set<string>): HubSnapshot {
  const cards: Record<string, Card> = {}
  for (const c of Object.values(old.cards ?? {})) if (itemIds.has(c.itemId) && (c.lastReview || c.state !== 'new')) cards[c.id] = c
  const log: ReviewLog[] = (old.log ?? []).filter((l) => itemIds.has(l.itemId)).map((l) => ({ ...l, id: `${l.cardId}@${l.ts}`, mode: l.mode ?? 'srs' }))
  return { cards, log, days: {}, evidence: [], events: [], packets: [], slots: [], receipts: [], credits: [], suspended: {} }
}

/** Brings in the earlier version's progress once. Returns how much came across (or null if there was none). */
export async function importLegacyProgress(): Promise<{ cards: number; reviews: number } | null> {
  if (typeof indexedDB === 'undefined' || localStorage.getItem(DONE_KEY)) return null
  const old = await readOld()
  localStorage.setItem(DONE_KEY, new Date().toISOString())
  if (!old?.cards) return null
  const s = getState()
  const snap = legacySnapshot(old, new Set(Object.keys(s.items)))
  if (!Object.keys(snap.cards).length && !snap.log.length) return null
  const { state, conflicts } = merge(s, snap)
  if (conflicts.length) console.warn('Earlier progress: kept the existing copy for', conflicts.length, 'entries')
  applyMerged(state, false)
  return { cards: Object.keys(snap.cards).length, reviews: snap.log.length }
}
