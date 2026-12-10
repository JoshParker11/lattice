// The daily loop. One run, never overlapping:
//   1. sync the Language Hub (merge remote → local)
//   2. pin today's packet (or reuse it; extend it if a gate passed early)
//   3. refresh the weekly report and tutor handoff
//   4. write the hub back
// Local state is saved before every remote side effect, so a failure only delays syncing.

import { useEffect, useSyncExternalStore } from 'react'
import { CURRICULUM } from '../core/content'
import { activePacket, ensurePacket } from '../core/packet'
import { reportsFor } from './reportFiles'
import { localDate } from '../core/time'
import { applyMerged, clearDirty, getState, masteryOf, noteConflicts, putPacket, timeZone, today } from '../state/store'
import { LocalDrive, type DriveAdapter } from './drive'
import { HUB, HUB_README, merge, parse, serialize, TABS, tabPath, type Tab } from './hub'

export interface LoopStatus {
  state: 'idle' | 'working' | 'offline' | 'error'
  message: string
  lastRun: string
  location: string
}

let status: LoopStatus = { state: 'idle', message: '', lastRun: '', location: '' }
const listeners = new Set<() => void>()
const setStatus = (patch: Partial<LoopStatus>) => {
  status = { ...status, ...patch }
  listeners.forEach((l) => l())
}
export const useLoopStatus = () =>
  useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )

let drive: DriveAdapter = new LocalDrive()
export const setDrive = (d: DriveAdapter) => {
  drive = d
  written.clear()
}
export const getDrive = () => drive

const DEVICE = (() => {
  try {
    const k = 'lattice.device'
    const v = localStorage.getItem(k) ?? crypto.randomUUID()
    localStorage.setItem(k, v)
    return v
  } catch {
    return crypto.randomUUID()
  }
})()

/** Last text written per path, so unchanged files aren't rewritten. */
const written = new Map<string, string>()
async function writeIfChanged(path: string, text: string) {
  if (written.get(path) === text) return
  await drive.write(path, text)
  written.set(path, text)
}

/** How long to wait before retrying when another device holds the sync lock. */
export const LOCK_RETRY_MS = 15_000
let lockRetry: ReturnType<typeof setTimeout> | null = null

let running: Promise<void> | null = null
let again = false

/** Runs the loop now (or once more right after the current run). */
export function reconcile(trigger = 'manual', now?: number): Promise<void> {
  if (running) {
    again = true
    return running
  }
  running = (async () => {
    do {
      again = false
      await runOnce(trigger, now ?? Date.now())
    } while (again)
  })().finally(() => {
    running = null
  })
  return running
}

async function runOnce(trigger: string, now: number) {
  setStatus({ state: 'working', message: trigger === 'startup' ? 'Getting today ready…' : 'Syncing…' })
  // Today's plan is made after reading the shared files, so it reflects work done on other devices.
  // Offline (or if the sync fails) it's planned from this device's data, so study can continue.
  let online = false
  try {
    online = await drive.available()
  } catch {
    online = false
  }
  if (!online) {
    const message =
      drive.kind === 'google'
        ? 'Not connected to Google Drive. Study continues on this device; connect to sync and publish Muse sessions.'
        : 'Working offline: the data folder is unavailable. Study continues; Muse sessions will be published when it is back.'
    ensureToday(now)
    setStatus({ state: 'offline', message, location: drive.location(), lastRun: new Date(now).toISOString() })
    return
  }
  setStatus({ location: drive.location() })
  if (!(await drive.lock('lattice', DEVICE, 60_000))) {
    // Another device or window is mid-sync: don't plan from this copy, which may be out of date.
    // Try again shortly; once it finishes, this one reads its work (and its plan for today).
    setStatus({ state: 'idle', message: 'Another Lattice window is syncing; this one will catch up.', lastRun: new Date(now).toISOString() })
    if (!lockRetry) lockRetry = setTimeout(() => {
      lockRetry = null
      void reconcile('retry')
    }, LOCK_RETRY_MS)
    return
  }
  try {
    await syncHub()
    ensureToday(now)
    await writeReports(now)
    await writeHub(now)
    setStatus({ state: 'idle', message: '', lastRun: new Date(now).toISOString() })
  } catch (e) {
    console.warn('Lattice loop:', e)
    ensureToday(now)
    setStatus({ state: 'error', message: (e as Error).message, lastRun: new Date(now).toISOString() })
  } finally {
    await drive.unlock('lattice', DEVICE)
  }
}

