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
  const items = lessonItems(s, setId).filter((i) => i.kind === step.pool!.kind)
  if (step.pool.ids) {
    const ids = new Set(step.pool.ids)
    return items.filter((i) => ids.has(i.id))
  }
  const re = new RegExp(step.pool.groups ?? '')
  return items.filter((i) => re.test(i.group))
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
  /** The graded share: words anchored, or for a source, the share of its running words they cover. */
  share: number
  grade: string
  /** Not yet · Seaworthy (enough to move on) · Fair winds. */
  finish: 'Not yet' | 'Seaworthy' | 'Fair winds'
  /** Progress line, e.g. "6 of 93 words anchored · move on at 70". */
  summary: string
  /** What's left to move on, e.g. "64 to go" or "12% to go" (empty once there). */
  toGo: string
}

const pct = (x: number) => `${Math.round(100 * x)}%`

export function lessonGrade(s: State, setId: string, line?: QuestLine): LessonGrade {
  const words = lessonItems(s, setId).filter((i) => i.kind === 'word')
  const anchoredItems = words.filter((i) => reached(levelOf(s, i), 'anchored'))
  const anchored = anchoredItems.length
  if (line?.coverage && line.finish.by === 'coverage') {
    const { total, weights } = line.coverage
    const share = total ? anchoredItems.reduce((a, i) => a + (weights[i.id] ?? 0), 0) / total : 0
    const f = line.finish
    const finish = share >= f.fairWinds ? 'Fair winds' : share >= f.anchored ? 'Seaworthy' : 'Not yet'
    const what = line.source?.kind ?? 'source'
    return {
      words: words.length,
      anchored,
      share,
      grade: gradeOf(share),
      finish,
      summary: `anchored words cover ${pct(share)} of the ${what} · move on at ${pct(f.anchored)} (${gradeOf(f.anchored)})`,
      toGo: finish === 'Not yet' ? `${Math.ceil(100 * (f.anchored - share))}% to go` : '',
    }
  }
  const share = words.length ? anchored / words.length : 0
  const f = line?.finish ?? { anchored: Math.ceil(words.length * 0.75), fairWinds: Math.ceil(words.length * 0.95) }
  const finish = anchored >= f.fairWinds ? 'Fair winds' : anchored >= f.anchored ? 'Seaworthy' : 'Not yet'
  return {
    words: words.length,
    anchored,
    share,
    grade: gradeOf(share),
    finish,
    summary: `${anchored} of ${words.length} words anchored · move on at ${f.anchored}`,
    toGo: finish === 'Not yet' ? `${Math.max(0, f.anchored - anchored)} to go` : '',
  }
}

/** Logs steps that have met their target, so they stay done. */
export function logMetSteps(setId: string, line: QuestLine) {
  for (const st of questState(getState(), setId, line)) if (st.done && !st.logged && !st.step.manual) logQuest(setId, st.step.id, 'done', `${st.have}/${st.total}`)
}

export const tickStep = (setId: string, stepId: string) => logQuest(setId, stepId, 'done', 'ticked')

/**
 * The quest lines Today shows: unfinished lines (not yet at Fair winds) in lesson order,
 * at most `limit`. If every line is finished, the latest one, so Today is never empty.
 */
export function todayLines(s: State, lines: [string, QuestLine][], limit: number): [string, QuestLine][] {
  const open = lines.filter(([id, line]) => lessonGrade(s, id, line).finish !== 'Fair winds')
  if (open.length === 0) return lines.slice(-1)
  return open.slice(0, Math.max(0, limit))
}
