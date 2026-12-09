// The app's local-first store. Everything lives in IndexedDB so the app works offline and opens
// instantly; the Language Hub (io/hub.ts) is the durable, shared copy. Every mutation that
// records learning is one atomic state change, persisted together.

import { useMemo, useSyncExternalStore } from 'react'
import { contentItems, CURRICULUM } from '../core/content'
import { evidenceId, introducedEvents, unionById } from '../core/evidence'
import { computeMastery, type Mastery } from '../core/mastery'
import type { ImportPlan } from '../core/museImport'
import { upgradeLegacyBonus } from '../core/packet'
import { cardRevision, deriveStatus, isDue, newCard, schedule } from '../core/srs'
import { deviceTimeZone, localDate } from '../core/time'
import {
  DIRECTIONS, type Card, type Evidence, type Grade, type LearnerState, type LearningEvent, type Packet, type ReviewLog, type SessionResponse, type SpokenCredit, type VoiceSlot,
} from '../core/types'
import { idbGet, idbSet } from '../io/idb'

export interface Settings {
  budgetMinutes: number
  slotsPerDay: number
  maintenanceSlot: boolean
  spokenCredit: 'off' | 'confirm' | 'auto'
  showScript: boolean
  showRomanOnFront: boolean
  autoplay: boolean
  /** Telugu voice (browser voiceURI); blank = the male voice. */
  voice: string
  /** IANA zone; blank = this device's. */
  timeZone: string
  /** The date the learner chose the 10-minute minimum day. */
  minimumDay: string
}

export interface AppState extends LearnerState {
  version: 3
  settings: Settings
  shadowReps: { date: string; reps: Record<string, number> }
  /** Lifetime shadowing reps per sentence on this device (orders free shadowing: least shadowed first). */
  shadowTotals: Record<string, number>
  dirty: boolean
  lastSync: string
  manifestRevision: number
  conflicts: { kind: string; id: string; detail: string; at: string }[]
}

export const DEFAULT_SETTINGS: Settings = {
  budgetMinutes: 90,
  slotsPerDay: 3,
  maintenanceSlot: true,
  spokenCredit: 'confirm',
  showScript: true,
  showRomanOnFront: true,
  autoplay: true,
  voice: '',
  timeZone: '',
  minimumDay: '',
}

const KEY = 'state-v3'

export function emptyState(): AppState {
  return {
    version: 3, items: {}, cards: {}, log: [], days: {}, evidence: {}, events: {}, packets: {}, slots: {}, receipts: {}, credits: {}, explore: [],
    settings: DEFAULT_SETTINGS, shadowReps: { date: '', reps: {} }, shadowTotals: {}, dirty: false, lastSync: '', manifestRevision: 0, conflicts: [],
  }
}

let state: AppState = emptyState()
const listeners = new Set<() => void>()
let idbOk = true

export const getState = () => state
export const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
export function useStore<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state))
}

export const timeZone = (s: AppState = state) => s.settings.timeZone || deviceTimeZone()
export const today = (now = Date.now(), s: AppState = state) => localDate(now, timeZone(s))

let persistTimer: ReturnType<typeof setTimeout> | null = null
async function persistNow() {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = null
  if (idbOk)
    try {
      await idbSet(KEY, state)
      return
    } catch (e) {
      console.warn('IndexedDB write failed:', e)
      idbOk = false
    }
}
export const flushStore = () => persistNow()
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => void persistNow())
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void persistNow())
}

function set(next: AppState, opts: { dirty?: boolean; now?: boolean } = {}) {
  state = { ...next, dirty: opts.dirty === false ? next.dirty : opts.dirty || next.dirty }
  if (opts.now) void persistNow()
  else if (!persistTimer) persistTimer = setTimeout(() => void persistNow(), 250)
  listeners.forEach((l) => l())
}

/** For tests and tools: replace the whole state. */
export function _setState(next: AppState) {
  state = next
  listeners.forEach((l) => l())
}

/** Loads the saved state, then the shipped lessons on top (progress attaches by item id). */
export async function initStore(): Promise<void> {
  let saved: Partial<AppState> | undefined
  try {
    saved = await idbGet<AppState>(KEY)
  } catch (e) {
    console.warn('IndexedDB unavailable:', e)
    idbOk = false
  }
  state = { ...emptyState(), ...saved, settings: { ...DEFAULT_SETTINGS, ...saved?.settings } } as AppState
  const up = upgradePackets(state.packets)
  if (up.changed) state = { ...state, packets: up.packets, dirty: true }
  applyContent()
  void navigator.storage?.persist?.().catch(() => undefined)
}