/** Pins today's packet locally (works offline). */
export function ensureToday(now = Date.now()) {
  const s = getState()
  const m = masteryOf(s, now)
  const r = ensurePacket({ cur: CURRICULUM, state: s, mastery: m, now, timeZone: timeZone(s), budgetMinutes: s.settings.minimumDay === today(now) ? 10 : s.settings.budgetMinutes })
  if (r.created) putPacket(r.packet)
  return r.packet
}

/**
 * Gets today's plan without planning from stale data: syncs first, then plans. While a sync is
 * running or waiting its turn behind another device, it keeps waiting (up to `maxWaitMs`); offline
 * or after an error the loop plans from this device's data, so study can always go on.
 */
export function requestToday(maxWaitMs = 60_000, checkMs = 5_000) {
  const date = today()
  if (activePacket(getState(), date)) return
  void reconcile('new day')
  const started = Date.now()
  const check = () => {
    if (activePacket(getState(), date)) return
    if (Date.now() - started >= maxWaitMs) ensureToday()
    else setTimeout(check, checkMs)
  }
  setTimeout(check, checkMs)
}

/** Re-plans today with the current settings (explicit replan: a new revision). */
export function replanToday(now = Date.now()) {
  const s = getState()
  const r = ensurePacket({ cur: CURRICULUM, state: s, mastery: masteryOf(s, now), now, timeZone: timeZone(s), budgetMinutes: s.settings.minimumDay === today(now) ? 10 : s.settings.budgetMinutes, replan: true })
  putPacket(r.packet)
  void reconcile('replan')
}

async function syncHub() {
  const texts = await Promise.all(TABS.map((t) => drive.read(tabPath(t))))
  const tabs = Object.fromEntries(TABS.map((t, i) => [t, texts[i]])) as Record<Tab, string | null>
  TABS.forEach((t, i) => texts[i] !== null && written.set(tabPath(t), texts[i]!))
  const { state, conflicts } = merge(getState(), parse(tabs))
  noteConflicts(conflicts)
  applyMerged(state, false)
}

async function writeHub(now: number) {
  const s = getState()
  const m = masteryOf(s, now)
  const rows = Object.values(m.targets)
    .filter((t) => CURRICULUM.cells[t.id] || CURRICULUM.lexemes[t.id])
    .map((t) => ({ targetId: t.id, label: CURRICULUM.cells[t.id]?.label ?? CURRICULUM.lexemes[t.id]?.rom, stage: t.stage, recognition: t.rec.level, production: t.prod.level, transfer: `${t.transfer.correct}/${t.transfer.n}`, fragile: t.fragile, nextDue: t.schedule.due ?? '' }))
  const tabs = serialize(s, { mastery: rows })
  for (const t of TABS) await writeIfChanged(tabPath(t), tabs[t])
  await writeIfChanged(`${HUB}/README.md`, HUB_README)
  clearDirty()
}

async function writeReports(now: number) {
  for (const [path, text] of reportsFor(CURRICULUM, getState(), now, timeZone())) await writeIfChanged(path, text)
}

/** Runs the loop on launch, on return to the tab, on a foreground timer, and after local changes. */
export function useLoop(fast: boolean) {
  useEffect(() => {
    void reconcile('startup')
    const onVis = () => document.visibilityState === 'visible' && void reconcile('foreground')
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  useEffect(() => {
    let lastDate = localDate(Date.now(), timeZone())
    const t = setInterval(() => {
      if (document.visibilityState !== 'visible') return
      const d = localDate(Date.now(), timeZone())
      if (d !== lastDate || fast || getState().dirty) void reconcile(d !== lastDate ? 'rollover' : 'timer')
      lastDate = d
    }, fast ? 20_000 : 60_000)
    return () => clearInterval(t)
  }, [fast])
}
