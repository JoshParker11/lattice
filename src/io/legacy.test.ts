import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Card } from '../core/types'
import { _setState, applyContent, emptyState, getState } from '../state/store'
import { importLegacyProgress } from './legacy'

/** Writes a state into the earlier version's database, as it did. */
function seedOld(state: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('lattice', 1)
    req.onupgradeneeded = () => req.result.createObjectStore('kv')
    req.onsuccess = () => {
      const tx = req.result.transaction('kv', 'readwrite')
      tx.objectStore('kv').put(state, 'state')
      tx.oncomplete = () => (req.result.close(), resolve())
      tx.onerror = () => reject(tx.error)
    }
  })
}

const store = new Map<string, string>()
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
})

beforeEach(() => {
  store.clear()
  _setState(emptyState())
  applyContent()
})

describe('carrying over the earlier version', () => {
  it('brings in reviewed cards and the review log once, for items that still exist', async () => {
    const itemId = Object.keys(getState().items)[0]
    const card: Card = { ...getState().cards[`${itemId}:recognize`], state: 'review', due: '2026-12-20T00:00:00.000Z', interval: 12, ease: 2.6, reps: 4, lastReview: '2026-12-08T10:00:00.000Z' }
    await seedOld({
      cards: { [card.id]: card, 'gone:recognize': { ...card, id: 'gone:recognize', itemId: 'gone' } },
      log: [
        { ts: '2026-12-08T10:00:00.000Z', cardId: card.id, itemId, direction: 'recognize', grade: 3, stateBefore: 'learning', intervalBefore: 4, intervalAfter: 12, ms: 2100 },
        { ts: '2026-12-08T10:00:00.000Z', cardId: 'gone:recognize', itemId: 'gone', direction: 'recognize', grade: 3, stateBefore: 'new', intervalBefore: 0, intervalAfter: 1, ms: 900 },
      ],
    })
    expect(await importLegacyProgress()).toEqual({ cards: 1, reviews: 1 })
    expect(getState().cards[card.id]).toMatchObject({ state: 'review', interval: 12, reps: 4 })
    expect(getState().log).toEqual([expect.objectContaining({ id: `${card.id}@2026-12-08T10:00:00.000Z`, mode: 'srs', grade: 3 })])
    expect(getState().cards['gone:recognize']).toBeUndefined()
    // Only once per device.
    expect(await importLegacyProgress()).toBeNull()
  })

  it('does nothing on a device that never ran the earlier version', async () => {
    indexedDB.deleteDatabase('lattice')
    expect(await importLegacyProgress()).toBeNull()
    expect(getState().log).toEqual([])
  })
})