/** Content always comes from the repo; progress (cards, suspension) is kept by item id. */
export function applyContent() {
  const items = contentItems()
  for (const [id, it] of Object.entries(state.items)) {
    if (items[id]) items[id] = { ...items[id], suspended: it.suspended }
    else if (DIRECTIONS.some((d) => state.cards[`${id}:${d}`]?.state !== 'new')) items[id] = it
  }
  const cards = { ...state.cards }
  for (const it of Object.values(items)) {
    for (const d of DIRECTIONS) cards[`${it.id}:${d}`] ??= newCard(it.id, d)
    it.status = deriveStatus(it, DIRECTIONS.map((d) => cards[`${it.id}:${d}`]))
  }
  set({ ...state, items, cards })
}

// ── Mastery (memoized on the evidence, events and cards it depends on) ──────────────────

let memo: { key: unknown[]; m: Mastery } | null = null
export function masteryOf(s: AppState = state, now = Date.now()): Mastery {
  const minute = Math.floor(now / 60_000)
  const key = [s.evidence, s.events, s.cards, s.items, s.packets, s.explore, minute]
  if (memo && memo.key.every((k, i) => k === key[i])) return memo.m
  const m = computeMastery({ cur: CURRICULUM, evidence: Object.values(s.evidence), events: Object.values(s.events), cards: s.cards, items: s.items, packets: s.packets, explore: s.explore, asOf: now, timeZone: timeZone(s) })
  memo = { key, m }
  return m
}
export function useMastery(): Mastery {
  const s = useStore((x) => x)
  return useMemo(() => masteryOf(s), [s])
}

// ── Mutations ───────────────────────────────────────────────────────────────────────────

export function updateSettings(patch: Partial<Settings>) {
  set({ ...state, settings: { ...state.settings, ...patch } })
}

const withStatus = (s: AppState, cards: Record<string, Card>, itemIds: string[]) => {
  const items = { ...s.items }
  for (const id of itemIds) if (items[id]) items[id] = { ...items[id], status: deriveStatus(items[id], DIRECTIONS.map((d) => cards[`${id}:${d}`]).filter(Boolean)) }
  return items
}

/**
 * Answers a flashcard. A scheduled answer also becomes evidence for the card's headwords (word
 * cards) or grammar cells (sentence cards): self-graded, so it counts toward word metrics but
 * never toward a unit gate. Only the first answer of the day per card is a scored attempt.
 */
export function answerCard(cardId: string, grade: Grade, ms: number, now = Date.now()): Card {
  const before = state.cards[cardId]
  const after = schedule(before, grade, now)
  const cards = { ...state.cards, [cardId]: after }
  const ts = new Date(now).toISOString()
  const date = today(now)
  const firstToday = !state.log.some((l) => l.cardId === cardId && l.mode !== 'drill' && localDate(l.ts, timeZone()) === date)
  const entry: ReviewLog = { id: `${cardId}@${ts}`, ts, cardId, itemId: before.itemId, direction: before.direction, grade, stateBefore: before.state, intervalBefore: before.interval, intervalAfter: after.interval, ms, mode: 'srs' }
  const evidence = { ...state.evidence }
  const a = CURRICULUM.annotations[before.itemId]
  const targets = a ? (a.role === 'sentence' ? a.cellIds.filter((c) => !c.startsWith('te.case.destination')) : a.lexemeIds) : []
  // A card's very first answer is exposure (the learner just met it), not evidence of recall.
  if (before.reps > 0)
    for (const t of targets) {
      const e: Evidence = {
        id: evidenceId(`cards:${date}`, cardId, t, ts), sessionId: `cards:${date}`, promptId: cardId, targetId: t,
        skill: before.direction === 'recognize' ? 'recognition' : 'production', modality: before.direction === 'recognize' ? 'text' : 'speech',
        outcome: grade >= 2 ? 'correct' : 'incorrect', assistance: 'none', novel: false, errorTags: [], confidence: 'high', at: ts, source: 'card', trust: 'self', first: firstToday,
      }
      evidence[e.id] = e
    }
  set({ ...state, cards, items: withStatus(state, cards, [before.itemId]), log: [...state.log, entry], evidence }, { dirty: true })
  return after
}

/** Starts cards (new → learning, due now) and records the introduction of their headwords. */
export function startCards(itemIds: string[], explore = false, now = Date.now()) {
  const cards = { ...state.cards }
  const iso = new Date(now).toISOString()
  const events = { ...state.events }
  for (const id of itemIds) {
    if (!state.items[id]) continue
    for (const d of DIRECTIONS) {
      const c = cards[`${id}:${d}`] ?? newCard(id, d)
      if (c.state === 'new') cards[c.id] = { ...c, state: 'learning', step: 0, due: iso, lastReview: iso }
    }
    const a = CURRICULUM.annotations[id]
    if (a && a.role !== 'sentence') for (const e of introducedEvents(a.lexemeIds, iso, 'card', `cards:${today(now)}`)) events[e.id] ??= e
  }
  const exploreIds = explore ? [...new Set([...state.explore, ...itemIds])] : state.explore
  set({ ...state, cards, events, explore: exploreIds, items: withStatus(state, cards, itemIds) }, { dirty: true })
}

