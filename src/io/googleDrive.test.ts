// The Google Drive adapter against a small in-memory imitation of the Drive v3 API: the same
// requests the browser makes (files.list queries on appProperties and parents, metadata creates,
// multipart uploads, media updates and downloads). Then the whole daily loop on top of it.

import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DiscoveryManifest, SessionResponse } from '../core/types'
import { _setState, applyContent, emptyState, getState, updateSettings } from '../state/store'
import { T0 } from '../test/fixtures'
import { idbSet } from './idb'

// ── A fake Drive ────────────────────────────────────────────────────────────

interface FakeFile {
  id: string
  name: string
  mimeType: string
  parents: string[]
  appProperties: Record<string, string>
  content: string
  trashed: boolean
  modifiedTime: string
}

const FOLDER = 'application/vnd.google-apps.folder'
let files = new Map<string, FakeFile>()
let nextId = 1
let requests = 0

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const notFound = () => json({ error: { message: 'File not found' } }, 404)

function create(meta: Partial<FakeFile>, content = ''): FakeFile {
  const f: FakeFile = { id: `f${nextId++}`, name: meta.name ?? 'untitled', mimeType: meta.mimeType ?? 'text/plain', parents: meta.parents ?? [], appProperties: meta.appProperties ?? {}, content, trashed: false, modifiedTime: new Date().toISOString() }
  files.set(f.id, f)
  return f
}

function matches(f: FakeFile, q: string): boolean {
  if (/trashed=false/.test(q) && f.trashed) return false
  const mime = /mimeType='([^']+)'/.exec(q)
  if (mime && f.mimeType !== mime[1]) return false
  const prop = /appProperties has \{ key='([^']+)' and value='([^']+)' \}/.exec(q)
  if (prop && f.appProperties[prop[1]] !== prop[2]) return false
  const parent = /'([^']+)' in parents/.exec(q)
  if (parent && !f.parents.includes(parent[1])) return false
  const name = /name='((?:[^'\\]|\\.)*)'/.exec(q)
  if (name && f.name !== name[1].replace(/\\(.)/g, '$1')) return false
  return true
}

async function fakeFetch(input: string | URL | Request, init: RequestInit = {}): Promise<Response> {
  requests++
  const url = new URL(String(input))
  const method = init.method ?? 'GET'
  const auth = new Headers(init.headers).get('Authorization')
  if (url.hostname === 'oauth2.googleapis.com') return json({})
  if (auth !== 'Bearer test-token') return json({ error: { message: 'unauthenticated' } }, 401)
  const path = url.pathname
  const idMatch = /\/files\/([^/]+)$/.exec(path)
  if (path === '/drive/v3/files' && method === 'GET') {
    const q = url.searchParams.get('q') ?? ''
    const found = [...files.values()].filter((f) => matches(f, q)).sort((a, b) => a.id.localeCompare(b.id, undefined, { numeric: true }))
    return json({ files: found.map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime })) })
  }
  if (path === '/drive/v3/files' && method === 'POST') return json({ id: create(JSON.parse(String(init.body))).id })
  if (path === '/upload/drive/v3/files' && method === 'POST') {
    const boundary = /boundary=(\S+)/.exec(new Headers(init.headers).get('Content-Type') ?? '')![1]
    const parts = String(init.body).split(`--${boundary}`).slice(1, -1).map((p) => p.replace(/^\r\n/, '').replace(/\r\n$/, ''))
    const body = (p: string) => p.slice(p.indexOf('\r\n\r\n') + 4)
    return json({ id: create(JSON.parse(body(parts[0])), body(parts[1])).id })
  }
  if (idMatch && path.startsWith('/drive/') && method === 'PATCH') {
    const f = files.get(idMatch[1])
    if (!f || f.trashed) return notFound()
    const meta = JSON.parse(String(init.body)) as Partial<FakeFile>
    if (meta.appProperties) f.appProperties = { ...f.appProperties, ...meta.appProperties }
    return json({ id: f.id })
  }
  if (idMatch && path.startsWith('/upload/') && method === 'PATCH') {
    const f = files.get(idMatch[1])
    if (!f || f.trashed) return notFound()
    f.content = String(init.body)
    f.modifiedTime = new Date().toISOString()
    return json({ id: f.id })
  }
  if (idMatch && method === 'GET' && url.searchParams.get('alt') === 'media') {
    const f = files.get(idMatch[1])
    return f && !f.trashed ? new Response(f.content) : notFound()
  }
  return json({ error: { message: `unhandled ${method} ${path}` } }, 400)
}

