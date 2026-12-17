// Evidence: append-only observations of what the learner could do.
// Evidence is never "latest wins": it is a union of immutable events keyed by a stable ID. The
// same ID with a different payload is a conflict to surface, never a silent overwrite.

import { canonicalJson } from './ids'
import { ERROR_TAGS, type Assistance, type Evidence, type LearningEvent, type Modality, type Outcome, type Skill } from './types'

export const SKILLS: Skill[] = ['recognition', 'production', 'transfer', 'interaction']
export const MODALITIES: Modality[] = ['text', 'audio', 'speech']
export const OUTCOMES: Outcome[] = ['correct', 'partial', 'incorrect', 'unknown']
export const ASSISTANCE: Assistance[] = ['none', 'repeat', 'rephrase', 'choice', 'cue', 'model']
/** Hint ladder order: higher = more support. */
export const ASSIST_RANK: Record<Assistance, number> = { none: 0, repeat: 1, rephrase: 2, choice: 3, cue: 4, model: 5 }

export const evidenceId = (sessionId: string, promptId: string, targetId: string, suffix = '') => `${sessionId}:${promptId}:${targetId}${suffix ? `:${suffix}` : ''}`

/** A clear observation: outcome known and transcription trusted. Only these can move mastery. */
export const isClear = (e: Evidence) => e.outcome !== 'unknown' && e.confidence === 'high'
/** An independent first attempt: no support and not a later retry. */
export const isIndependent = (e: Evidence) => e.first && e.assistance === 'none' && isClear(e)
export const isCorrect = (e: Evidence) => e.outcome === 'correct'
/** Gate samples exclude self-marked evidence (flashcards, speaking); recall-graded drill answers count. */
export const isGateGrade = (e: Evidence) => e.trust !== 'self'
export const productionLike = (s: Skill) => s === 'production' || s === 'transfer' || s === 'interaction'

export function validateEvidence(e: Evidence): string[] {
  const p: string[] = []
  if (!e.id || !e.sessionId || !e.targetId) p.push('missing id, session or target')
  if (!SKILLS.includes(e.skill)) p.push(`bad skill ${e.skill}`)
  if (!MODALITIES.includes(e.modality)) p.push(`bad modality ${e.modality}`)
  if (!OUTCOMES.includes(e.outcome)) p.push(`bad outcome ${e.outcome}`)
  if (!ASSISTANCE.includes(e.assistance)) p.push(`bad assistance ${e.assistance}`)
  if (!['high', 'low'].includes(e.confidence)) p.push(`bad confidence ${e.confidence}`)
  if (Number.isNaN(Date.parse(e.at))) p.push('bad timestamp')
  for (const t of e.errorTags) if (!(ERROR_TAGS as readonly string[]).includes(t)) p.push(`unknown error tag ${t}`)
  if (e.quote && e.quote.length > 400) p.push('quote too long')
  return p
}

export interface MergeResult<T> {
  merged: Record<string, T>
  added: string[]
  conflicts: { id: string; ours: T; theirs: T }[]
}

/** Union by id. Identical duplicates are ignored; differing duplicates are conflicts (ours kept). */
export function unionById<T extends { id: string }>(ours: Record<string, T>, theirs: Iterable<T>): MergeResult<T> {
  const merged = { ...ours }
  const added: string[] = []
  const conflicts: MergeResult<T>['conflicts'] = []
  for (const t of theirs) {
    const o = merged[t.id]
    if (!o) {
      merged[t.id] = t
      added.push(t.id)
    } else if (canonicalJson(o) !== canonicalJson(t)) conflicts.push({ id: t.id, ours: o, theirs: t })
  }
  return { merged, added, conflicts }
}

/** Deterministic order for replay: time, then id. Import order never changes a projection. */
export const byTime = <T extends { at: string; id: string }>(a: T, b: T) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

export function introducedEvents(targetIds: string[], at: string, source: LearningEvent['source'], sessionId: string, unitId?: string): LearningEvent[] {
  return targetIds.map((t) => ({ id: `intro:${t}`, at, type: 'introduced' as const, targetId: t, unitId, source, sessionId }))
}
