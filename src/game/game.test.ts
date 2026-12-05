import { beforeEach, describe, expect, it } from 'vitest'
import { _setState, getState, markKnown } from '../lib/store'
import type { Card } from '../lib/types'
import { DAY, GROUP, loadLesson, patchCard, SET_ID } from '../test/fixtures'
import { knownWords, totemTier, villager, villagersOf } from './ranks'
import { addShadowRep, balance, emptySave, mergeSaves, notePeaks, SHADOW_PAID_REPS, spend } from './save'
import { buildTrees, liveStage, plantTree, shownStage, treeKey, treesPlantedToday } from './trees'

const KEY = treeKey(SET_ID, GROUP)
const card = (state: Card['state'], interval: number, reps = 1): Card =>
  ({ id: 'x', itemId: 'x', direction: 'recognize', state, interval, reps, due: '', ease: 2.5, lapses: 0, step: 0, lastReview: '' }) as Card

describe('tree stage', () => {
  it('follows the smallest interval among the tree cards', () => {
    expect(liveStage([card('new', 0, 0)], 0, false)).toBe(0)
    expect(liveStage([card('learning', 0, 0), card('new', 0, 0)], 0, false)).toBe(1)
    expect(liveStage([card('learning', 0, 1)], 0, false)).toBe(2)
    expect(liveStage([card('review', 1)], 1, false)).toBe(3)
    expect(liveStage([card('review', 3)], 3, false)).toBe(4)
    expect(liveStage([card('review', 21)], 21, false)).toBe(7)
    expect(liveStage([card('review', 200)], 200, false)).toBe(11)
  })

  it('needs a passed speaking quest for Grand, and 300 days for Elder', () => {
    expect(liveStage([card('review', 200)], 200, true)).toBe(12)
    expect(liveStage([card('review', 320)], 320, true)).toBe(13)
  })

  it('never shows a tree below its best stage', () => {
    const [tree] = buildTrees(loadLesson())
    expect(shownStage(tree, { [tree.key]: 6 })).toBe(6)
  })
})

describe('trees from a study set', () => {
  beforeEach(loadLesson)

  it('groups sentences into one tree with 8 cards', () => {
    const trees = buildTrees()
    expect(trees).toHaveLength(1)
    expect(trees[0]).toMatchObject({ key: KEY, planted: false, liveStage: 0, due: 0, wilting: false })
    expect(trees[0].cards).toHaveLength(8)
  })

  it('plants a tree (all 8 cards due now) and respects the daily limit', () => {
    const s = getState()
    _setState({ ...s, settings: { ...s.settings, treesPerDay: 1 } })
    expect(plantTree(KEY)).toEqual({ ok: true })
    const [tree] = buildTrees()
    expect(tree.planted).toBe(true)
    expect(tree.due).toBe(8)
    expect(treesPlantedToday()).toBe(1)
    expect(plantTree(KEY)).toEqual({ ok: false, reason: 'already-planted' })
  })

  it('wilts when a card is two days overdue', () => {
    plantTree(KEY)
    const now = Date.now()
    for (let i = 0; i < 4; i++)
      for (const d of ['recognize', 'produce']) patchCard(`s-${i}:${d}`, { state: 'review', interval: 5, reps: 3, due: new Date(now + DAY).toISOString() })
    expect(buildTrees(getState(), now)[0]).toMatchObject({ wilting: false, liveStage: 4, due: 0 })
    patchCard('s-0:recognize', { due: new Date(now - 3 * DAY).toISOString() })
    expect(buildTrees(getState(), now)[0]).toMatchObject({ wilting: true, due: 1 })
  })
})

describe('villagers and the totem', () => {
  beforeEach(loadLesson)

  it('ranks words by their shorter interval; marking Known makes them Known', () => {
    expect(villager(getState().items['w-nenu']).rank).toBe('Unmet')
    patchCard('w-nenu:recognize', { state: 'review', interval: 10 })
    patchCard('w-nenu:produce', { state: 'review', interval: 2 })
    expect(villager(getState().items['w-nenu']).rank).toBe('Settled')
    markKnown(['w-vellaanu'])
    expect(villager(getState().items['w-vellaanu']).rank).toBe('Known')
    expect(villagersOf(SET_ID)).toHaveLength(2)
    expect(knownWords()).toBe(1)
  })

  it('naps when a card is two days overdue', () => {
    patchCard('w-nenu:recognize', { state: 'review', interval: 3, due: new Date(Date.now() - 3 * DAY).toISOString() })
    expect(villager(getState().items['w-nenu']).napping).toBe(true)
  })

  it('front-loads totem tiers', () => {
    expect(totemTier(24)).toBe(0)
    expect(totemTier(25)).toBe(1)
    expect(totemTier(120)).toBe(3)
  })
})

describe('game save', () => {
  it('pays timber for shadowing up to the daily cap per sentence', () => {
    let s = emptySave()
    let earned = 0
    for (let i = 0; i < SHADOW_PAID_REPS + 5; i++) {
      const [next, got] = addShadowRep(s, 's-0')
      s = next
      earned += got
    }
    expect(earned).toBe(SHADOW_PAID_REPS)
    expect(balance(s, 'timber')).toBe(SHADOW_PAID_REPS)
    const [, more] = addShadowRep(s, 's-1')
    expect(more).toBe(1)
  })

  it('spends once per purchase and only with enough timber', () => {
    let s = emptySave()
    for (let i = 0; i < 10; i++) s = addShadowRep(s, 's-0')[0]
    expect(spend(s, 'dock:lesson-1', 'timber', 60)[1]).toBe(false)
    const [paid, ok] = spend(s, 'boat', 'timber', 6)
    expect(ok).toBe(true)
    expect(balance(paid, 'timber')).toBe(4)
    expect(spend(paid, 'boat', 'timber', 1)[1]).toBe(false)
  })

  it('merges two devices without losing progress', () => {
    const day = Date.parse('2026-12-04T09:00:00Z')
    let phone = emptySave()
    let desk = emptySave()
    for (let i = 0; i < 3; i++) phone = addShadowRep(phone, 's-0', day)[0]
    for (let i = 0; i < 5; i++) desk = addShadowRep(desk, 's-0', day)[0]
    desk = addShadowRep(desk, 's-1', day)[0]
    phone = notePeaks(phone, { a: 5, b: 2 })
    desk = notePeaks(desk, { a: 3, b: 4 })
    phone = { ...phone, flags: { read: '2026-12-02T00:00:00Z' } }
    desk = { ...desk, flags: { read: '2026-12-03T00:00:00Z', dock: '2026-12-03T00:00:00Z' } }

    for (const m of [mergeSaves(phone, desk), mergeSaves(desk, phone)]) {
      expect(balance(m, 'timber')).toBe(6)
      expect(m.peaks).toEqual({ a: 5, b: 4 })
      expect(m.flags).toEqual({ read: '2026-12-02T00:00:00Z', dock: '2026-12-03T00:00:00Z' })
    }
  })

  it('only raises peaks', () => {
    const s = notePeaks(emptySave(), { t: 5 })
    expect(notePeaks(s, { t: 3 })).toBe(s)
    expect(notePeaks(s, { t: 7 }).peaks.t).toBe(7)
  })
})
