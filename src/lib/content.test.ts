import { beforeEach, describe, expect, it } from 'vitest'
import { agentPassed, buildRequest } from '../game/agent'
import { islandModel } from '../game/islands'
import { islandQuests } from '../game/quests'
import { _setSave, emptySave } from '../game/save'
import { LESSON_ITEMS, lessonBundle, loadLesson, SET_ID } from '../test/fixtures'
import { CONTENT, contentDirs, QUESTLINES, SPEAKING } from './content'
import { checkContent, checkSpeaking, checkStories } from './content-check'
import type { StoryFile } from './reader'
import { _setState, addAgentTask, applyContent, applySync, getState, introduce, setSuspended } from './store'

describe('lessons from the repo', () => {
  beforeEach(() => _setSave(emptySave()))

  it('loads items, sets and history once, however often it runs', () => {
    loadLesson()
    const s = getState()
    expect(Object.keys(s.items)).toHaveLength(LESSON_ITEMS.length)
    expect(s.sets[SET_ID]).toMatchObject({ title: 'Lesson 1', words: 2, sentences: 4, newItems: 6 })
    expect(s.items['w-nenu']).toMatchObject({ firstSet: SET_ID, sets: SET_ID, added: '2026-12-01', status: 'new' })
    expect(s.history.filter((h) => h.event === 'added')).toHaveLength(6)
    applyContent([lessonBundle()])
    applyContent([lessonBundle()])
    expect(getState().history.filter((h) => h.event === 'added')).toHaveLength(6)
  })

  it('keeps your progress and suspensions across reloads, and corrected content replaces the old', () => {
    loadLesson()
    introduce(['w-nenu'], 'sorted: learn')
    setSuspended('w-vellaanu', true)
    const bundle = lessonBundle()
    bundle.set.items = bundle.set.items.map((i) => (i.id === 'w-nenu' ? { ...i, en: 'I (corrected)' } : i))
    applyContent([bundle])
    const s = getState()
    expect(s.items['w-nenu'].en).toBe('I (corrected)')
    expect(s.cards['w-nenu:recognize'].state).toBe('learning')
    expect(s.items['w-vellaanu'].suspended).toBe(true)
  })

  it('drops items removed from the lessons, unless you have progress on them', () => {
    loadLesson()
    introduce(['w-nenu'], 'sorted: learn')
    const bundle = lessonBundle()
    bundle.set.items = bundle.set.items.filter((i) => i.kind === 'sentence')
    applyContent([bundle])
    const s = getState()
    expect(s.items['w-nenu']).toBeTruthy()
    expect(s.items['w-vellaanu']).toBeUndefined()
    expect(s.cards['w-vellaanu:recognize']).toBeUndefined()
  })

  it('marks a word in a later lesson as revisited', () => {
    loadLesson()
    applyContent([lessonBundle(), { set: { set: { id: 'lesson-2', title: 'Lesson 2', lang: 'te', date: '2026-12-08T00:00:00.000Z' }, items: [LESSON_ITEMS[0]] } }])
    const s = getState()
    expect(s.items['w-nenu'].sets).toBe(`${SET_ID}; lesson-2`)
    expect(s.history.filter((h) => h.itemId === 'w-nenu').map((h) => h.event)).toEqual(['added', 'revisited'])
  })

  it('takes only suspensions back from the sheet, newest first', () => {
    loadLesson()
    const s = getState()
    applySync({ cards: s.cards, log: [], history: s.history, quests: [], agent: [], suspended: { 'w-nenu': { suspended: true, updated: '2099-01-01T00:00:00Z' } } })
    expect(getState().items['w-nenu'].suspended).toBe(true)
    expect(getState().items['w-nenu'].en).toBe('nenu')
  })
})

describe('the repo content itself', () => {
  it('passes the content check', () => {
    const problems = checkContent(CONTENT.map((b) => ({ dir: b.set.set.id, set: b.set, island: b.island })))
    expect(problems).toEqual([])
    expect(contentDirs().length).toBeGreaterThan(0)
  })

  it('passes the speaking check: every speak step has a sensible template', () => {
    const dirs = CONTENT.map((b) => b.set.set.id)
    expect(checkSpeaking(dirs.map((d) => ({ dir: d, quests: QUESTLINES[d], speaking: { tasks: Object.values(SPEAKING[d] ?? {}) } })))).toEqual([])
  })

  it('passes the story check: every story in content/input is well formed', () => {
    const files = import.meta.glob<StoryFile>('/content/input/*.story.json', { eager: true, import: 'default' })
    expect(Object.keys(files).length).toBeGreaterThan(0)
    expect(checkStories(Object.entries(files).map(([file, story]) => ({ file, story })))).toEqual([])
  })

  it('loads without errors', () => {
    _setState(getState())
    applyContent(CONTENT)
    expect(Object.keys(getState().sets).length).toBe(CONTENT.length)
  })
})

describe('speaking quests with the agent', () => {
  beforeEach(() => _setSave(emptySave()))

  it('sends the island words you know, and counts a passed result', () => {
    loadLesson({ quests: [{ id: 'talk', kind: 'speak', title: 'Talk', text: 'Tell me where you went yesterday.' }] })
    introduce(['w-nenu'], 'sorted: learn')
    const model = islandModel(SET_ID)
    const req = buildRequest(model, { id: 'talk', kind: 'speak', title: 'Talk', text: 'Tell me where you went yesterday.' })
    expect(req.task).toBe('Tell me where you went yesterday.')
    expect(req.words.map((w) => w.rom)).toEqual(['nenu'])

    const task = addAgentTask(SET_ID, 'talk', req)
    expect(islandQuests(SET_ID, model)[0].done).toBe(false)
    // The agent writes its result into the sheet; the next sync brings it in.
    const s = getState()
    const done = { ...task, status: 'done' as const, result: JSON.stringify({ passed: true, summary: 'Good' }), updated: '2099-01-01T00:00:00Z' }
    applySync({ cards: s.cards, log: s.log, history: s.history, quests: s.quests, agent: [done], suspended: {} })
    expect(agentPassed(SET_ID, 'talk')).toBe(true)
    expect(islandQuests(SET_ID, islandModel(SET_ID))[0]).toMatchObject({ done: true, label: 'passed with your speaking partner' })
  })
})
