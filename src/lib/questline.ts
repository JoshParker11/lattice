// A lesson's quest line: a short list of steps done in order (content/sets/<id>/quests.json).
// Most steps tick themselves when enough of a pool of words or sentences reaches a level; a few
// (read the lesson, talk to your tutor) are ticked by hand. A step once done stays done: it's
// logged to the quest log (sheet tab "quests").
//
// Grades: a lesson's grade is the share of its words anchored (7+ days both ways), on the same
// letter scale as a real-world source's coverage (S+ below 60%, S, A at 80%, B 90%, C 95%, D 98%).

import { cardsFor, getState, logQuest, type State } from './store'
import type { Item, Level, QuestLine, QuestStep } from './types'
import { MATURE_DAYS } from './srs'

/** The level an item has reached, from its two cards. */
export function levelOf(s: State, item: Item): Level | 'new' {
  const cs = cardsFor(item.id, s)
  if (!cs.length || cs.every((c) => c.state === 'new')) return 'new'
  const min = Math.min(...cs.map((c) => (c.state === 'review' ? c.interval : 0)))
  if (cs.every((c) => c.state === 'review') && min >= MATURE_DAYS) return 'known'
  if (min >= 7) return 'anchored'
  if (min >= 1) return 'settled'
  return 'started'
}

const RANK: Record<Level | 'new', number> = { new: 0, started: 1, settled: 2, anchored: 3, known: 4 }
export const reached = (have: Level | 'new', want: Level) => RANK[have] >= RANK[want]

export const lessonItems = (s: State, setId: string) =>
  Object.values(s.items).filter((i) => !i.suspended && i.sets.split(';').some((x) => x.trim() === setId))

export function poolOf(s: State, setId: string, step: QuestStep): Item[] {
  if (!step.pool) return []
  const re = new RegExp(step.pool.groups)
  return lessonItems(s, setId).filter((i) => i.kind === step.pool!.kind && re.test(i.group))
}

export interface StepState {
  step: QuestStep
  /** Items in the pool at the level, and the pool size (0 for manual steps). */
  have: number
  total: number
  share: number
  /** Ticked (logged) or currently meeting its target. */
  done: boolean
  logged: boolean
  status: 'done' | 'current' | 'next'
  grade: string
}

export const GRADES = [
  ['D', 0.98],
  ['C', 0.95],
  ['B', 0.9],
  ['A', 0.8],
  ['S', 0.6],
  ['S+', 0],
] as const
export const gradeOf = (share: number) => GRADES.find(([, m]) => share >= m)![0]

export function questState(s: State, setId: string, line: QuestLine): StepState[] {
  const logged = new Set(s.quests.filter((q) => q.islandId === setId && q.event === 'done').map((q) => q.questId))
  let current = false
  return line.steps.map((step) => {
    const pool = poolOf(s, setId, step)
    const have = step.level ? pool.filter((i) => reached(levelOf(s, i), step.level!)).length : 0
    const share = pool.length ? have / pool.length : 0
    const met = !step.manual && pool.length > 0 && share >= (step.share ?? 1)
    const done = logged.has(step.id) || met
    let status: StepState['status'] = 'done'
    if (!done) {
      status = current ? 'next' : 'current'
      current = true
    }
    return { step, have, total: pool.length, share, done, logged: logged.has(step.id), status, grade: gradeOf(share) }
  })
}

export interface LessonGrade {
  words: number
  anchored: number
  share: number
  grade: string
  /** Not yet · Seaworthy (enough to move on) · Fair winds. */
  finish: 'Not yet' | 'Seaworthy' | 'Fair winds'
  toFinish: number
}

export function lessonGrade(s: State, setId: string, line?: QuestLine): LessonGrade {
  const words = lessonItems(s, setId).filter((i) => i.kind === 'word')
  const anchored = words.filter((i) => reached(levelOf(s, i), 'anchored')).length
  const share = words.length ? anchored / words.length : 0
  const f = line?.finish ?? { anchored: Math.ceil(words.length * 0.75), fairWinds: Math.ceil(words.length * 0.95) }
  return {
    words: words.length,
    anchored,
    share,
    grade: gradeOf(share),
    finish: anchored >= f.fairWinds ? 'Fair winds' : anchored >= f.anchored ? 'Seaworthy' : 'Not yet',
    toFinish: Math.max(0, f.anchored - anchored),
  }
}

/** Logs steps that have met their target, so they stay done. */
export function logMetSteps(setId: string, line: QuestLine) {
  for (const st of questState(getState(), setId, line)) if (st.done && !st.logged && !st.step.manual) logQuest(setId, st.step.id, 'done', `${st.have}/${st.total}`)
}

export const tickStep = (setId: string, stepId: string) => logQuest(setId, stepId, 'done', 'ticked')
