import { beforeEach, describe, expect, it } from 'vitest'
import { GROUP, loadLesson, patchCard, SET_ID } from '../test/fixtures'
import {
  acceptResponse,
  attemptsFor,
  buildPrompt,
  cancelAttempt,
  emptyResponse,
  historyLine,
  isFilled,
  missedItems,
  parseResponse,
  requestOf,
  scoreResponse,
  stageOf,
  startAttempt,
  taskWords,
} from './speaking'
import { getState } from './store'
import type { SpeakResponse, SpeakTemplate } from './types'

const T: SpeakTemplate = {
  id: 'yesterday',
  title: 'The harbour log',
  kind: 'interview',
  minutes: 8,
  goal: 'Say where you went yesterday.',
  scenario: 'You are a harbour clerk.',
  flow: ['Ask where they went', 'Ask what they did'],
  targets: { words: { groups: '' }, sentences: { groups: `^${GROUP}$`, max: 2 }, forms: ['past tense of go'] },
  rubric: { criteria: ['task', 'targets', 'accuracy', 'independence'], pass: { total: 7, min: { task: 2 } }, fairWinds: { total: 10 } },
  agentNotes: ['Recast once.'],
}

const started = (id: string) => {
  patchCard(`${id}:recognize`, { state: 'learning' })
}

const filled = (scores: number[], over: Partial<SpeakResponse> = {}): SpeakResponse => {
  const r = emptyResponse(T, 1)
  ;['task', 'targets', 'accuracy', 'independence'].forEach((c, i) => (r.scores[c] = { score: scores[i], evidence: 'said x' }))
  return { ...r, at: '2026-12-09T18:10:00Z', minutes: 8, finished: true, hints: 3, summary: 'Good.', nextTime: 'Try she.', agentPassed: true, ...over }
}

beforeEach(() => loadLesson())

describe('speaking: the prompt', () => {
  it('sets the stage from known words', () => {
    expect([0, 149, 150, 399, 400].map(stageOf)).toEqual([1, 1, 2, 2, 3])
  })

  it('lists only words you have started, in lesson order', () => {
    expect(taskWords(getState(), SET_ID, T)).toEqual([])
    started('w-vellaanu')
    patchCard('w-nenu:recognize', { state: 'review', interval: 30 })
    patchCard('w-nenu:produce', { state: 'review', interval: 30 })
    expect(taskWords(getState(), SET_ID, T).map((i) => i.id)).toEqual(['w-nenu', 'w-vellaanu'])
  })

  it('writes the words and pattern models with keys, the flow and the pass bar', () => {
    started('w-vellaanu')
    started('s-0')
    started('s-1')
    started('s-2')
    const { markdown, keys } = buildPrompt(getState(), SET_ID, T, { attempt: 1, created: '2026-12-09T18:00:00Z' })
    expect(keys).toEqual({ w1: 'w-vellaanu', s1: 's-0', s2: 's-1' })
    expect(markdown).toContain('| w1 | vellaanu | vellaanu | vellaanu | learning |')
    expect(markdown).toContain('## Pattern models (do not read these out)')
    expect(markdown).toContain('1. Ask where they went')
    expect(markdown).toContain('Stage 1 · Lifeline')
    expect(markdown).toContain('Passing is 7 of 12, with task at least 2')
    expect(markdown).toContain('History.** First speaking task.')
    expect(markdown).not.toContain('s3')
  })
})

