// Google sign-in via Google Identity Services (OAuth 2.0 token model).
//
// Security notes:
// - Scope is `drive.file`: the app can only see and edit files it created
//   (the Lattice folder and everything in it). It cannot read the rest of your
//   Drive or any other Google data.
// - There is no client secret in this app: a browser app can't keep one. The
//   client ID is public by design; Google only issues tokens to the origins
//   registered on it (localhost:5173 and the GitHub Pages site).
// - The access token is saved in localStorage so closing and reopening the
//   app (e.g. from the home screen) doesn't ask you to sign in again. Google
//   makes it expire after ~1 hour; it is deleted when it expires and revoked
//   when you sign out. A browser-only app can't hold a longer-lived refresh
//   token, so after the hour a single tap reconnects (no consent screen).

import { useSyncExternalStore } from 'react'
import { GOOGLE_CLIENT_ID } from '../config'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const GIS_SRC = 'https://accounts.google.com/gsi/client'
const WAS_CONNECTED = 'lattice:google-connected'
const TOKEN_KEY = 'lattice:google-token'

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

type Token = { value: string; expires: number }

function loadToken(): Token | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null') as Token | null
    if (t && typeof t.value === 'string' && t.expires > Date.now()) return t
  } catch {
    /* fall through */
  }
  localStorage.removeItem(TOKEN_KEY)
  return null
}

function saveToken(t: Token | null) {
  token = t
  if (t) localStorage.setItem(TOKEN_KEY, JSON.stringify(t))
  else localStorage.removeItem(TOKEN_KEY)
}

let token: Token | null = loadToken()
let auth: AuthState = {
  status: token ? 'signed-in' : 'signed-out',
  error: '',
  wasConnected: localStorage.getItem(WAS_CONNECTED) === '1',
}
const listeners = new Set<() => void>()

function setAuth(patch: Partial<AuthState>) {
  auth = { ...auth, ...patch }
  listeners.forEach((l) => l())
}

/** Flip to signed-out as soon as the saved token runs out, so the UI offers a reconnect. */
function checkExpiry() {
  if (token && token.expires <= Date.now()) {
    saveToken(null)
    setAuth({ status: 'signed-out' })
  }
}
if (typeof document !== 'undefined') {
  setInterval(checkExpiry, 60_000)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkExpiry()
  })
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
          saveToken({ value: r.access_token, expires: Date.now() + ((r.expires_in ?? 3600) - 60) * 1000 })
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
  if (token) {
    const value = token.value
    if (typeof window !== 'undefined' && window.google) window.google.accounts.oauth2.revoke(value)
    else
      void fetch('https://oauth2.googleapis.com/revoke', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: value }),
      }).catch(() => undefined)
  }
  saveToken(null)
  localStorage.removeItem(WAS_CONNECTED)
  setAuth({ status: 'signed-out', error: '', wasConnected: false })
}

export function isSignedIn() {
  return !!token && token.expires > Date.now()
}

export class AuthExpiredError extends Error {}

/** A Google API error, with its HTTP status (404 = the file is gone). */
export class GoogleApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

/** fetch() against a Google API with the current access token; throws on errors. */
async function request(url: string, init: RequestInit = {}): Promise<Response> {
  if (!isSignedIn()) {
    saveToken(null)
    setAuth({ status: 'signed-out' })
    throw new AuthExpiredError('Your Google session expired. Reconnect to keep syncing.')
  }
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers, Authorization: `Bearer ${token!.value}` },
  })
  if (res.status === 401) {
    saveToken(null)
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
    throw new GoogleApiError(res.status, `Google API: ${msg}`)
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
