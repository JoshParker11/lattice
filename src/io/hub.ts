// The Language Hub: the shared, durable copy of learning state, one CSV per tab. Pure functions: serialize state to tabs, parse tabs, merge.
//
//   cards                 latest review wins (unchanged Lattice rule)
//   log, learning_*       union by id; same id + different payload = conflict, never overwritten
//   learning_packets      union; per date the canonical packet is the earliest of each revision
//   agent (sessions)      by session id; status never moves backwards (imported stays imported)
//   session_receipts      union by session; a different digest for the same session is a conflict
//   spoken_credit         union by card revision; applied > declined > pending > skipped
//   days                  newest `updated` wins
//   items                 written by the app; only `suspended` is read back
//   mastery_snapshot      derived for humans and agents; never read back

import { parseCsv, toCsv } from '../core/csv'
import { unionById } from '../core/evidence'
import { canonicalJson } from '../core/ids'
import type { Card, DayRecord, Evidence, ImportReceipt, Item, LearnerState, LearningEvent, Packet, ReviewLog, SpokenCredit, VoiceSlot } from '../core/types'

export const HUB = 'Language Hub'
export const TABS = ['items', 'cards', 'log', 'days', 'learning_evidence', 'learning_events', 'learning_packets', 'agent', 'session_receipts', 'spoken_credit', 'mastery_snapshot'] as const
export type Tab = (typeof TABS)[number]
export const tabPath = (t: Tab) => `${HUB}/${t}.csv`

const H = {
  items: ['id', 'kind', 'target', 'rom', 'en', 'set', 'validation', 'status', 'suspended'],
  cards: ['id', 'itemId', 'direction', 'state', 'due', 'interval', 'ease', 'reps', 'lapses', 'step', 'lastReview'],
  log: ['id', 'ts', 'cardId', 'itemId', 'direction', 'grade', 'stateBefore', 'intervalBefore', 'intervalAfter', 'ms', 'mode'],
  days: ['date', 'shadow', 'listenSeconds', 'freeShadow', 'freeShadowSeconds', 'updated'],
  learning_evidence: ['id', 'at', 'sessionId', 'promptId', 'targetId', 'skill', 'modality', 'outcome', 'assistance', 'novel', 'first', 'confidence', 'source', 'trust', 'shape', 'errorTags', 'quote', 'attemptId', 'ctx', 'diag'],
  learning_events: ['id', 'at', 'type', 'targetId', 'unitId', 'detail', 'source', 'sessionId'],
  learning_packets: ['packetId', 'localDate', 'revision', 'status', 'primaryUnitId', 'mode', 'createdAt', 'json'],
  agent: ['sessionId', 'packetId', 'studyDate', 'sequence', 'kind', 'status', 'promptPath', 'responsePath', 'contractHash', 'createdAt', 'updated', 'importedAt', 'problems', 'request', 'response'],
  session_receipts: ['sessionId', 'digest', 'importedAt', 'stale', 'evidenceIds', 'problems'],
  spoken_credit: ['key', 'cardId', 'cardRevision', 'sessionId', 'observationId', 'grade', 'status', 'reason', 'at'],
  mastery_snapshot: ['targetId', 'label', 'stage', 'recognition', 'production', 'transfer', 'fragile', 'nextDue'],
} satisfies Record<Tab, string[]>

export interface HubSnapshot {
  cards: Record<string, Card>
  log: ReviewLog[]
  days: Record<string, DayRecord>
  evidence: Evidence[]
  events: LearningEvent[]
  packets: Packet[]
  slots: VoiceSlot[]
  receipts: ImportReceipt[]
  credits: SpokenCredit[]
  suspended: Record<string, boolean>
}

const json = <T>(s: string, fallback: T): T => {
  try {
    return s ? (JSON.parse(s) as T) : fallback
  } catch {
    return fallback
  }
}
const num = (s: string) => (s === '' ? 0 : Number(s))
const bool = (s: string) => s === 'true'

