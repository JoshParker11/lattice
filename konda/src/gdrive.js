// Google sign-in and Konda's one file in Google Drive: Lattice/Konda/konda-progress.json.
//
// - Same Google app as Lattice (its public client ID; Google only signs in on the origins
//   registered for it, the GitHub Pages site among them).
// - Scope is drive.file: Konda can only see files this app created, nothing else in your Drive.
// - The access token lasts about an hour and is kept in localStorage so reopening the app doesn't
//   ask again; after that one tap reconnects. A browser app can't hold a longer-lived token.
// - The folder and file are found by hidden tags (appProperties), so renaming or moving them in
//   Drive breaks nothing, and Lattice's existing "Lattice" folder is reused.

const CLIENT_ID = '84562393823-dj47bf956ef5p2o3od47um8b0klbkcgq.apps.googleusercontent.com'
const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const FILES = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FOLDER = 'application/vnd.google-apps.folder'
const TOKEN_KEY = 'konda:google-token'
const WAS_KEY = 'konda:google-connected'
const FILE_KEY = 'konda:drive-file'

export class AuthExpired extends Error {}

let token = loadToken()
const listeners = new Set()
export const onAuth = (f) => (listeners.add(f), () => listeners.delete(f))
const changed = () => listeners.forEach((f) => f())

function loadToken() {
  try {
    const t = JSON.parse(localStorage.getItem(TOKEN_KEY) || 'null')
    if (t && typeof t.value === 'string' && t.expires > Date.now()) return t
  } catch {
    /* fall through */
  }
  localStorage.removeItem(TOKEN_KEY)
  return null
}
function setToken(t) {
  token = t
  if (t) localStorage.setItem(TOKEN_KEY, JSON.stringify(t))
  else localStorage.removeItem(TOKEN_KEY)
  changed()
}

export const isSignedIn = () => !!token && token.expires > Date.now()
/** Connected before on this device (so offer a one-tap reconnect, not a first-time connect). */
export const wasConnected = () => localStorage.getItem(WAS_KEY) === '1'

let gis
function loadGis() {
  if (window.google?.accounts) return Promise.resolve(window.google)
  gis ??= new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://accounts.google.com/gsi/client'
    s.async = true
    s.onload = () => (window.google ? resolve(window.google) : reject(new Error('Google sign-in failed to load')))
    s.onerror = () => {
      gis = null
      reject(new Error('Could not reach Google sign-in. Check your connection.'))
    }
    document.head.appendChild(s)
  })
  return gis
}
// Load it early, so the tap that signs in can open Google's window straight away (phones block
// popups that open after a delay).
if (typeof document !== 'undefined' && wasConnected()) loadGis().catch(() => undefined)

/** Google's sign-in window. Call from a tap or click. */
export async function signIn() {
  const g = await loadGis()
  await new Promise((resolve, reject) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error(r.error_description || r.error || 'Sign-in failed'))
        setToken({ value: r.access_token, expires: Date.now() + ((r.expires_in ?? 3600) - 60) * 1000 })
        resolve()
      },
      error_callback: (e) => reject(new Error(e.type === 'popup_closed' ? 'The sign-in window was closed.' : e.message || e.type)),
    })
    client.requestAccessToken({ prompt: '' })
  })
  localStorage.setItem(WAS_KEY, '1')
  changed()
}

export function signOut() {
  if (token && window.google) window.google.accounts.oauth2.revoke(token.value)
  setToken(null)
  localStorage.removeItem(WAS_KEY)
  localStorage.removeItem(FILE_KEY)
  changed()
}

async function call(url, init = {}) {
  if (!isSignedIn()) {
    if (token) setToken(null)
    throw new AuthExpired('Google session ended')
  }
  const res = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init.headers, Authorization: `Bearer ${token.value}` } })
  if (res.status === 401) {
    setToken(null)
    throw new AuthExpired('Google session ended')
  }
  if (!res.ok) {
    let msg = `${res.status} ${res.statusText}`
    try {
      msg = (await res.json()).error?.message || msg
    } catch {
      /* keep the status */
    }
    const e = new Error(`Google Drive: ${msg}`)
    e.status = res.status
    throw e
  }
  return res
}
const json = async (url, init) => (await call(url, init)).json()
const q = (s) => encodeURIComponent(s)

async function findOrCreate(query, meta) {
  const found = await json(`${FILES}?q=${q(`${query} and trashed=false`)}&fields=files(id)&orderBy=createdTime`)
  if (found.files[0]) return found.files[0].id
  return (await json(`${FILES}?fields=id`, { method: 'POST', body: JSON.stringify(meta) })).id
}

/** The progress file's ID (finding or creating Lattice/Konda/konda-progress.json). */
async function fileId() {
  const cached = localStorage.getItem(FILE_KEY)
  if (cached) return cached
  const root = await findOrCreate(`mimeType='${FOLDER}' and appProperties has { key='latticeFolder' and value='root' }`, { name: 'Lattice', mimeType: FOLDER, appProperties: { latticeFolder: 'root' } })
  const folder = await findOrCreate(`mimeType='${FOLDER}' and appProperties has { key='kondaFolder' and value='1' }`, { name: 'Konda', mimeType: FOLDER, parents: [root], appProperties: { kondaFolder: '1' } })
  const file = await findOrCreate(`appProperties has { key='kondaFile' and value='progress' }`, { name: 'konda-progress.json', mimeType: 'application/json', parents: [folder], appProperties: { kondaFile: 'progress' } })
  localStorage.setItem(FILE_KEY, file)
  return file
}

/** Konda's progress from Drive (null if the file is new or empty). */
export async function readProgress() {
  let id = await fileId()
  let res
  try {
    res = await call(`${FILES}/${id}?alt=media`)
  } catch (e) {
    if (e.status !== 404) throw e
    // Deleted in Drive: find or make it again.
    localStorage.removeItem(FILE_KEY)
    id = await fileId()
    res = await call(`${FILES}/${id}?alt=media`)
  }
  const text = await res.text()
  if (!text.trim()) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export async function writeProgress(dump) {
  const id = await fileId()
  await call(`${UPLOAD}/${id}?uploadType=media&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(dump) })
}
