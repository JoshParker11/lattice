import { contentItems, CURRICULUM } from '../core/content'
import { evidenceId } from '../core/evidence'
import { computeMastery } from '../core/mastery'
import { newCard, schedule } from '../core/srs'
import { DIRECTIONS, type Evidence, type LearnerState } from '../core/types'

export const T0 = Date.parse('2026-12-08T16:00:00Z')
export const TZ = 'America/Los_Angeles'
export const cur = CURRICULUM

export function freshState(): LearnerState {
  const items = contentItems()
  const cards: LearnerState['cards'] = {}
  for (const id of Object.keys(items)) for (const d of DIRECTIONS) cards[`${id}:${d}`] = newCard(id, d)
  return { items, cards, log: [], days: {}, evidence: {}, events: {}, packets: {}, slots: {}, receipts: {}, credits: {}, explore: [] }
}

export const mastery = (s: LearnerState, now = T0) =>
  computeMastery({ cur, evidence: Object.values(s.evidence), events: Object.values(s.events), cards: s.cards, items: s.items, asOf: now, timeZone: TZ })

let n = 0
export function ev(targetId: string, o: Omit<Partial<Evidence>, 'at'> & { ok?: boolean; at?: number } = {}): Evidence {
  const { ok = true, at = T0, ...rest } = o
  const sessionId = rest.sessionId ?? 'drill-a'
  const promptId = rest.promptId ?? `prompt-${n + 1}`
  n++
  return {
    id: evidenceId(sessionId, promptId, targetId, String(n)),
    sessionId, promptId, targetId, skill: 'production', modality: 'text', outcome: ok ? 'correct' : 'incorrect', assistance: 'none', novel: false,
    errorTags: ok ? [] : ['person_agreement'], confidence: 'high', at: new Date(at).toISOString(), source: 'drill', trust: 'planned', first: true, shape: 'translate',
    ...rest,
  }
}

export function add(s: LearnerState, ...es: Evidence[]) {
  for (const e of es) s.evidence[e.id] = e
  return s
}

export function intro(s: LearnerState, targets: string[], at = T0) {
  for (const t of targets) s.events[`intro:${t}`] = { id: `intro:${t}`, at: new Date(at).toISOString(), type: 'introduced', targetId: t, source: 'app' }
  return s
}

/** Starts an item's cards as if reviewed Good at `at`. */
export function start(s: LearnerState, itemId: string, at = T0) {
  for (const d of DIRECTIONS) s.cards[`${itemId}:${d}`] = schedule(s.cards[`${itemId}:${d}`], 3, at, () => 0.5)
  return s
}

/** Evidence that meets a unit's gate: 5 recognition, 5 production (2 shapes), 3 planned transfer, each cell covered. */
export function passGate(s: LearnerState, unitId: string, at = T0) {
  const u = cur.units.find((x) => x.id === unitId)!
  intro(s, [...u.introduceLexemes, ...u.introduceTargets], at - 3_600_000)
  const cells = u.gate!.cellIds
  let k = 0
  const t = () => at + (k++) * 1000
  for (let i = 0; i < 5; i++) add(s, ev(cells[i % cells.length], { skill: 'recognition', at: t(), shape: 'meaning' }))
  for (let i = 0; i < 5; i++) add(s, ev(cells[i % cells.length], { skill: 'production', at: t(), shape: i % 2 ? 'transform' : 'translate' }))
  for (const c of cells) add(s, ev(c, { skill: 'transfer', novel: true, at: t(), shape: 'translate' }))
  for (let i = cells.length; i < 3; i++) add(s, ev(cells[0], { skill: 'transfer', novel: true, at: t() }))
  return s
}
