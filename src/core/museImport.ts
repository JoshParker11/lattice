// Muse v3, part 2: reading a result. A response is untrusted data:
// it is parsed strictly, checked against the frozen contract, and turned into evidence. Muse
// reports observations; only Lattice decides mastery, unlocks and review credit.

import { ASSISTANCE, MODALITIES, OUTCOMES, SKILLS, evidenceId, introducedEvents } from './evidence'
import { canonicalJson, sha256 } from './ids'
import { cardRevision, isDue } from './srs'
import { localDate } from './time'
import { ERROR_TAGS, PHASES, type Card, type Evidence, type LearningEvent, type Observation, type SessionResponse, type SpokenCredit, type VoiceSlot } from './types'

export const MAX_RESPONSE_BYTES = 128 * 1024
const MAX_OBSERVATIONS = 200

/** Reads JSON from a file or a pasted reply (ignores text or a code fence around the object). */
export function parseResponseText(text: string): { value: unknown; error?: string } {
  if (new TextEncoder().encode(text).length > MAX_RESPONSE_BYTES) return { value: null, error: 'response is larger than 128 KB' }
  const from = text.indexOf('{')
  const to = text.lastIndexOf('}')
  if (from < 0 || to < from) return { value: null, error: 'no JSON object found' }
  try {
    return { value: JSON.parse(text.slice(from, to + 1)) }
  } catch (e) {
    return { value: null, error: `not valid JSON: ${(e as Error).message}` }
  }
}

export interface Validated {
  /** final and valid: can be imported. */
  ready: boolean
  /** Still the empty stub (Muse hasn't written it yet). */
  empty: boolean
  problems: string[]
  response: SessionResponse | null
}

const isStr = (x: unknown, max = 2000) => typeof x === 'string' && x.length <= max
const isIsoOrNull = (x: unknown) => x === null || (typeof x === 'string' && !Number.isNaN(Date.parse(x)))

