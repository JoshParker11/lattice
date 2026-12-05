// The game save: the small part of the game that can't be derived from Lattice's cards and logs.
// Kept in IndexedDB, backed up to Drive as Lattice/Game/save.json, merged on every sync.
//
// Everything in it merges without losing progress when two devices played offline:
//   ledger  resource earnings and spendings, one entry per id; for the same id the larger
//           count wins (shadowing reps per sentence per day only ever go up)
//   peaks   best tree stage ever reached: the larger wins
//   flags   one-off facts ("read the Lesson 1 book", "dock repaired"): union, earliest time kept
//   prefs   small preferences: the newer `updated` wins

import { readJsonFile, writeJsonFile } from '../lib/drive'
import { idbGet, idbSet } from '../lib/idb'
import { useSyncExternalStore } from 'react'

export type Resource = 'timber'

export interface LedgerEntry {
  ts: string
  res: Resource
  /** Positive = earned, negative = spent. */
  amount: number
  /** Why: "shadow", or what it was spent on ("dock:<island>"). */
  reason: string
  /** For shadowing: reps done that day on that sentence (amount is these, capped). */
  reps?: number
}

export interface GameSave {
  v: 1
  ledger: Record<string, LedgerEntry>
  peaks: Record<string, number>
  flags: Record<string, string>
  prefs: { island: string; updated: string }
}

export const SHADOW_PAID_REPS = 10
const IDB_KEY = 'game'
const DRIVE_TAG = 'game-save'

export function emptySave(): GameSave {
  return { v: 1, ledger: {}, peaks: {}, flags: {}, prefs: { island: 'home', updated: '' } }
}

/** Merge two saves (see the rules at the top of the file). Pure; neither input is changed. */
export function mergeSaves(a: GameSave, b: GameSave): GameSave {
  const ledger = { ...a.ledger }
  for (const [id, e] of Object.entries(b.ledger)) {
    const mine = ledger[id]
    if (!mine || (e.reps ?? 0) > (mine.reps ?? 0) || Math.abs(e.amount) > Math.abs(mine.amount)) ledger[id] = e
  }
  const peaks = { ...a.peaks }
  for (const [k, v] of Object.entries(b.peaks)) peaks[k] = Math.max(peaks[k] ?? 0, v)
  const flags = { ...a.flags }
  for (const [k, ts] of Object.entries(b.flags)) if (!flags[k] || ts < flags[k]) flags[k] = ts
  const prefs = b.prefs.updated > a.prefs.updated ? b.prefs : a.prefs
  return { v: 1, ledger, peaks, flags, prefs }
}

export const balance = (s: GameSave, res: Resource) => Object.values(s.ledger).reduce((n, e) => (e.res === res ? n + e.amount : n), 0)

const dayKey = (now: number) => {
  const d = new Date(now)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** One shadowing rep on a sentence: +1 timber, up to SHADOW_PAID_REPS per sentence per day. Returns timber earned (0 or 1). */
export function addShadowRep(s: GameSave, itemId: string, now = Date.now()): [GameSave, number] {
  const id = `shadow:${dayKey(now)}:${itemId}`
  const prev = s.ledger[id]
  const reps = (prev?.reps ?? 0) + 1
  const amount = Math.min(reps, SHADOW_PAID_REPS)
  const entry: LedgerEntry = { ts: new Date(now).toISOString(), res: 'timber', amount, reason: 'shadow', reps }
  return [{ ...s, ledger: { ...s.ledger, [id]: entry } }, amount - (prev?.amount ?? 0)]
}

/** Spends a resource once per `id` (e.g. "dock:<island>"). False if there isn't enough, or it was already bought. */
export function spend(s: GameSave, id: string, res: Resource, cost: number, now = Date.now()): [GameSave, boolean] {
  if (s.ledger[`spend:${id}`] || balance(s, res) < cost) return [s, false]
  const entry: LedgerEntry = { ts: new Date(now).toISOString(), res, amount: -cost, reason: id }
  return [{ ...s, ledger: { ...s.ledger, [`spend:${id}`]: entry } }, true]
}

export const setFlag = (s: GameSave, flag: string, now = Date.now()): GameSave =>
  s.flags[flag] ? s : { ...s, flags: { ...s.flags, [flag]: new Date(now).toISOString() } }

/** Raises stored peaks to the given live stages (never lowers them). */
export function notePeaks(s: GameSave, live: Record<string, number>): GameSave {
  let changed = false
  const peaks = { ...s.peaks }
  for (const [k, v] of Object.entries(live)) {
    if (v > (peaks[k] ?? 0)) {
      peaks[k] = v
      changed = true
    }
  }
  return changed ? { ...s, peaks } : s
}

// ── The live save: in memory, persisted to IndexedDB, backed up to Drive ────

let save = emptySave()
let dirty = false
const listeners = new Set<() => void>()

export async function initGameSave() {
  try {
    const stored = await idbGet<GameSave>(IDB_KEY)
    if (stored?.v === 1) save = mergeSaves(emptySave(), stored)
  } catch (e) {
    console.warn('Could not load the game save:', e)
  }
  listeners.forEach((l) => l())
}

export const getSave = () => save

/** Applies a change to the save and persists it. */
export function updateSave(fn: (s: GameSave) => GameSave) {
  const next = fn(save)
  if (next === save) return
  save = next
  dirty = true
  void idbSet(IDB_KEY, save).catch((e) => console.warn('Could not store the game save:', e))
  listeners.forEach((l) => l())
}

export function useSave<T>(selector: (s: GameSave) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => selector(save),
  )
}

/** Pull Drive's copy, merge, push the result. Called after each sheet sync; failures never block it. */
export async function syncGameSave() {
  const remote = await readJsonFile<GameSave>(DRIVE_TAG)
  const merged = remote?.v === 1 ? mergeSaves(save, remote) : save
  const changedHere = merged !== save
  if (changedHere) {
    save = merged
    await idbSet(IDB_KEY, save)
    listeners.forEach((l) => l())
  }
  if (dirty || !remote || JSON.stringify(remote) !== JSON.stringify(merged)) {
    await writeJsonFile('game', 'save.json', DRIVE_TAG, merged)
  }
  dirty = false
}

/** For tests. */
export function _setSave(s: GameSave) {
  save = s
}
