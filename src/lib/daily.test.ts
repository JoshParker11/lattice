import { beforeEach, describe, expect, it } from 'vitest'
import { DAY, GROUP, loadLesson, patchCard, SET_ID } from '../test/fixtures'
import { addNewWords, calendar, daySummaries, pickShadowSet, shadowSetFor, streakOf, todayWork, type DaySummary } from './daily'
import { buildQueue, drillQueue, newAllowance, poolQueue } from './queue'
import { gradeOf, lessonGrade, poolOf, questState, todayLines } from './questline'
import { mergeDay } from './sheets'
import { _setState, dateKey, getState, updateDay, updateSettings } from './store'
import type { QuestLine } from './types'

const NOW = new Date(2026, 11, 7, 12).getTime()
const day = (offset: number, extra: Partial<DaySummary> = {}): DaySummary => ({
  date: dateKey(NOW + offset * DAY),
  reviews: 5, words: 5, sentences: 0, fresh: 0, again: 0, drills: 0, minutes: 3, shadow: 0, known: 0,
  done: false, studied: true, ...extra,
})
const iso = (t: number) => new Date(t).toISOString()
const review = (_id: string, interval: number) => ({ state: 'review' as const, interval, due: new Date(NOW + interval * DAY).toISOString() })

describe('streakOf', () => {
  it('counts back from today', () => {
    expect(streakOf([day(-2), day(-1), day(0)], NOW)).toMatchObject({ current: 3, longest: 3, total: 3 })
  })

  it('keeps yesterday’s streak alive until today is over', () => {
    expect(streakOf([day(-2), day(-1), day(0, { studied: false })], NOW).current).toBe(2)
  })

  it('breaks on a missed day but remembers the longest run', () => {
    const s = streakOf([day(-9), day(-8), day(-7), day(-6), day(-2), day(-1)], NOW)
    expect(s).toMatchObject({ current: 2, longest: 4, total: 6 })
    expect(streakOf([day(-3)], NOW).current).toBe(0)
  })
})

describe('calendar', () => {
  it('lays out whole weeks, Monday first, with today marked as studied', () => {
    const cells = calendar([day(0, { done: true })], 4, NOW)
    expect(cells).toHaveLength(28)
    expect(new Date(`${cells[0].date}T12:00`).getDay()).toBe(1)
    const today = cells.find((c) => c.date === dateKey(NOW))!
    expect(today.level).toBe(3)
    expect(cells.filter((c) => c.future).every((c) => c.date > dateKey(NOW))).toBe(true)
  })
})

