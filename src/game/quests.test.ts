import { beforeEach, describe, expect, it } from 'vitest'
import { answerCard, applyContent, getState, introduce, markKnown } from '../lib/store'
import type { IslandManifest } from '../lib/types'
import { lessonBundle, loadLesson, SET_ID } from '../test/fixtures'

/** Swaps the island file, keeping progress (as a new deploy would). */
const withIsland = (island: Omit<IslandManifest, 'setId'>) => applyContent([lessonBundle(island)])
import { islandModel } from './islands'
import { defaultQuests, islandQuests, markFlag, onwardOpen, questsFor, recordQuests } from './quests'
import { _setSave, addShadowRep, emptySave, getSave, spend, updateSave } from './save'
import { plantTree } from './trees'

const status = (id: string) => islandQuests(SET_ID, islandModel(SET_ID)).find((q) => q.def.id === id)!

describe('quests', () => {
  beforeEach(() => {
    loadLesson()
    _setSave(emptySave())
  })

  it('uses the default line without an island file, with the book only when there is one', () => {
    expect(questsFor(SET_ID).map((q) => q.id)).toEqual(defaultQuests(false).map((q) => q.id))
    expect(questsFor(SET_ID)[0].id).toBe('sort')
    withIsland({ book: [{ kind: 'text', title: 'Hi', paragraphs: ['…'] }] })
    expect(questsFor(SET_ID)[0].id).toBe('read-book')
    withIsland({ quests: [{ id: 'only', kind: 'raid', title: 'Just one' }] })
    expect(questsFor(SET_ID).map((q) => q.id)).toEqual(['only'])
  })

  it('measures sorting, saying learn words, planting and timber from the data', () => {
    expect(status('sort')).toMatchObject({ done: false, have: 0, need: 2 })
    markKnown(['w-nenu'])
    introduce(['w-vellaanu'], 'sorted: learn')
    expect(status('sort').done).toBe(true)
    // Only the word sorted as "Learn" has to be said; a Good answer from English counts.
    expect(status('say-words')).toMatchObject({ done: false, need: 1 })
    answerCard('w-vellaanu:produce', 1, 1000)
    expect(status('say-words').done).toBe(false)
    answerCard('w-vellaanu:produce', 3, 1000)
    expect(status('say-words').done).toBe(true)

    expect(status('plant').done).toBe(false)
    plantTree(Object.values(getState().items).find((i) => i.kind === 'sentence')!.firstSet + '::1 · Go · past')
    expect(status('plant').done).toBe(true)

    for (let i = 0; i < 6; i++) for (let r = 0; r < 10; r++) updateSave((s) => addShadowRep(s, `s-${i}`)[0])
    expect(status('timber')).toMatchObject({ done: true, have: 60 })
  })

  it('opens the route onward only when every quest is done, and logs each quest once', () => {
    withIsland({ quests: [{ id: 'raid', kind: 'raid', title: 'Raid' }, { id: 'dock', kind: 'build', title: 'Dock', build: 'dock', cost: 5 }] })
    const st = () => islandQuests(SET_ID, islandModel(SET_ID))
    expect(onwardOpen(st())).toBe(false)
    recordQuests(SET_ID, st())
    expect(getState().quests.filter((q) => q.event === 'started')).toHaveLength(2)

    markFlag(`raid:${SET_ID}`)
    for (let r = 0; r < 5; r++) updateSave((s) => addShadowRep(s, 's-0')[0])
    updateSave((s) => {
      const [next, ok] = spend(s, `dock:${SET_ID}`, 'timber', 5)
      return ok ? { ...next, flags: { ...next.flags, [`built:dock:${SET_ID}`]: new Date().toISOString() } } : s
    })
    expect(onwardOpen(st())).toBe(true)
    expect(recordQuests(SET_ID, st()).map((q) => q.id)).toEqual(['raid', 'dock'])
    expect(recordQuests(SET_ID, st())).toEqual([])
    expect(getState().quests.filter((q) => q.event === 'done')).toHaveLength(2)
    expect(getSave().flags[`quest:${SET_ID}:dock`]).toBeTruthy()
  })
})
