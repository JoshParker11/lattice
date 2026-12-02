import { useEffect, useSyncExternalStore } from 'react'
import { AuthExpiredError, useAuth } from './google'
import { sync } from './sheets'
import { useStore } from './store'

interface SyncStatus {
  state: 'idle' | 'syncing' | 'error'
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
    setStatus({ state: 'idle', error: '' })
  } catch (e) {
    setStatus({ state: 'error', error: e instanceof AuthExpiredError ? e.message : `Sync failed: ${(e as Error).message}` })
  }
}

/** Syncs right after sign-in, then a minute after any local change. */
export function useAutoSync() {
  const { status: authStatus } = useAuth()
  const dirty = useStore((s) => s.dirty)
  const signedIn = authStatus === 'signed-in'

  useEffect(() => {
    if (signedIn) void syncNow()
  }, [signedIn])

  useEffect(() => {
    if (!signedIn || !dirty) return
    const t = setTimeout(() => void syncNow(), 60_000)
    return () => clearTimeout(t)
  }, [signedIn, dirty])
}