/** A file's path in the fake, following parents up to the Lattice folder. */
function pathOf(f: FakeFile): string {
  const names = [f.name]
  let p = files.get(f.parents[0] ?? '')
  while (p && p.appProperties.latticeFolder !== 'root') {
    names.unshift(p.name)
    p = files.get(p.parents[0] ?? '')
  }
  return names.join('/')
}
const byPath = (path: string) => [...files.values()].filter((f) => !f.trashed && f.mimeType !== FOLDER && pathOf(f) === path)

// ── The adapter, signed in ──────────────────────────────────────────────────

let GoogleDrive: typeof import('./googleDrive').GoogleDrive
let google: typeof import('./google')

beforeAll(async () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, String(v)),
    removeItem: (k: string) => void store.delete(k),
  })
  store.set('lattice:google-token', JSON.stringify({ value: 'test-token', expires: Date.now() + 3_600_000 }))
  vi.stubGlobal('fetch', fakeFetch)
  google = await import('./google')
  GoogleDrive = (await import('./googleDrive')).GoogleDrive
})

beforeEach(async () => {
  files = new Map()
  nextId = 1
  requests = 0
  await idbSet('gdrive-ids', {})
})

/** A second device: its own adapter with nothing cached. */
async function freshDevice() {
  await idbSet('gdrive-ids', {})
  return new GoogleDrive()
}

describe('the Google Drive adapter', () => {
  it('writes into a Lattice folder, creating folders along the way, and reads back', async () => {
    const d = new GoogleDrive()
    expect(await d.available()).toBe(true)
    expect(await d.write('Speaking/packets/p1/slots/1-abc/prompt.md', '# hello')).toBe('created')
    expect(await d.read('Speaking/packets/p1/slots/1-abc/prompt.md')).toBe('# hello')
    expect(await d.write('Speaking/packets/p1/slots/1-abc/prompt.md', '# again')).toBe('updated')
    expect(await d.read('Speaking/packets/p1/slots/1-abc/prompt.md')).toBe('# again')
    expect(byPath('Speaking/packets/p1/slots/1-abc/prompt.md')).toHaveLength(1)
    const root = [...files.values()].filter((f) => f.appProperties.latticeFolder === 'root')
    expect(root.map((f) => f.name)).toEqual(['Lattice'])
    expect(await d.read('Speaking/nothing-here.json')).toBeNull()
  })

  it('reuses an existing Lattice folder', async () => {
    const existing = create({ name: 'Lattice', mimeType: FOLDER, appProperties: { latticeFolder: 'root' } })
    const d = new GoogleDrive()
    await d.write('Reports/this-week.md', 'x')
    expect(byPath('Reports/this-week.md')[0].parents).not.toContain(existing.id) // inside Reports/…
    expect(files.get(byPath('Reports/this-week.md')[0].parents[0])!.parents).toEqual([existing.id]) // …which is inside Lattice
    expect([...files.values()].filter((f) => f.appProperties.latticeFolder === 'root')).toHaveLength(1)
  })

  it("adopts a folder of the same name the earlier version made, instead of adding a second one", async () => {
    const root = create({ name: 'Lattice', mimeType: FOLDER, appProperties: { latticeFolder: 'root' } })
    const oldSpeaking = create({ name: 'Speaking', mimeType: FOLDER, parents: [root.id], appProperties: { latticeFolder: 'speaking' } })
    const d = new GoogleDrive()
    await d.write('Speaking/CURRENT.json', '{}')
    expect(byPath('Speaking/CURRENT.json')[0].parents).toEqual([oldSpeaking.id])
    expect([...files.values()].filter((f) => f.name === 'Speaking')).toHaveLength(1)
    expect(oldSpeaking.appProperties.latticeFolder).toBe('speaking')
    // Found by its new tag from another device too.
    const e = await freshDevice()
    await e.write('Speaking/RULES-v3.md', 'rules')
    expect(byPath('Speaking/RULES-v3.md')[0].parents).toEqual([oldSpeaking.id])
  })

  it('create-only never overwrites, even from another device with nothing cached', async () => {
    const a = new GoogleDrive()
    expect(await a.write('Speaking/x/response.json', '{"status":"empty"}', { ifAbsent: true })).toBe('created')
    await a.write('Speaking/x/response.json', '{"status":"final"}') // Muse fills it in
    const b = await freshDevice()
    expect(await b.write('Speaking/x/response.json', '{"status":"empty"}', { ifAbsent: true })).toBe('exists')
    expect(await b.read('Speaking/x/response.json')).toBe('{"status":"final"}')
    expect(byPath('Speaking/x/response.json')).toHaveLength(1)
  })

  it('finds files by their tag after they are renamed or moved in Drive', async () => {
    const d = new GoogleDrive()
    await d.write('Language Hub/cards.csv', 'id\n1')
    const f = byPath('Language Hub/cards.csv')[0]
    f.name = 'cards (renamed).csv'
    const e = await freshDevice()
    expect(await e.read('Language Hub/cards.csv')).toBe('id\n1')
  })

  it('a file deleted in Drive reads as missing and is created again on the next write', async () => {
    const d = new GoogleDrive()
    await d.write('Speaking/CURRENT.json', '{}')
    byPath('Speaking/CURRENT.json')[0].trashed = true
    expect(await d.read('Speaking/CURRENT.json')).toBeNull()
    expect(await d.write('Speaking/CURRENT.json', '{"v":2}')).toBe('created')
    expect(await d.read('Speaking/CURRENT.json')).toBe('{"v":2}')
  })

  it('lists a folder', async () => {
    const d = new GoogleDrive()
    await d.write('Language Hub/cards.csv', 'a')
    await d.write('Language Hub/log.csv', 'b')
    await d.write('Language Hub/sub/x.md', 'c')
    const names = (await d.list('Language Hub')).map((e) => `${e.name}${e.dir ? '/' : ''}`).sort()
    expect(names).toEqual(['cards.csv', 'log.csv', 'sub/'])
    expect(await d.list('Nowhere')).toEqual([])
  })

  it('locks are advisory: another owner waits until the lock is released or expires', async () => {
    const d = new GoogleDrive()
    expect(await d.lock('lattice', 'phone', 60_000)).toBe(true)
    expect(await d.lock('lattice', 'laptop', 60_000)).toBe(false)
    expect(await d.lock('lattice', 'phone', 60_000)).toBe(true)
    await d.unlock('lattice', 'phone')
    expect(await d.lock('lattice', 'laptop', 1)).toBe(true)
    await new Promise((r) => setTimeout(r, 5))
    expect(await d.lock('lattice', 'phone', 60_000)).toBe(true)
  })

  it('caches file IDs, so a second read is one request', async () => {
    const d = new GoogleDrive()
    await d.write('Speaking/RULES-v3.md', 'rules')
    await d.read('Speaking/RULES-v3.md')
    const before = requests
    await d.read('Speaking/RULES-v3.md')
    expect(requests - before).toBe(1)
  })
})