/** "I already know this": both cards about a month out. Self-reported, so no evidence is created. */
export function markKnown(itemIds: string[], now = Date.now()) {
  const cards = { ...state.cards }
  for (const id of itemIds)
    for (const d of DIRECTIONS) {
      const c = cards[`${id}:${d}`] ?? newCard(id, d)
      if (c.state === 'review' && c.interval >= 30) continue
      cards[c.id] = { ...c, state: 'review', step: 0, interval: 30, due: new Date(now + 30 * 86_400_000).toISOString(), lastReview: new Date(now).toISOString() }
    }
  set({ ...state, cards, items: withStatus(state, cards, itemIds) }, { dirty: true })
}

export function setSuspended(itemId: string, suspended: boolean) {
  const items = { ...state.items, [itemId]: { ...state.items[itemId], suspended } }
  set({ ...state, items: withStatus({ ...state, items }, state.cards, [itemId]) }, { dirty: true })
}

/** Drill, input or Muse evidence and events, committed together. */
export function recordLearning(evidence: Evidence[], events: LearningEvent[] = []) {
  const ev = unionById(state.evidence, evidence)
  const evs = { ...state.events }
  for (const e of events) if (!evs[e.id] || e.at < evs[e.id].at) evs[e.id] = e
  set({ ...state, evidence: ev.merged, events: evs }, { dirty: true, now: true })
}

export function addShadowRep(itemId: string, now = Date.now()) {
  const date = today(now)
  const reps = state.shadowReps.date === date ? { ...state.shadowReps.reps } : {}
  reps[itemId] = (reps[itemId] ?? 0) + 1
  const shadowTotals = { ...state.shadowTotals, [itemId]: (state.shadowTotals[itemId] ?? 0) + 1 }
  const d = state.days[date] ?? { date, shadow: 0, listenSeconds: 0, updated: '' }
  set({ ...state, shadowReps: { date, reps }, shadowTotals, days: { ...state.days, [date]: { ...d, shadow: d.shadow + 1, updated: new Date(now).toISOString() } } }, { dirty: true })
}

/** A rep of free shadowing: effort for the day, never toward the daily task or any progress count. */
export function addFreeShadowRep(itemId: string, now = Date.now()) {
  const date = today(now)
  const d = state.days[date] ?? { date, shadow: 0, listenSeconds: 0, updated: '' }
  const totals = { ...state.shadowTotals, [itemId]: (state.shadowTotals[itemId] ?? 0) + 1 }
  set({ ...state, shadowTotals: totals, days: { ...state.days, [date]: { ...d, freeShadow: (d.freeShadow ?? 0) + 1, updated: new Date(now).toISOString() } } }, { dirty: true })
}

export function addFreeShadowSeconds(sec: number, now = Date.now()) {
  if (sec < 1) return
  const date = today(now)
  const d = state.days[date] ?? { date, shadow: 0, listenSeconds: 0, updated: '' }
  set({ ...state, days: { ...state.days, [date]: { ...d, freeShadowSeconds: (d.freeShadowSeconds ?? 0) + Math.round(sec), updated: new Date(now).toISOString() } } }, { dirty: true })
}

export function addListenSeconds(sec: number, now = Date.now()) {
  const date = today(now)
  const d = state.days[date] ?? { date, shadow: 0, listenSeconds: 0, updated: '' }
  set({ ...state, days: { ...state.days, [date]: { ...d, listenSeconds: d.listenSeconds + Math.round(sec), updated: new Date(now).toISOString() } } }, { dirty: true })
}

/** Pins a packet; any other active packet for the same date is superseded. */
export function putPacket(p: Packet) {
  const packets = { ...state.packets }
  for (const x of Object.values(packets)) if (x.localDate === p.localDate && x.packetId !== p.packetId && x.status === 'active') packets[x.packetId] = { ...x, status: 'superseded' }
  packets[p.packetId] = p
  set({ ...state, packets }, { dirty: true, now: true })
}

export function putSlot(slot: VoiceSlot) {
  set({ ...state, slots: { ...state.slots, [slot.sessionId]: { ...slot, updated: new Date().toISOString() } } }, { dirty: true, now: true })
}

export function patchSlot(sessionId: string, patch: Partial<VoiceSlot>, dirty = true) {
  const x = state.slots[sessionId]
  if (!x) return
  set({ ...state, slots: { ...state.slots, [sessionId]: { ...x, ...patch, updated: new Date().toISOString() } } }, { dirty, now: true })
}

export function bumpManifest(): number {
  const revision = state.manifestRevision + 1
  set({ ...state, manifestRevision: revision })
  return revision
}