describe('speaking: scoring', () => {
  it('starts with an empty response that is not filled', () => {
    const r = emptyResponse(T, 2)
    expect(Object.keys(r.scores)).toEqual(['task', 'targets', 'accuracy', 'independence'])
    expect(r.attempt).toBe(2)
    expect(isFilled(r)).toBe(false)
    expect(isFilled(filled([2, 2, 2, 2]))).toBe(true)
  })

  it('passes on the total and the minimums; fair winds above its bar', () => {
    expect(scoreResponse(T, filled([2, 2, 2, 1]))).toMatchObject({ ok: true, total: 7, max: 12, passed: true, fairWinds: false })
    expect(scoreResponse(T, filled([1, 3, 3, 3])).passed).toBe(false) // task below its minimum
    expect(scoreResponse(T, filled([2, 2, 1, 1])).passed).toBe(false)
    expect(scoreResponse(T, filled([3, 3, 2, 2])).fairWinds).toBe(true)
  })

  it('refuses a response for another task, a missing score or unknown keys', () => {
    expect(scoreResponse(T, filled([3, 3, 3, 3], { task: 'other' })).problems[0]).toMatch(/task "other"/)
    const r = filled([3, 3, 3, 3])
    r.scores.accuracy = { score: null, evidence: '' }
    expect(scoreResponse(T, r)).toMatchObject({ ok: false, passed: false })
    const k = filled([3, 3, 3, 3], { words: { used: ['w9'], unprompted: [], missed: [], taught: [] } })
    expect(scoreResponse(T, k, { w1: 'w-nenu' }).problems).toEqual(['unknown word keys: w9'])
  })

  it('reads JSON pasted with text or a code fence around it', () => {
    const r = filled([2, 2, 2, 2])
    expect(parseResponse('Here you go:\n```json\n' + JSON.stringify(r) + '\n```\nThanks')).toEqual(r)
    expect(parseResponse('nothing here')).toBeNull()
  })

  it('maps missed words and mistakes back to items', () => {
    const r = filled([2, 2, 2, 2], { words: { used: [], unprompted: [], missed: ['w1'], taught: [] }, mistakes: [{ said: 'a', better: 'b', key: 'w2' }, { said: 'c', better: 'd' }] })
    expect(missedItems(r, { w1: 'w-nenu', w2: 'w-vellaanu' })).toEqual(['w-nenu', 'w-vellaanu'])
  })
})

describe('speaking: attempts', () => {
  it('numbers attempts, accepts a filled response and ticks the step on a pass', () => {
    started('w-nenu')
    const a = startAttempt(SET_ID, 'talk', T)
    expect(requestOf(a)).toMatchObject({ version: 2, setId: SET_ID, stepId: 'talk', task: 'yesterday', attempt: 1, keys: { w1: 'w-nenu' } })
    const fail = acceptResponse(a.id, filled([1, 1, 1, 1]), T)
    expect(fail).toMatchObject({ ok: true, passed: false })
    expect(getState().agent.find((t) => t.id === a.id)?.status).toBe('done')
    expect(getState().quests.some((q) => q.questId === 'talk')).toBe(false)

    const b = startAttempt(SET_ID, 'talk', T)
    expect(requestOf(b)?.attempt).toBe(2)
    expect(requestOf(b)?.prompt).toContain('Attempt 1 at this task: Good. Tip given: Try she.')
    expect(acceptResponse(b.id, filled([2, 2, 2, 2]), T)).toMatchObject({ problems: ["it's for attempt 1, not 2"] })
    expect(acceptResponse(b.id, filled([2, 2, 2, 2], { attempt: 2 }), T).passed).toBe(true)
    expect(getState().quests.filter((q) => q.questId === 'talk' && q.event === 'done')).toHaveLength(1)
    expect(attemptsFor(getState(), SET_ID, 'yesterday')).toHaveLength(2)
  })

  it('cancels only open attempts', () => {
    const a = startAttempt(SET_ID, 'talk', T)
    cancelAttempt(a.id)
    expect(getState().agent[0].status).toBe('cancelled')
    expect(historyLine(getState(), SET_ID, 'yesterday')).toBe('First speaking task.')
  })

  it('history falls back to the last task of any kind', () => {
    const a = startAttempt(SET_ID, 'talk', T)
    acceptResponse(a.id, filled([2, 2, 2, 2]), T)
    expect(historyLine(getState(), SET_ID, 'another')).toBe('Last task ("The harbour log"): Good. Tip given: Try she.')
  })
})