describe('the daily loop on Google Drive', () => {
  it('publishes the hub, prompts and the manifest; a Muse result written in Drive is imported once', async () => {
    const { reconcile, setDrive } = await import('./orchestrator')
    _setState(emptyState())
    applyContent()
    updateSettings({ timeZone: 'America/Los_Angeles' })
    const d = new GoogleDrive()
    setDrive(d)
    await reconcile('startup', T0)

    const mf = JSON.parse((await d.read('Speaking/CURRENT.json'))!) as DiscoveryManifest
    expect(mf.slots.length).toBeGreaterThanOrEqual(3)
    expect(await d.read('Language Hub/learning_packets.csv')).toContain(Object.values(getState().packets)[0].packetId)
    expect(await d.read(mf.slots[0].promptPath)).toContain('# Telugu with Muse')

    // Muse, on the same account, edits response.json in place.
    const slot = mf.slots[0]
    const stub = JSON.parse((await d.read(slot.responsePath))!) as SessionResponse
    await d.write(slot.responsePath, JSON.stringify({ ...stub, status: 'final', completion: 'complete', endedAt: new Date(T0 + 3_600_000).toISOString(), minutes: 10, observations: [], summary: 'ok' }))
    await reconcile('foreground', T0 + 3_700_000)
    expect(getState().slots[slot.sessionId].status).toBe('imported')
    const receipts = Object.keys(getState().receipts).length
    await reconcile('foreground', T0 + 3_800_000)
    expect(Object.keys(getState().receipts).length).toBe(receipts)
    // No file was written twice under the same path.
    const paths = [...files.values()].filter((f) => !f.trashed && f.mimeType !== FOLDER).map(pathOf)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('signed out, the drive is unavailable and the loop works offline', async () => {
    const { reconcile, setDrive, getDrive } = await import('./orchestrator')
    setDrive(new GoogleDrive())
    google.signOut()
    expect(await getDrive().available()).toBe(false)
    await reconcile('startup', T0)
    expect(files.size).toBe(0)
  })
})