export function serialize(s: LearnerState, extra: { mastery?: Record<string, unknown>[] } = {}): Record<Tab, string> {
  return {
    items: toCsv(H.items, Object.values(s.items).map((i: Item) => ({ ...i, set: i.setId }))),
    cards: toCsv(H.cards, Object.values(s.cards).filter((c) => c.state !== 'new' || c.lastReview)),
    log: toCsv(H.log, s.log),
    days: toCsv(H.days, Object.values(s.days)),
    learning_evidence: toCsv(H.learning_evidence, Object.values(s.evidence).sort((a, b) => a.at.localeCompare(b.at))),
    learning_events: toCsv(H.learning_events, Object.values(s.events).sort((a, b) => a.at.localeCompare(b.at))),
    learning_packets: toCsv(H.learning_packets, Object.values(s.packets).map((p) => ({ ...p, json: JSON.stringify(p) }))),
    agent: toCsv(H.agent, Object.values(s.slots).map((x) => ({ ...x, problems: x.problems, request: x.request, response: x.response }))),
    session_receipts: toCsv(H.session_receipts, Object.values(s.receipts)),
    spoken_credit: toCsv(H.spoken_credit, Object.values(s.credits)),
    mastery_snapshot: toCsv(H.mastery_snapshot, extra.mastery ?? []),
  }
}

export function parse(tabs: Partial<Record<Tab, string | null>>): HubSnapshot {
  const rows = (t: Tab) => (tabs[t] ? parseCsv(tabs[t]!) : [])
  const cards: Record<string, Card> = {}
  for (const r of rows('cards'))
    cards[r.id] = { id: r.id, itemId: r.itemId, direction: r.direction as Card['direction'], state: r.state as Card['state'], due: r.due, interval: num(r.interval), ease: num(r.ease) || 2.5, reps: num(r.reps), lapses: num(r.lapses), step: num(r.step), lastReview: r.lastReview }
  return {
    cards,
    log: rows('log').map((r) => ({ id: r.id, ts: r.ts, cardId: r.cardId, itemId: r.itemId, direction: r.direction as ReviewLog['direction'], grade: num(r.grade) as ReviewLog['grade'], stateBefore: r.stateBefore as Card['state'], intervalBefore: num(r.intervalBefore), intervalAfter: num(r.intervalAfter), ms: num(r.ms), mode: (r.mode || 'srs') as ReviewLog['mode'] })),
    days: Object.fromEntries(rows('days').map((r) => [r.date, { date: r.date, shadow: num(r.shadow), listenSeconds: num(r.listenSeconds), freeShadow: num(r.freeShadow), freeShadowSeconds: num(r.freeShadowSeconds), updated: r.updated }])),
    evidence: rows('learning_evidence').map((r) => ({
      id: r.id, at: r.at, sessionId: r.sessionId, promptId: r.promptId, targetId: r.targetId, skill: r.skill as Evidence['skill'], modality: r.modality as Evidence['modality'],
      outcome: r.outcome as Evidence['outcome'], assistance: r.assistance as Evidence['assistance'], novel: bool(r.novel), first: bool(r.first), confidence: r.confidence as Evidence['confidence'],
      source: r.source as Evidence['source'], trust: r.trust as Evidence['trust'], ...(r.shape && { shape: r.shape }), errorTags: json<string[]>(r.errorTags, []), ...(r.quote && { quote: r.quote }),
      ...(r.attemptId && { attemptId: r.attemptId }), ...(r.ctx && { ctx: r.ctx as Evidence['ctx'] }), ...(r.diag && { diag: json<NonNullable<Evidence['diag']>>(r.diag, []) }),
    })),
    events: rows('learning_events').map((r) => ({
      id: r.id, at: r.at, type: r.type as LearningEvent['type'], source: r.source as LearningEvent['source'],
      ...(r.targetId && { targetId: r.targetId }), ...(r.unitId && { unitId: r.unitId }), ...(r.detail && { detail: r.detail }), ...(r.sessionId && { sessionId: r.sessionId }),
    })),
    packets: rows('learning_packets').map((r) => json<Packet | null>(r.json, null)).filter((p): p is Packet => !!p),
    slots: rows('agent').map((r) => ({
      sessionId: r.sessionId, packetId: r.packetId, studyDate: r.studyDate, sequence: num(r.sequence), kind: r.kind as VoiceSlot['kind'], status: r.status as VoiceSlot['status'],
      folder: r.promptPath.replace(/\/prompt\.md$/, ''), promptPath: r.promptPath, responsePath: r.responsePath, contractHash: r.contractHash, createdAt: r.createdAt, updated: r.updated,
      importedAt: r.importedAt, problems: json<string[]>(r.problems, []), request: json(r.request, null as never), response: json(r.response, null),
      published: { prompt: true, response: true }, lastChecked: '',
    })).filter((x) => x.request),
    receipts: rows('session_receipts').map((r) => ({ sessionId: r.sessionId, digest: r.digest, importedAt: r.importedAt, stale: bool(r.stale), evidenceIds: json<string[]>(r.evidenceIds, []), problems: json<string[]>(r.problems, []) })),
    credits: rows('spoken_credit').map((r) => ({ key: r.key, cardId: r.cardId, cardRevision: r.cardRevision, sessionId: r.sessionId, observationId: r.observationId, grade: num(r.grade) as SpokenCredit['grade'], status: r.status as SpokenCredit['status'], reason: r.reason, at: r.at })),
    suspended: Object.fromEntries(rows('items').filter((r) => r.id).map((r) => [r.id, bool(r.suspended)])),
  }
}