export function validateResponse(slot: VoiceSlot, value: unknown): Validated {
  const p: string[] = []
  const r = value as SessionResponse
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { ready: false, empty: false, problems: ['not a JSON object'], response: null }
  if (r.lattice !== 'speaking-response/3') p.push('lattice must be "speaking-response/3"')
  if (r.sessionId !== slot.sessionId) p.push(`it is for session ${String(r.sessionId)}, not ${slot.sessionId}`)
  if (r.packetId !== slot.packetId) p.push('packetId does not match this session')
  if (r.attempt !== slot.request.attempt) p.push('attempt does not match')
  if (r.contractHash !== slot.contractHash) p.push('contractHash does not match the session contract (was the prompt changed?)')
  if (r.rulesVersion !== 3) p.push('rulesVersion must be 3')
  if (r.status === 'empty') return { ready: false, empty: true, problems: p, response: r }
  if (r.status !== 'final') p.push('status must be "empty" or "final"')
  if (!['complete', 'partial', 'interrupted'].includes(r.completion as string)) p.push('completion must be complete, partial or interrupted')
  if (!isIsoOrNull(r.endedAt)) p.push('endedAt must be an ISO time or null')
  if (r.minutes !== null && !(typeof r.minutes === 'number' && r.minutes >= 0 && r.minutes <= 600)) p.push('minutes must be a number (0–600) or null')
  if (!Array.isArray(r.phasesCompleted) || r.phasesCompleted.some((x) => !PHASES.includes(x))) p.push('phasesCompleted has unknown phases')

  const keys = new Set([...Object.keys(slot.request.targets), ...slot.request.automation.dueReviews.map((d) => d.probeId)])
  const planned = new Map(slot.request.probes.map((x) => [x.id, x]))
  const reviews = new Map(slot.request.automation.dueReviews.map((d) => [d.probeId, d]))
  if (!Array.isArray(r.observations)) p.push('observations must be an array')
  else {
    if (r.observations.length > MAX_OBSERVATIONS) p.push(`at most ${MAX_OBSERVATIONS} observations`)
    const seen = new Set<string>()
    r.observations.forEach((o: Observation, n) => {
      const at = `observation ${o?.id ?? n + 1}`
      if (!o || typeof o !== 'object') return p.push(`${at}: not an object`)
      if (!isStr(o.id, 20) || seen.has(o.id)) p.push(`${at}: needs a unique id`)
      seen.add(o.id)
      const dynamic = /^d\d+$/.test(o.probeId ?? '')
      if (!planned.has(o.probeId) && !reviews.has(o.probeId) && !dynamic) p.push(`${at}: unknown probeId ${String(o.probeId)} (use p…, r… or d1, d2… for your own)`)
      if (!keys.has(o.targetKey)) p.push(`${at}: unknown targetKey ${String(o.targetKey)}`)
      if (reviews.has(o.probeId) && o.targetKey !== o.probeId) p.push(`${at}: a due review uses its review id as targetKey`)
      if (!SKILLS.includes(o.skill)) p.push(`${at}: bad skill`)
      if (!MODALITIES.includes(o.modality)) p.push(`${at}: bad modality`)
      if (!OUTCOMES.includes(o.outcome)) p.push(`${at}: bad outcome`)
      if (!ASSISTANCE.includes(o.assistance)) p.push(`${at}: bad assistance`)
      if (!['high', 'low'].includes(o.confidence)) p.push(`${at}: bad confidence`)
      if (typeof o.novel !== 'boolean') p.push(`${at}: novel must be true or false`)
      if (o.turn !== null && o.turn !== undefined && !(Number.isInteger(o.turn) && o.turn >= 0 && o.turn < 1000)) p.push(`${at}: bad turn`)
      if (!Array.isArray(o.errorTags) || o.errorTags.some((t) => !(ERROR_TAGS as readonly string[]).includes(t))) p.push(`${at}: unknown error tag`)
      if (!isStr(o.quote, 400) || !isStr(o.prompt, 400) || !isStr(o.expected ?? '', 400)) p.push(`${at}: quote/prompt too long or missing`)
      if (o.outcome !== 'unknown' && o.confidence === 'high' && !o.quote?.trim()) p.push(`${at}: a graded observation needs the learner's quote or comprehension evidence`)
      if (dynamic && !o.prompt?.trim()) p.push(`${at}: your own prompt (d…) needs its prompt text`)
    })
  }
  const teachable = new Set(Object.entries(slot.request.targets).filter(([, t]) => t.role === 'teach' || t.role === 'supported').map(([k]) => k))
  if (!Array.isArray(r.introducedKeys) || r.introducedKeys.some((k) => !teachable.has(k))) p.push('introducedKeys may only list teach targets')
  if (!Array.isArray(r.untestedKeys) || r.untestedKeys.some((k) => !keys.has(k))) p.push('untestedKeys has unknown keys')
  if (!Array.isArray(r.candidateWords) || r.candidateWords.length > 10) p.push('candidateWords must be a short list')
  for (const k of ['task', 'targets', 'accuracy', 'independence'] as const) {
    const s = r.rubric?.[k]?.score
    if (!(s === null || s === undefined || (Number.isInteger(s) && s >= 0 && s <= 3))) p.push(`rubric.${k} must be 0–3 or null`)
  }
  if (!isStr(r.summary ?? '', 4000) || !isStr(r.nextTime ?? '', 2000)) p.push('summary / nextTime too long')
  if (!Array.isArray(r.issues)) p.push('issues must be an array')
  return { ready: p.length === 0, empty: false, problems: p, response: r }
}

export interface ImportPlan {
  evidence: Evidence[]
  events: LearningEvent[]
  credits: SpokenCredit[]
  digest: string
  stale: boolean
}

/**
 * Turns a validated response into evidence. Novelty comes from the frozen plan (Muse cannot make a
 * copied model "novel"); only the first attempt per (probe, target, skill) is scored; dynamic
 * prompts are lower trust; a stale slot's teaching and review credit are not applied.
 */
