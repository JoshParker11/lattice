import { useEffect, useSyncExternalStore } from 'react'
import { syncGameSave } from '../game/save'
import { AuthExpiredError, useAuth } from './google'
import { createSpreadsheet, NoSheetError, sync } from './sheets'
import { pollSpeaking } from './speakingDrive'
import { useStore } from './store'

interface SyncStatus {
  /** needs-sheet: signed in, but your Drive has no Lattice sheet yet. */
  state: 'idle' | 'syncing' | 'error' | 'needs-sheet'
  error: string
}

let status: SyncStatus = { state: 'idle', error: '' }
const listeners = new Set<() => void>()
const setStatus = (s: SyncStatus) => {
  status = s
  listeners.forEach((l) => l())
}

export function useSyncStatus() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => status,
  )
}

export async function syncNow() {
  setStatus({ state: 'syncing', error: '' })
  try {
    await sync()
    try {
      // Speaking responses the agent wrote since the last sync; scoring them changes the state,
      // which the next sync writes back.
      await pollSpeaking()
    } catch (e) {
      console.warn('Reading speaking responses failed:', e)
    }
    try {
      await syncGameSave()
    } catch (e) {
      // The study data synced; the game save backup can wait for the next sync.
      console.warn('Game save backup to Drive failed:', e)
    }
    setStatus({ state: 'idle', error: '' })
  } catch (e) {
    if (e instanceof NoSheetError) setStatus({ state: 'needs-sheet', error: '' })
    else setStatus({ state: 'error', error: e instanceof AuthExpiredError ? e.message : `Sync failed: ${(e as Error).message}` })
  }
}

/** First-time setup: make the shared sheet, then fill it with what's on this device. */
export async function createSheetAndSync() {
  setStatus({ state: 'syncing', error: '' })
  try {
    await createSpreadsheet()
  } catch (e) {
    setStatus({ state: 'error', error: `Couldn't create the sheet: ${(e as Error).message}` })
    return
  }
  await syncNow()
}

/** Syncs right after sign-in, then a minute after any local change. */
export function useAutoSync() {
  const { status: authStatus } = useAuth()
  const dirty = useStore((s) => s.dirty)
  const signedIn = authStatus === 'signed-in'
  const sheetReady = useSyncStatus().state !== 'needs-sheet'

  useEffect(() => {
    if (signedIn) void syncNow()
  }, [signedIn])

  useEffect(() => {
    if (!signedIn || !dirty || !sheetReady) return
    const t = setTimeout(() => void syncNow(), 60_000)
    return () => clearTimeout(t)
  }, [signedIn, dirty, sheetReady])
}