/**
 * Commits a Muse result in one step: evidence, introductions, review credits, receipt and slot
 * status. Spoken credits in "auto" mode are applied to the cards here too, exactly once.
 */
export function applyImport(slot: VoiceSlot, response: SessionResponse, plan: ImportPlan, now = Date.now()) {
  if (state.receipts[slot.sessionId]) return
  const ev = unionById(state.evidence, plan.evidence)
  const events = { ...state.events }
  for (const e of plan.events) if (!events[e.id] || e.at < events[e.id].at) events[e.id] = e
  const credits = { ...state.credits }
  for (const c of plan.credits) if (!credits[c.key]) credits[c.key] = c
  const iso = new Date(now).toISOString()
  let next: AppState = {
    ...state, evidence: ev.merged, events, credits,
    receipts: { ...state.receipts, [slot.sessionId]: { sessionId: slot.sessionId, digest: plan.digest, importedAt: iso, evidenceIds: plan.evidence.map((e) => e.id), stale: plan.stale, problems: [] } },
    slots: { ...state.slots, [slot.sessionId]: { ...slot, status: 'imported', response, importedAt: iso, problems: [], updated: iso } },
    conflicts: [...state.conflicts, ...ev.conflicts.map((c) => ({ kind: 'evidence', id: c.id, detail: 'an observation already existed with different content', at: iso }))],
  }
  next = applyCreditsTo(next, plan.credits.filter((c) => c.status === 'applied').map((c) => c.key), now)
  set(next, { dirty: true, now: true })
}

function applyCreditsTo(s: AppState, keys: string[], now: number): AppState {
  let cards = s.cards
  const credits = { ...s.credits }
  const log = [...s.log]
  const touched: string[] = []
  for (const key of keys) {
    const c = credits[key]
    if (!c) continue
    const card = cards[c.cardId]
    if (!card || cardRevision(card) !== c.cardRevision || !isDue(card, now) || log.some((l) => l.mode === 'muse' && l.id === `${c.cardId}@muse:${c.cardRevision}`)) {
      credits[key] = { ...c, status: 'skipped', reason: 'the card changed or is no longer due' }
      continue
    }
    const after = schedule(card, c.grade, now)
    cards = { ...cards, [c.cardId]: after }
    log.push({ id: `${c.cardId}@muse:${c.cardRevision}`, ts: new Date(now).toISOString(), cardId: c.cardId, itemId: card.itemId, direction: card.direction, grade: c.grade, stateBefore: card.state, intervalBefore: card.interval, intervalAfter: after.interval, ms: 0, mode: 'muse' })
    credits[key] = { ...c, status: 'applied' }
    touched.push(card.itemId)
  }
  return { ...s, cards, credits, log, items: withStatus(s, cards, touched) }
}

/** The learner's one tap in "confirm" mode: apply (or decline) pending spoken review credit. */
export function resolveCredits(keys: string[], apply: boolean, now = Date.now()) {
  if (apply) set(applyCreditsTo(state, keys, now), { dirty: true, now: true })
  else {
    const credits = { ...state.credits }
    for (const k of keys) if (credits[k]?.status === 'pending') credits[k] = { ...credits[k], status: 'declined' as SpokenCredit['status'] }
    set({ ...state, credits }, { dirty: true, now: true })
  }
}

export function noteConflicts(cs: { kind: string; id: string; detail: string }[]) {
  if (!cs.length) return
  const at = new Date().toISOString()
  const known = new Set(state.conflicts.map((c) => `${c.kind}:${c.id}`))
  const fresh = cs.filter((c) => !known.has(`${c.kind}:${c.id}`)).map((c) => ({ ...c, at }))
  if (fresh.length) set({ ...state, conflicts: [...state.conflicts, ...fresh] })
}

/** Upgrades plans saved by older versions (see upgradeLegacyBonus). */
function upgradePackets(packets: Record<string, Packet>) {
  const out = upgradeLegacyBonus(packets, CURRICULUM)
  return { packets: out, changed: Object.keys(out).some((id) => out[id] !== packets[id]) }
}

/** Takes in a merged learner state from the hub. */
export function applyMerged(merged: LearnerState, wroteBack: boolean) {
  const up = upgradePackets(merged.packets)
  set({ ...state, ...merged, packets: up.packets, dirty: up.changed || (wroteBack ? false : state.dirty), lastSync: new Date().toISOString() }, { dirty: false, now: true })
}

export function clearDirty() {
  set({ ...state, dirty: false, lastSync: new Date().toISOString() }, { dirty: false })
}

/** Everything, for a manual backup. */
export const exportJson = () => JSON.stringify({ exported: new Date().toISOString(), state }, null, 2)

/** Forget this device's progress (the hub keeps its copy). */
export function resetLocal() {
  state = { ...emptyState(), settings: state.settings }
  applyContent()
  void persistNow()
}
