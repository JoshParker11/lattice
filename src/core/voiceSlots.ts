// Voice slots: a short queue of precreated Muse sessions, so the learner can talk to
// Muse several times a day without reopening Lattice. Each slot has its own frozen contract and
// probe set; Muse finds them through Speaking/CURRENT.json.

import type { Mastery } from './mastery'
import { buildRequest, contractHash } from './speakingV3'
import { addDays } from './time'
import type { Curriculum, DiscoveryManifest, LearnerState, Packet, SessionKind, VoiceSlot } from './types'

export const MAX_SLOTS_PER_DAY = 6
export const MANIFEST_PATH = 'Speaking/CURRENT.json'
export const RULES_PATH = 'Speaking/RULES-v3.md'
const USED = new Set(['received', 'needs_attention', 'imported'])

export interface SlotSettings {
  slotsPerDay: number
  maintenanceSlot: boolean
}

export interface SlotSpec {
  kind: SessionKind
  sequence: number
  studyDate: string
}

export const slotsOn = (s: LearnerState, date: string, maintenance = false) =>
  Object.values(s.slots)
    .filter((x) => x.studyDate === date && (x.kind === 'maintenance') === maintenance && x.status !== 'cancelled')
    .sort((a, b) => a.sequence - b.sequence)

/** Which slots to create now: fill today to the configured count; one more if all are used; tomorrow's maintenance slot. */
export function slotsToCreate(s: LearnerState, p: Packet, cfg: SlotSettings): SlotSpec[] {
  const out: SlotSpec[] = []
  const today = slotsOn(s, p.localDate)
  const want = Math.min(Math.max(1, cfg.slotsPerDay), MAX_SLOTS_PER_DAY)
  let next = (today.at(-1)?.sequence ?? 0) + 1
  for (let n = today.length; n < want; n++) out.push({ kind: next === 1 ? 'daily-guided' : 'flexible', sequence: next++, studyDate: p.localDate })
  if (today.length >= want && today.every((x) => USED.has(x.status)) && today.length < MAX_SLOTS_PER_DAY) out.push({ kind: 'flexible', sequence: next, studyDate: p.localDate })
  const tomorrow = addDays(p.localDate, 1)
  if (cfg.maintenanceSlot && !slotsOn(s, tomorrow, true).length) out.push({ kind: 'maintenance', sequence: 1, studyDate: tomorrow })
  return out
}

export const slotFolder = (p: Packet, spec: SlotSpec, sessionId: string) =>
  spec.kind === 'maintenance' ? `Speaking/packets/${p.packetId}/maintenance-${spec.studyDate}-${sessionId.slice(0, 8)}` : `Speaking/packets/${p.packetId}/slots/${spec.sequence}-${sessionId.slice(0, 8)}`

export async function makeSlot(o: {
  cur: Curriculum
  state: LearnerState
  mastery: Mastery
  packet: Packet
  spec: SlotSpec
  sessionId: string
  now: number
  snapshotRevision: string
}): Promise<VoiceSlot> {
  const { state: s, packet: p, spec } = o
  const sameDay = Object.values(s.slots).filter((x) => x.studyDate === spec.studyDate || x.packetId === p.packetId)
  const folder = slotFolder(p, spec, o.sessionId)
  const request = buildRequest({
    cur: o.cur, state: s, mastery: o.mastery, packet: p, kind: spec.kind, sequence: spec.sequence, sessionId: o.sessionId, studyDate: spec.studyDate, now: o.now,
    usedProbeRefs: new Set(sameDay.flatMap((x) => x.request.probes.map((q) => q.ref))),
    priorSlots: slotsOn(s, spec.studyDate, spec.kind === 'maintenance').filter((x) => x.sequence < spec.sequence).map((x) => ({ sessionId: x.sessionId, responsePath: x.responsePath })),
    snapshotRevision: o.snapshotRevision,
  })
  const iso = new Date(o.now).toISOString()
  return {
    sessionId: o.sessionId, packetId: p.packetId, sequence: spec.sequence, kind: spec.kind, studyDate: spec.studyDate, createdAt: iso,
    folder, promptPath: `${folder}/prompt.md`, responsePath: `${folder}/response.json`, status: 'preparing', contractHash: await contractHash(request),
    request, published: { prompt: false, response: false }, problems: [], lastChecked: '', importedAt: '', response: null, updated: iso,
  }
}

/** Slots past their study date that Muse never used become stale (still imported if a result arrives). */
export function staleSlots(s: LearnerState, today: string): string[] {
  return Object.values(s.slots).filter((x) => x.studyDate < today && (x.status === 'ready' || x.status === 'preparing')).map((x) => x.sessionId)
}

export function manifest(s: LearnerState, p: Packet, timeZone: string, revision: number, now: number, snapshotRevision: string): DiscoveryManifest {
  const listed = [...slotsOn(s, p.localDate), ...slotsOn(s, addDays(p.localDate, 1), true)].filter((x) => x.published.prompt && x.published.response)
  return {
    lattice: 'voice-discovery/1',
    revision,
    packetId: p.packetId,
    studyDate: p.localDate,
    timeZone,
    publishedAt: new Date(now).toISOString(),
    snapshotRevision,
    rules: RULES_PATH,
    slots: listed.map((x) => ({
      sessionId: x.sessionId, sequence: x.sequence, kind: x.kind, studyDate: x.studyDate, promptPath: x.promptPath, responsePath: x.responsePath,
      status: x.status, teachingAllowed: x.request.automation.teachingAllowed,
    })),
  }
}