export interface Conflict {
  kind: string
  id: string
  detail: string
}

const STATUS_RANK: Record<VoiceSlot['status'], number> = { preparing: 0, ready: 1, stale: 2, received: 3, needs_attention: 4, imported: 5, cancelled: 6 }
const CREDIT_RANK: Record<SpokenCredit['status'], number> = { skipped: 0, pending: 1, declined: 2, applied: 3 }

/** Merges the hub into local state. Returns the merged learner state and any conflicts to show. */
export function merge(local: LearnerState, remote: HubSnapshot): { state: LearnerState; conflicts: Conflict[]; changed: boolean } {
  const conflicts: Conflict[] = []
  const cards = { ...local.cards }
  for (const c of Object.values(remote.cards)) if (!cards[c.id] || (c.lastReview || '') > (cards[c.id].lastReview || '')) cards[c.id] = c

  const log = unionById(Object.fromEntries(local.log.map((l) => [l.id, l])), remote.log)
  const ev = unionById(local.evidence, remote.evidence)
  ev.conflicts.forEach((c) => conflicts.push({ kind: 'evidence', id: c.id, detail: 'the same observation was recorded differently on two copies; the first copy is kept' }))

  // Events: an introduction is a historical fact; keep the earliest.
  const events = { ...local.events }
  for (const e of remote.events) {
    const o = events[e.id]
    if (!o || e.at < o.at) events[e.id] = e
  }

  // Packets: union; for a (date, revision) pair the earliest committed one is canonical.
  const packets = { ...local.packets }
  for (const p of remote.packets) {
    const o = packets[p.packetId]
    if (!o) packets[p.packetId] = p
    else if (canonicalJson({ ...o, status: '' }) !== canonicalJson({ ...p, status: '' }) && p.createdAt < o.createdAt) {
      conflicts.push({ kind: 'packet', id: p.packetId, detail: 'two devices planned the same day; the earlier plan is kept' })
      packets[p.packetId] = p
    }
  }
  const byDate = new Map<string, Packet[]>()
  for (const p of Object.values(packets)) byDate.set(p.localDate, [...(byDate.get(p.localDate) ?? []), p])
  for (const ps of byDate.values()) {
    const top = ps.reduce((a, b) => (b.revision > a.revision || (b.revision === a.revision && b.createdAt < a.createdAt) ? b : a))
    for (const p of ps) packets[p.packetId] = { ...p, status: p === top ? 'active' : 'superseded' }
  }

  const slots = { ...local.slots }
  for (const x of remote.slots) {
    const o = slots[x.sessionId]
    if (!o) slots[x.sessionId] = x
    else if (STATUS_RANK[x.status] > STATUS_RANK[o.status] || (x.status === o.status && x.updated > o.updated)) slots[x.sessionId] = { ...o, ...x, request: o.request ?? x.request, published: o.published }
  }

  const receipts = { ...local.receipts }
  for (const r of remote.receipts) {
    const o = receipts[r.sessionId]
    if (!o || r.importedAt < o.importedAt) {
      if (o && o.digest !== r.digest) conflicts.push({ kind: 'receipt', id: r.sessionId, detail: 'two different results were imported for one session; the first is kept' })
      receipts[r.sessionId] = r
    } else if (o.digest !== r.digest) conflicts.push({ kind: 'receipt', id: r.sessionId, detail: 'two different results were imported for one session; the first is kept' })
  }

  const credits = { ...local.credits }
  for (const c of remote.credits) if (!credits[c.key] || CREDIT_RANK[c.status] > CREDIT_RANK[credits[c.key].status]) credits[c.key] = c

  const days = { ...local.days }
  for (const d of Object.values(remote.days)) if (!days[d.date] || d.updated > days[d.date].updated) days[d.date] = d

  const items = { ...local.items }
  for (const [id, susp] of Object.entries(remote.suspended)) if (items[id] && items[id].suspended !== susp) items[id] = { ...items[id], suspended: susp }

  const state: LearnerState = {
    ...local, items, cards, log: Object.values(log.merged).sort((a, b) => a.ts.localeCompare(b.ts)), days, evidence: ev.merged, events, packets, slots, receipts, credits,
  }
  const changed = canonicalJson(digestOf(state)) !== canonicalJson(digestOf(local))
  return { state, conflicts, changed }
}