describe('the day', () => {
  beforeEach(() => {
    loadLesson()
    updateSettings({ newPerDay: 1, newSentencesPerDay: 2, shadowSentences: 2, shadowReps: 3 })
  })

  it('gives words and sentences their own new-card allowances', () => {
    expect(newAllowance(getState(), NOW)).toEqual({ word: 1, sentence: 2 })
    expect(buildQueue(getState(), { kind: 'word', dir: 'both' }, NOW).newCount).toBe(1)
    expect(buildQueue(getState(), { kind: 'sentence', dir: 'both' }, NOW).newCount).toBe(2)
  })

  it('counts new items, not cards: a started word\'s second card comes free', () => {
    patchCard('w-nenu:recognize', review('w-nenu', 1))
    const q = buildQueue(getState(), { kind: 'word', dir: 'both' }, NOW).queue
    expect(q).toEqual(['w-nenu:produce', 'w-vellaanu:recognize'])
  })

  it('+5 words starts the next words now, on top of the allowance, as often as you like', () => {
    expect(addNewWords(1, NOW)).toEqual(['w-nenu'])
    const s = getState()
    expect(s.cards['w-nenu:recognize'].state).toBe('learning')
    expect(s.days[dateKey(NOW)].extraNew).toBe(1)
    expect(newAllowance(s, NOW).word).toBe(1)
    expect(buildQueue(s, { kind: 'word', dir: 'both' }, NOW).dueCount).toBe(2)
    expect(addNewWords(5, NOW)).toEqual(['w-vellaanu'])
    expect(addNewWords(5, NOW)).toEqual([])
  })

  it('drills only started, not-yet-known cards and leaves schedules alone', () => {
    patchCard('w-nenu:recognize', review('w-nenu', 2))
    patchCard('s-0:recognize', review('s-0', 40))
    patchCard('s-0:produce', review('s-0', 40))
    _setState({ ...getState(), items: { ...getState().items, 's-0': { ...getState().items['s-0'], status: 'mature' } } })
    expect(drillQueue(getState(), { kind: 'all', dir: 'both' })).toEqual(['w-nenu:recognize'])
  })

  it('studies a quest step: due and new from its pool, then a drill when there is nothing left', () => {
    const pool = ['s-0', 's-1']
    expect(poolQueue(getState(), pool, 10, NOW)).toEqual({ queue: ['s-0:recognize', 's-1:recognize'], drill: false })
    for (const id of pool) for (const d of ['recognize', 'produce']) patchCard(`${id}:${d}`, review(id, 5))
    const r = poolQueue(getState(), pool, 10, NOW)
    expect(r.drill).toBe(true)
    expect(r.queue.sort()).toEqual(['s-0:produce', 's-0:recognize', 's-1:produce', 's-1:recognize'])
  })

  it('shadows the least settled started sentences first, then the next in lesson order', () => {
    expect(pickShadowSet(getState())).toEqual(['s-0', 's-1'])
    patchCard('s-2:recognize', review('s-2', 4))
    patchCard('s-2:produce', review('s-2', 4))
    patchCard('s-3:recognize', review('s-3', 1))
    patchCard('s-3:produce', review('s-3', 1))
    expect(pickShadowSet(getState())).toEqual(['s-3', 's-2'])
  })

  it('keeps the stored set for the day', () => {
    updateDay(dateKey(NOW), () => ({ shadowSet: 's-3 s-1' }))
    expect(shadowSetFor(getState(), NOW)).toEqual(['s-3', 's-1'])
  })

  it('is complete only when the cards and the shadowing are done', () => {
    const work = todayWork(getState(), NOW)
    expect(work.shadow).toMatchObject({ target: 6, done: 0, repsEach: 3 })
    expect(work.complete).toBe(false)
    const s = getState()
    _setState({ ...s, settings: { ...s.settings, newPerDay: 0, newSentencesPerDay: 0 } })
    updateDay(dateKey(NOW), () => ({ shadow: 6 }))
    expect(todayWork(getState(), NOW).complete).toBe(true)
  })

  it('summarises each day from the review log and the day records', () => {
    const s = getState()
    _setState({
      ...s,
      log: [
        { ts: iso(NOW), cardId: 'w-nenu:recognize', itemId: 'w-nenu', direction: 'recognize', grade: 3, ms: 4000, stateBefore: 'new', intervalBefore: 0, intervalAfter: 0, mode: 'srs' },
        { ts: iso(NOW), cardId: 's-0:recognize', itemId: 's-0', direction: 'recognize', grade: 1, ms: 120_000, stateBefore: 'review', intervalBefore: 3, intervalAfter: 1, mode: 'srs' },
        { ts: iso(NOW - DAY), cardId: 'w-nenu:produce', itemId: 'w-nenu', direction: 'produce', grade: 3, ms: 2000, stateBefore: 'review', intervalBefore: 3, intervalAfter: 7, mode: 'drill' },
      ],
    })
    updateDay(dateKey(NOW), () => ({ shadow: 4 }))
    const [yesterday, today] = daySummaries(getState(), NOW)
    expect(yesterday).toMatchObject({ reviews: 0, drills: 1, studied: true })
    expect(today).toMatchObject({ reviews: 2, words: 1, sentences: 1, fresh: 1, again: 1, shadow: 4, minutes: 1, studied: true })
  })
})

