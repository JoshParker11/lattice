import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { DAY, loadLesson, patchCard } from '../test/fixtures'
import { mem } from '../test/setup'
import { _resetIdb, idbGet } from './idb'
import { _setState, emptyState, flushStore, getState, initStore, introduce, KNOWN_INTERVAL_DAYS, logDrill, markKnown, todayStats } from './store'
import { MATURE_DAYS } from './srs'

describe('markKnown', () => {
  beforeEach(loadLesson)

  it('moves both cards about a month out and makes the word Known at once', () => {
    const now = Date.parse('2026-12-04T10:00:00Z')
    markKnown(['w-nenu'], now)
    const s = getState()
    for (const d of ['recognize', 'produce']) {
      const c = s.cards[`w-nenu:${d}`]
      expect(c.state).toBe('review')
      expect(c.interval).toBeGreaterThanOrEqual(MATURE_DAYS)
      expect(Math.abs(c.interval - KNOWN_INTERVAL_DAYS)).toBeLessThanOrEqual(2)
      expect(Date.parse(c.due) - now).toBe(c.interval * DAY)
    }
    expect(s.items['w-nenu'].status).toBe('mature')
    expect(s.history.at(-1)?.detail).toBe('new → mature (marked known)')
  })

  it('never shortens a card that is already further out', () => {
    patchCard('w-nenu:recognize', { state: 'review', interval: 90, due: new Date(Date.now() + 90 * DAY).toISOString() })
    markKnown(['w-nenu'])
    expect(getState().cards['w-nenu:recognize'].interval).toBe(90)
  })
})

describe('introduce', () => {
  beforeEach(loadLesson)

  it('starts new cards learning, due now, and leaves started ones alone', () => {
    patchCard('w-vellaanu:produce', { state: 'review', interval: 5 })
    const now = Date.now()
    introduce(['w-nenu', 'w-vellaanu'], 'sorted: learn', now)
    const s = getState()
    expect(s.cards['w-nenu:recognize']).toMatchObject({ state: 'learning', step: 0, due: new Date(now).toISOString() })
    expect(s.cards['w-vellaanu:produce']).toMatchObject({ state: 'review', interval: 5 })
    expect(s.items['w-nenu'].status).toBe('learning')
    expect(s.history.some((h) => h.itemId === 'w-nenu' && h.detail === 'new → learning (sorted: learn)')).toBe(true)
  })
})

describe('logDrill', () => {
  beforeEach(loadLesson)

  it('logs a drill without touching the card or counting as a new card', () => {
    const before = getState().cards['w-nenu:produce']
    logDrill('w-nenu:produce', 1, 1200)
    const s = getState()
    expect(s.cards['w-nenu:produce']).toEqual(before)
    expect(s.log.at(-1)).toMatchObject({ cardId: 'w-nenu:produce', mode: 'drill', grade: 1, intervalBefore: before.interval, intervalAfter: before.interval })
    expect(todayStats(s).newToday).toBe(0)
  })
})

describe('storage', () => {
  beforeEach(() => {
    mem.clear()
    indexedDB = new IDBFactory()
    _resetIdb()
    _setState(emptyState())
  })

  it('migrates the old localStorage copy into IndexedDB', async () => {
    const legacy = loadLesson()
    _setState(emptyState())
    // An old save: no quests, an item without the newer `pic` field, no treesPerDay setting.
    const old = JSON.parse(JSON.stringify(legacy))
    delete old.quests
    delete old.items['w-nenu'].pic
    delete old.settings.treesPerDay
    localStorage.setItem('lattice:v1', JSON.stringify(old))

    await initStore()
    const s = getState()
    expect(Object.keys(s.items)).toHaveLength(6)
    expect(s.items['w-nenu'].pic).toBe('')
    expect(s.quests).toEqual([])
    expect(s.settings.treesPerDay).toBe(6)
    expect((await idbGet<{ items: object }>('state'))?.items).toBeTruthy()

    // Next start: IndexedDB wins even once the old copy is gone.
    mem.clear()
    _setState(emptyState())
    await initStore()
    expect(Object.keys(getState().items)).toHaveLength(6)
  })

  it('persists changes to IndexedDB', async () => {
    loadLesson()
    markKnown(['w-nenu'])
    flushStore()
    await new Promise((r) => setTimeout(r, 20))
    const stored = await idbGet<ReturnType<typeof getState>>('state')
    expect(stored?.items['w-nenu'].status).toBe('mature')
  })
})