export async function planImport(
  slot: VoiceSlot,
  r: SessionResponse,
  o: { cards: Record<string, Card>; now: number; timeZone?: string; creditMode: 'off' | 'confirm' | 'auto' },
): Promise<ImportPlan> {
  const digest = `sha256-${await sha256(canonicalJson(r))}`
  const stale = slot.studyDate < localDate(o.now, o.timeZone)
  const req = slot.request
  const planned = new Map(req.probes.map((x) => [x.id, x]))
  const reviews = new Map(req.automation.dueReviews.map((d) => [d.probeId, d]))
  const end = Math.min(o.now, Math.max(Date.parse(slot.createdAt), r.endedAt ? Date.parse(r.endedAt) : o.now))
  const obs = [...r.observations].map((x, n) => ({ x, n })).sort((a, b) => (a.x.turn ?? a.n) - (b.x.turn ?? b.n) || a.n - b.n)
  const maxTurn = obs.length
  const firstSeen = new Set<string>()
  const evidence: Evidence[] = []
  const credits: SpokenCredit[] = []
  obs.forEach(({ x }, idx) => {
    const at = new Date(end - (maxTurn - idx) * 1000).toISOString()
    const plannedProbe = planned.get(x.probeId)
    const review = reviews.get(x.probeId)
    const targetIds = review ? review.targetIds : [req.targets[x.targetKey]?.id].filter(Boolean)
    const skill = plannedProbe ? (plannedProbe.skill === 'transfer' && x.skill === 'production' ? 'transfer' : x.skill) : review ? (review.direction === 'recognize' ? 'recognition' : 'production') : x.skill
    const novel = plannedProbe ? plannedProbe.novel : review ? false : x.novel
    const firstOfProbe = !firstSeen.has(`${x.probeId}|${targetIds[0] ?? 'card'}|${skill}`)
    if (!targetIds.length) firstSeen.add(`${x.probeId}|card|${skill}`)
    for (const targetId of targetIds) {
      const key = `${x.probeId}|${targetId}|${skill}`
      const first = !firstSeen.has(key)
      firstSeen.add(key)
      evidence.push({
        id: evidenceId(slot.sessionId, x.id, targetId), sessionId: slot.sessionId, promptId: plannedProbe?.ref ?? (review ? review.objectiveId : `${slot.sessionId}:${x.probeId}`),
        targetId, skill, modality: x.modality, outcome: x.outcome, assistance: x.assistance, novel, errorTags: x.errorTags,
        confidence: x.confidence, at, source: 'muse', trust: plannedProbe || review ? 'planned' : 'dynamic', first, shape: plannedProbe?.shape ?? (review ? 'review' : 'conversation'),
        quote: x.quote?.slice(0, 300),
      })
    }
    if (review) {
      const card = o.cards[review.cardId]
      const eligible = x.outcome === 'correct' && x.assistance === 'none' && x.confidence === 'high' && firstOfProbe
      if (!credits.some((c) => c.cardId === review.cardId)) {
        let status: SpokenCredit['status'] = 'skipped'
        let reason = ''
        if (o.creditMode === 'off') reason = 'spoken review credit is off'
        else if (stale) reason = 'session was for an earlier day'
        else if (!eligible) reason = x.outcome === 'correct' ? 'needed help or audio was unclear: practice only' : 'missed: the card stays due'
        else if (!card || cardRevision(card) !== review.cardRevision) reason = 'the card was reviewed elsewhere first'
        else if (!isDue(card, o.now)) reason = 'the card is no longer due'
        else {
          status = o.creditMode === 'auto' ? 'applied' : 'pending'
          reason = 'first unaided answer, clear audio'
        }
        credits.push({ key: `${review.cardId}@${review.cardRevision}`, cardId: review.cardId, cardRevision: review.cardRevision, sessionId: slot.sessionId, observationId: x.id, grade: 3, status, reason, at })
      }
    }
  })
  const teachIds = stale || !req.automation.teachingAllowed ? [] : r.introducedKeys.map((k) => req.targets[k]).filter((t) => t && (t.role === 'teach' || t.role === 'supported')).map((t) => t.id)
  const events = introducedEvents(teachIds, new Date(end).toISOString(), 'muse', slot.sessionId)
  return { evidence, events, credits, digest, stale }
}