describe('quest line', () => {
  const line: QuestLine = {
    title: 'Lesson 1',
    finish: { anchored: 1, fairWinds: 2 },
    steps: [
      { id: 'read', title: 'Read', text: '', manual: true },
      { id: 'go', title: 'Go sentences', text: '', pool: { kind: 'sentence', groups: `^${GROUP}$` }, level: 'started', share: 0.5 },
      { id: 'words', title: 'Words', text: '', pool: { kind: 'word', groups: '' }, level: 'anchored', share: 1 },
    ],
  }

  beforeEach(() => loadLesson())

  it('grades by share on the letter scale', () => {
    expect([0, 0.59, 0.6, 0.8, 0.9, 0.95, 0.98, 1].map(gradeOf)).toEqual(['S+', 'S+', 'S', 'A', 'B', 'C', 'D', 'D'])
  })

  it('ticks pool steps when enough items reach the level; manual steps wait', () => {
    patchCard('s-0:recognize', { state: 'learning' })
    patchCard('s-1:recognize', { state: 'learning' })
    const st = questState(getState(), SET_ID, line)
    expect(st.map((x) => x.status)).toEqual(['current', 'done', 'next'])
    expect(st[1]).toMatchObject({ have: 2, total: 4, share: 0.5 })
  })

  it('finishes the lesson on anchored words', () => {
    expect(lessonGrade(getState(), SET_ID, line)).toMatchObject({ words: 2, anchored: 0, finish: 'Not yet', toGo: '1 to go' })
    patchCard('w-nenu:recognize', review('w-nenu', 8))
    patchCard('w-nenu:produce', review('w-nenu', 9))
    expect(lessonGrade(getState(), SET_ID, line)).toMatchObject({ anchored: 1, share: 0.5, grade: 'S+', finish: 'Seaworthy', toGo: '' })
  })

  it('grades a source by the share of its running words that anchored words cover', () => {
    const src: QuestLine = { ...line, finish: { by: 'coverage', anchored: 0.6, fairWinds: 0.8 }, coverage: { total: 10, weights: { 'w-nenu': 7, 'w-vellaanu': 2 } } }
    expect(lessonGrade(getState(), SET_ID, src)).toMatchObject({ share: 0, grade: 'S+', toGo: '60% to go' })
    patchCard('w-nenu:recognize', review('w-nenu', 8))
    patchCard('w-nenu:produce', review('w-nenu', 9))
    expect(lessonGrade(getState(), SET_ID, src)).toMatchObject({ share: 0.7, grade: 'S', finish: 'Seaworthy' })
  })

  it('takes a step pool from a list of ids', () => {
    const step = { id: 'x', title: '', text: '', pool: { kind: 'word' as const, ids: ['w-vellaanu', 'w-missing'] }, level: 'started' as const }
    expect(poolOf(getState(), SET_ID, step).map((i) => i.id)).toEqual(['w-vellaanu'])
  })

  it('shows Today only unfinished lines, in order, up to the limit', () => {
    const done: QuestLine = { ...line, title: 'done', finish: { anchored: 0, fairWinds: 0 } }
    const open = (title: string): [string, QuestLine] => [SET_ID, { ...line, title }]
    const titles = (ls: [string, QuestLine][]) => ls.map(([, l]) => l.title)
    const s = getState()
    expect(titles(todayLines(s, [[SET_ID, done], open('b'), open('c'), open('d')], 2))).toEqual(['b', 'c'])
    expect(titles(todayLines(s, [[SET_ID, done]], 2))).toEqual(['done'])
    expect(todayLines(s, [open('b')], 0)).toEqual([])
  })
})

describe('mergeDay', () => {
  const rec = (patch: object) => ({ date: '2026-12-07', shadow: 0, shadowSet: '', extraNew: 0, done: false, updated: '2026-12-07T10:00:00Z', ...patch })

  it('keeps the most shadowing, done from either copy, and the newer set', () => {
    const a = rec({ shadow: 6, shadowSet: 's-1 s-2', done: true })
    const b = rec({ shadow: 3, shadowSet: 's-3 s-4', extraNew: 5, updated: '2026-12-07T11:00:00Z' })
    expect(mergeDay(a, b)).toEqual({ date: '2026-12-07', shadow: 6, shadowSet: 's-3 s-4', extraNew: 5, done: true, updated: '2026-12-07T11:00:00Z' })
    expect(mergeDay(undefined, b)).toBe(b)
  })
})

describe('learning steps', () => {
  it('asks for three Good answers in the first session before a card graduates', async () => {
    const { newCard, schedule } = await import('./srs')
    let c = newCard('w', 'recognize')
    const t = NOW
    c = schedule(c, 3, t)
    expect(c.state).toBe('learning')
    c = schedule(c, 3, t + 5 * 60_000)
    expect(c.state).toBe('learning')
    c = schedule(c, 3, t + 20 * 60_000)
    expect(c).toMatchObject({ state: 'review', interval: 1 })
  })
})

describe('youtubeId', () => {
  it('reads the id from the usual link shapes', async () => {
    const { youtubeId } = await import('../views/Source')
    for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=3', 'https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/shorts/dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ'])
      expect(youtubeId(u)).toBe('dQw4w9WgXcQ')
    expect(youtubeId('')).toBe('')
  })
})
