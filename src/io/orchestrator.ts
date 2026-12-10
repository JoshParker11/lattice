// The daily loop. One run, never overlapping:
//   1. sync the Language Hub (merge remote → local)
//   2. read Muse results and import valid ones exactly once
//   3. pin today's packet (or reuse it; extend it if a gate passed early)
//   4. publish voice slots: prompt.md, the response.json stub (create-only), then CURRENT.json
//   5. refresh the weekly report and tutor handoff
//   6. write the hub back
// Local state is saved before every remote side effect, so a failure only delays publishing.

import { useEffect, useSyncExternalStore } from 'react'
import { CURRICULUM } from '../core/content'
import { planImport, parseResponseText, validateResponse } from '../core/museImport'
import { activePacket, ensurePacket } from '../core/packet'
import { reportsFor } from './reportFiles'
import { RULES_V3 } from '../core/rules'
import { compilePrompt, emptyResponse } from '../core/speakingV3'
import { addDays, localDate } from '../core/time'
import type { VoiceSlot } from '../core/types'
import { makeSlot, MANIFEST_PATH, manifest, RULES_PATH, slotsOn, slotsToCreate, staleSlots } from '../core/voiceSlots'
import { applyImport, applyMerged, bumpManifest, clearDirty, getState, masteryOf, noteConflicts, patchSlot, putPacket, putSlot, timeZone, today } from '../state/store'
import { LocalDrive, type DriveAdapter } from './drive'
import { HUB, HUB_README, merge, parse, serialize, TABS, tabPath, type Tab } from './hub'

export interface LoopStatus {
  state: 'idle' | 'working' | 'offline' | 'error'
  message: string
  lastRun: string
  lastImport: string
  location: string
  imported: number
}

let status: LoopStatus = { state: 'idle', message: '', lastRun: '', lastImport: '', location: '', imported: 0 }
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
  verified.clear()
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
/** Prompt files confirmed present during this app session. */
const verified = new Set<string>()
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
    const imported = await pollResults(now)
    ensureToday(now)
    markStale(now)
    await publish(now)
    await writeReports(now)
    await writeHub(now)
    setStatus({ state: 'idle', message: '', lastRun: new Date(now).toISOString(), ...(imported && { lastImport: new Date(now).toISOString(), imported: status.imported + imported }) })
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

/**
 * Reads response.json for every slot that may have a result. Valid final results are imported
 * once (a receipt makes re-reads no-ops); problems stay visible on the slot until fixed.
 */
async function pollResults(now: number): Promise<number> {
  const s = getState()
  const oldest = addDays(today(now), -7)
  const recent = addDays(today(now), -2)
  // Imported slots are re-read for two days, so a result edited after import is caught (not re-applied).
  const waiting = Object.values(s.slots).filter((x) => x.studyDate >= oldest && (['ready', 'stale', 'received', 'needs_attention'].includes(x.status) || (x.status === 'imported' && x.studyDate >= recent)))
  let imported = 0
  for (const slot of waiting) {
    let text: string | null
    try {
      text = await drive.read(slot.responsePath)
    } catch (e) {
      patchSlot(slot.sessionId, { problems: [`couldn't read response.json: ${(e as Error).message}`], lastChecked: new Date(now).toISOString() }, false)
      continue
    }
    if (text === null) {
      // The file is gone (folder moved or cleaned): republish an unused slot. A finished session is never re-offered.
      if (slot.status === 'ready' || slot.status === 'preparing') patchSlot(slot.sessionId, { problems: [], published: { prompt: false, response: false } }, false)
      continue
    }
    if ((await importText(slot, text, now)) === 'imported') imported++
  }
  return imported
}

export type ImportOutcome = 'imported' | 'empty' | 'problems' | 'duplicate' | 'conflict'

/** Shared by Drive polling and the paste fallback: identical validation either way. */
export async function importText(slot: VoiceSlot, text: string, now = Date.now()): Promise<ImportOutcome> {
  const checked = new Date(now).toISOString()
  const parsed = parseResponseText(text)
  if (parsed.error) {
    patchSlot(slot.sessionId, { status: 'needs_attention', problems: [parsed.error], lastChecked: checked }, false)
    return 'problems'
  }
  const v = validateResponse(slot, parsed.value)
  if (v.empty) {
    patchSlot(slot.sessionId, { lastChecked: checked, problems: v.problems }, false)
    return 'empty'
  }
  if (!v.ready || !v.response) {
    patchSlot(slot.sessionId, { status: 'needs_attention', problems: v.problems, lastChecked: checked }, false)
    return 'problems'
  }
  const s = getState()
  const plan = await planImport(slot, v.response, { cards: s.cards, now, timeZone: timeZone(s), creditMode: s.settings.spokenCredit })
  const receipt = s.receipts[slot.sessionId]
  if (receipt) {
    if (receipt.digest === plan.digest) {
      if (slot.problems.length) patchSlot(slot.sessionId, { problems: [], lastChecked: checked }, false)
      return 'duplicate'
    }
    const msg = 'This result changed after it was imported. The first version was kept; the change was not applied.'
    if (slot.problems[0] !== msg) patchSlot(slot.sessionId, { problems: [msg], lastChecked: checked })
    return 'conflict'
  }
  if (slot.status === 'cancelled') return 'problems'
  applyImport(slot, v.response, plan, now)
  return 'imported'
}

