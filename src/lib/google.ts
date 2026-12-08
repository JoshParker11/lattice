// Google sign-in via Google Identity Services (OAuth 2.0 token model).
//
// Security notes:
// - Scope is `drive.file`: the app can only see and edit spreadsheets it
//   created (or that you explicitly open with it). It cannot read the rest of
//   your Drive or any other Google data.
// - There is no client secret in this app — a browser app can't keep one. The
//   client ID is public by design; Google only issues tokens to the origins
//   you list on it (localhost and joshparker11.github.io).
// - The access token is kept in memory only (never localStorage), expires
//   after ~1 hour, and is revoked when you sign out.

import { useSyncExternalStore } from 'react'
import { GOOGLE_CLIENT_ID } from '../config'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GIS_SRC = 'https://accounts.google.com/gsi/client'
const WAS_CONNECTED = 'lattice:google-connected'

interface TokenResponse {
  access_token?: string
  expires_in?: number
  error?: string
  error_description?: string
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void
}

interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(cfg: {
        client_id: string
        scope: string
        callback: (r: TokenResponse) => void
        error_callback?: (e: { type: string; message?: string }) => void
      }): TokenClient
      revoke(token: string, done?: () => void): void
    }
  }
}

declare global {
  interface Window {
    google?: Gis
  }
}

export type AuthStatus = 'signed-out' | 'signing-in' | 'signed-in'
interface AuthState {
  status: AuthStatus
  error: string
  /** True if you connected before; the app offers a one-click reconnect. */
  wasConnected: boolean
}

let auth: AuthState = {
  status: 'signed-out',
  error: '',
  wasConnected: localStorage.getItem(WAS_CONNECTED) === '1',
}
let token: { value: string; expires: number } | null = null
const listeners = new Set<() => void>()

function setAuth(patch: Partial<AuthState>) {
  auth = { ...auth, ...patch }
  listeners.forEach((l) => l())
}

export function useAuth(): AuthState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => auth,
  )
}

export function getClientId(): string {
  return (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || GOOGLE_CLIENT_ID
}

let gisPromise: Promise<Gis> | null = null
function loadGis(): Promise<Gis> {
  if (window.google?.accounts) return Promise.resolve(window.google)
  gisPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = GIS_SRC
    s.async = true
    s.onload = () => (window.google ? resolve(window.google) : reject(new Error('Google sign-in failed to load')))
    s.onerror = () => {
      gisPromise = null
      reject(new Error('Could not reach Google sign-in. Check your connection.'))
    }
    document.head.appendChild(s)
  })
  return gisPromise
}

/** Opens Google's consent popup. Must be called from a click handler. */
export async function signIn(): Promise<void> {
  const clientId = getClientId()
  if (!clientId) {
    setAuth({ error: 'Google sign-in is not set up yet: GOOGLE_CLIENT_ID in src/config.ts is empty.' })
    return
  }
  setAuth({ status: 'signing-in', error: '' })
  try {
    const gis = await loadGis()
    await new Promise<void>((resolve, reject) => {
      const client = gis.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: SCOPE,
        callback: (r) => {
          if (r.error || !r.access_token) return reject(new Error(r.error_description || r.error || 'Sign-in failed'))
          token = { value: r.access_token, expires: Date.now() + ((r.expires_in ?? 3600) - 60) * 1000 }
          resolve()
        },
        error_callback: (e) =>
          reject(new Error(e.type === 'popup_closed' ? 'Sign-in window was closed.' : e.message || e.type)),
      })
      client.requestAccessToken({ prompt: '' })
    })
    localStorage.setItem(WAS_CONNECTED, '1')
    setAuth({ status: 'signed-in', wasConnected: true })
  } catch (e) {
    setAuth({ status: 'signed-out', error: (e as Error).message })
  }
}

export function signOut() {
  if (token && window.google) window.google.accounts.oauth2.revoke(token.value)
  token = null
  localStorage.removeItem(WAS_CONNECTED)
  setAuth({ status: 'signed-out', error: '', wasConnected: false })
}

export function isSignedIn() {
  return !!token && token.expires > Date.now()
}

export class AuthExpiredError extends Error {}

/** fetch() against a Google API with the current access token; throws on errors. */
async function request(url: string, init: RequestInit = {}): Promise<Response> {
  if (!isSignedIn()) {
    token = null
    setAuth({ status: 'signed-out' })
    throw new AuthExpiredError('Your Google session expired. Reconnect to keep syncing.')
  }
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers, Authorization: `Bearer ${token!.value}` },
  })
  if (res.status === 401) {
    token = null
    setAuth({ status: 'signed-out' })
    throw new AuthExpiredError('Your Google session expired. Reconnect to keep syncing.')
  }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try {
      msg = ((await res.json()) as { error?: { message?: string } }).error?.message || msg
    } catch {
      /* keep status text */
    }
    throw new Error(`Google API: ${msg}`)
  }
  return res
}

/** A Google API call whose answer is JSON (or nothing). */
export async function gfetch<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const res = await request(url, init)
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
}

/** A Google API call whose answer is plain text (e.g. a file's contents). */
export async function gtext(url: string, init: RequestInit = {}): Promise<string> {
  return (await request(url, init)).text()
}