const digestOf = (s: LearnerState) => ({
  cards: Object.keys(s.cards).length + Object.values(s.cards).map((c) => c.lastReview).sort().join(),
  log: s.log.length, ev: Object.keys(s.evidence).length, events: Object.keys(s.events).length, packets: Object.values(s.packets).map((p) => p.packetId + p.status).sort().join(),
  slots: Object.values(s.slots).map((x) => x.sessionId + x.status).sort().join(), receipts: Object.keys(s.receipts).length, credits: Object.values(s.credits).map((c) => c.key + c.status).sort().join(),
  days: Object.values(s.days).map((d) => d.updated).sort().join(), susp: Object.values(s.items).filter((i) => i.suspended).length,
})

export const HUB_README = `# Lattice — Language Hub

Each CSV here is one part of your shared progress. Lattice owns them: edit only \`items.csv\`
(the \`suspended\` column). Muse never edits these files; it writes only its session's response.json.

| Tab | Contents | Merge rule |
|---|---|---|
| items | every word and sentence, status | app rewrites; only suspended is read back |
| cards | flashcard schedule, two per item | newest last review wins |
| log | every flashcard answer | union by id |
| days | shadowing and listening time per day | newest update wins |
| learning_evidence | every observation (cards, drills, listening, Muse) | union by id; conflicts flagged |
| learning_events | introductions and other learning events | union; earliest introduction kept |
| learning_packets | each day's pinned plan (full JSON) | union; one canonical plan per day |
| agent | Muse voice sessions (request, result, status) | by session; status never goes back |
| session_receipts | which Muse results were imported | union; different digest = conflict |
| spoken_credit | flashcard reviews earned by speaking with Muse | union; applied wins |
| mastery_snapshot | derived view of each target, for reading only | rebuilt on every sync |
`