function markStale(now: number) {
  for (const id of staleSlots(getState(), today(now))) patchSlot(id, { status: 'stale' })
}

async function publish(now: number) {
  await writeIfChanged(RULES_PATH, RULES_V3)
  const s0 = getState()
  const p = activePacket(s0, today(now))
  if (!p) return
  const m = masteryOf(s0, now)
  const snapshotRevision = `learner-rev-${Object.keys(s0.evidence).length}-${s0.log.length}`
  for (const spec of slotsToCreate(s0, p, s0.settings)) {
    const slot = await makeSlot({ cur: CURRICULUM, state: getState(), mastery: m, packet: p, spec, sessionId: crypto.randomUUID(), now, snapshotRevision })
    putSlot(slot)
  }
  const s = getState()
  const live = [...slotsOn(s, p.localDate), ...slotsOn(s, addDays(p.localDate, 1), true)]
  // Once per app session, make sure unused slots' prompts still exist (a cleaned or moved folder).
  for (const x of live.filter((y) => y.published.prompt && y.status === 'ready' && !verified.has(y.promptPath))) {
    if ((await drive.read(x.promptPath)) === null) patchSlot(x.sessionId, { published: { ...x.published, prompt: false } }, false)
    verified.add(x.promptPath)
  }
  const pending = [...slotsOn(getState(), p.localDate), ...slotsOn(getState(), addDays(p.localDate, 1), true)].filter((x) => !x.published.prompt || !x.published.response)
  for (const slot of pending) {
    if (!slot.published.prompt) {
      await drive.write(slot.promptPath, compilePrompt(slot.request, slot.contractHash, RULES_V3))
      patchSlot(slot.sessionId, { published: { ...getState().slots[slot.sessionId].published, prompt: true } })
    }
    if (!getState().slots[slot.sessionId].published.response) {
      // Create-only: never overwrite a stub Muse may already have filled.
      await drive.write(slot.responsePath, JSON.stringify(emptyResponse(slot.request, slot.contractHash), null, 2) + '\n', { ifAbsent: true })
      patchSlot(slot.sessionId, { published: { prompt: true, response: true }, status: slot.status === 'preparing' ? 'ready' : slot.status, problems: [] })
    }
  }
  const after = getState()
  const mf = manifest(after, p, timeZone(after), after.manifestRevision, now, snapshotRevision)
  const key = JSON.stringify({ ...mf, revision: 0, publishedAt: '', snapshotRevision: '' })
  if (written.get(`${MANIFEST_PATH}#key`) !== key) {
    const revision = bumpManifest()
    await drive.write(MANIFEST_PATH, JSON.stringify({ ...mf, revision }, null, 2) + '\n')
    written.set(`${MANIFEST_PATH}#key`, key)
    await writeIfChanged('Speaking/TODAY.md', todayMd(mf.slots, p.localDate))
  }
}

function todayMd(slots: ReturnType<typeof manifest>['slots'], date: string) {
  return [
    `# Telugu sessions for ${date}`,
    '',
    'For Muse: pick the first slot whose response.json still says `"status": "empty"`. Read its prompt.md fully, then talk.',
    '',
    ...slots.map((x) => `- Slot ${x.sequence} (${x.kind}${x.studyDate !== date ? `, for ${x.studyDate}` : ''}): ${x.promptPath} → ${x.responsePath}`),
    '',
  ].join('\n')
}

async function writeReports(now: number) {
  for (const [path, text] of reportsFor(CURRICULUM, getState(), now, timeZone())) await writeIfChanged(path, text)
}

/** For the Speak page: the slots worth showing (today's, tomorrow's maintenance, and unresolved recent ones). */
export function visibleSlots(now = Date.now()): VoiceSlot[] {
  const s = getState()
  const t = today(now)
  return Object.values(s.slots)
    .filter((x) => x.studyDate >= addDays(t, -2) && x.status !== 'cancelled')
    .sort((a, b) => Number(a.kind === 'maintenance') - Number(b.kind === 'maintenance') || b.studyDate.localeCompare(a.studyDate) || a.sequence - b.sequence)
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
