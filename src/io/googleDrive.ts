// The Google Drive implementation of DriveAdapter (src/io/drive.ts): the same logical paths
// ("Speaking/CURRENT.json", "Language Hub/cards.csv"…) as files and folders under one Lattice
// folder in your Drive.
//
// - Scope is drive.file: Lattice sees only what it created. Muse reaches the same files through its
//   own Google Drive access on your account, and must edit response.json in place (not replace it).
// - Every file and folder carries a hidden tag (appProperties.latticePath = a hash of its path), so
//   it's found again from any browser, and renaming or moving it in Drive breaks nothing.
// - The Lattice folder is found by its own tag (latticeFolder=root), so an existing Lattice folder
//   in your Drive is reused, and so is any folder of the same name the app made there before.
// - Path → file ID lookups are cached in IndexedDB; a file deleted in Drive is looked up again.
// - lock/unlock is advisory (a small .locks/<name>.json file), like the local folder's.

import type { DriveAdapter, DriveEntry } from './drive'
import { GoogleApiError, gfetch, gtext, isSignedIn } from './google'
import { idbGet, idbSet } from './idb'

const FILES = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
const FOLDER = 'application/vnd.google-apps.folder'
const ROOT_TAG = 'latticeFolder'
const PATH_TAG = 'latticePath'
const CACHE_KEY = 'gdrive-ids'

const MIME: Record<string, string> = { md: 'text/markdown', json: 'application/json', csv: 'text/csv', txt: 'text/plain' }
const mimeOf = (path: string) => MIME[path.split('.').pop()?.toLowerCase() ?? ''] ?? 'text/plain'
const parentOf = (path: string) => path.split('/').slice(0, -1).join('/')
const nameOf = (path: string) => path.split('/').pop() ?? path
const clean = (path: string) => path.replace(/^\/+|\/+$/g, '')

const hashes = new Map<string, string>()
/** A path's tag: a hash, since a tag's key and value may only total 124 bytes. */
async function tagOf(path: string): Promise<string> {
  let h = hashes.get(path)
  if (!h) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(path))
    h = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 40)
    hashes.set(path, h)
  }
  return h
}

const q = (s: string) => encodeURIComponent(s)

export class GoogleDrive implements DriveAdapter {
  readonly kind = 'google' as const
  private rootId = ''
  private ids = new Map<string, string>()
  private loaded: Promise<void> | null = null

  async available(): Promise<boolean> {
    if (!isSignedIn()) return false
    try {
      await this.root()
      return true
    } catch {
      return false
    }
  }

  /** The Lattice folder's ID, finding or creating it. */
  private async root(): Promise<string> {
    if (this.rootId) return this.rootId
    const query = `mimeType='${FOLDER}' and trashed=false and appProperties has { key='${ROOT_TAG}' and value='root' }`
    const res = await gfetch<{ files: { id: string }[] }>(`${FILES}?q=${q(query)}&fields=files(id)&orderBy=createdTime`)
    this.rootId =
      res.files[0]?.id ??
      (await gfetch<{ id: string }>(`${FILES}?fields=id`, { method: 'POST', body: JSON.stringify({ name: 'Lattice', mimeType: FOLDER, appProperties: { [ROOT_TAG]: 'root' } }) })).id
    return this.rootId
  }

  private async cache() {
    this.loaded ??= idbGet<Record<string, string>>(CACHE_KEY)
      .then((saved) => {
        for (const [k, v] of Object.entries(saved ?? {})) if (!this.ids.has(k)) this.ids.set(k, v)
      })
      .catch(() => undefined)
    await this.loaded
  }

  private remember(path: string, id: string | undefined) {
    if (id) this.ids.set(path, id)
    else this.ids.delete(path)
    void idbSet(CACHE_KEY, Object.fromEntries(this.ids)).catch(() => undefined)
  }

  /** A path's file (or folder) ID, or undefined when it doesn't exist. */
  private async resolve(path: string, useCache = true): Promise<string | undefined> {
    path = clean(path)
    if (!path) return this.root()
    await this.cache()
    if (useCache && this.ids.has(path)) return this.ids.get(path)
    const query = `trashed=false and appProperties has { key='${PATH_TAG}' and value='${await tagOf(path)}' }`
    const res = await gfetch<{ files: { id: string }[] }>(`${FILES}?q=${q(query)}&fields=files(id)&orderBy=createdTime`)
    const id = res.files[0]?.id
    if (id) this.remember(path, id)
    return id
  }

  /** A folder's ID, creating it (and its parents) if needed. */
  private async folder(path: string): Promise<string> {
    path = clean(path)
    if (!path) return this.root()
    const found = await this.resolve(path)
    if (found) return found
    const parent = await this.folder(parentOf(path))
    const tag = await tagOf(path)
    // A folder of that name the app made before (e.g. the earlier version's Speaking/): adopt it
    // rather than put a second folder with the same name next to it.
    const name = nameOf(path).replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    const same = await gfetch<{ files: { id: string }[] }>(
      `${FILES}?q=${q(`name='${name}' and '${parent}' in parents and mimeType='${FOLDER}' and trashed=false`)}&fields=files(id)&orderBy=createdTime`,
    )
    let id = same.files[0]?.id
    if (id) await gfetch(`${FILES}/${id}?fields=id`, { method: 'PATCH', body: JSON.stringify({ appProperties: { [PATH_TAG]: tag } }) })
    else
      id = (
        await gfetch<{ id: string }>(`${FILES}?fields=id`, {
          method: 'POST',
          body: JSON.stringify({ name: nameOf(path), mimeType: FOLDER, parents: [parent], appProperties: { [PATH_TAG]: tag } }),
        })
      ).id
    this.remember(path, id)
    return id
  }

  async read(path: string): Promise<string | null> {
    path = clean(path)
    for (const useCache of [true, false]) {
      const id = await this.resolve(path, useCache)
      if (!id) return null
      try {
        return await gtext(`${FILES}/${id}?alt=media`)
      } catch (e) {
        if (!(e instanceof GoogleApiError && e.status === 404)) throw e
        this.remember(path, undefined)
      }
    }
    return null
  }

  async write(path: string, text: string, opts: { ifAbsent?: boolean } = {}): Promise<'created' | 'updated' | 'exists'> {
    path = clean(path)
    const mime = mimeOf(path)
    for (const useCache of [true, false]) {
      const id = await this.resolve(path, useCache)
      if (!id) break
      if (opts.ifAbsent) return 'exists'
      try {
        await gfetch(`${UPLOAD}/${id}?uploadType=media&fields=id`, { method: 'PATCH', body: text, headers: { 'Content-Type': `${mime}; charset=utf-8` } })
        return 'updated'
      } catch (e) {
        if (!(e instanceof GoogleApiError && e.status === 404)) throw e
        this.remember(path, undefined)
      }
    }
    const parent = await this.folder(parentOf(path))
    const boundary = `lattice${crypto.randomUUID().replace(/-/g, '')}`
    const meta = { name: nameOf(path), mimeType: mime, parents: [parent], appProperties: { [PATH_TAG]: await tagOf(path) } }
    const body = [
      `--${boundary}`,
      'Content-Type: application/json; charset=UTF-8',
      '',
      JSON.stringify(meta),
      `--${boundary}`,
      `Content-Type: ${mime}; charset=UTF-8`,
      '',
      text,
      `--${boundary}--`,
      '',
    ].join('\r\n')
    const { id } = await gfetch<{ id: string }>(`${UPLOAD}?uploadType=multipart&fields=id`, {
      method: 'POST',
      body,
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
    })
    this.remember(path, id)
    return 'created'
  }

  async list(path: string): Promise<DriveEntry[]> {
    const id = await this.resolve(path)
    if (!id) return []
    const out: DriveEntry[] = []
    let page = ''
    do {
      const res = await gfetch<{ files: { name: string; mimeType: string; modifiedTime: string }[]; nextPageToken?: string }>(
        `${FILES}?q=${q(`'${id}' in parents and trashed=false`)}&fields=nextPageToken,files(name,mimeType,modifiedTime)&pageSize=1000${page ? `&pageToken=${page}` : ''}`,
      )
      out.push(...res.files.map((f) => ({ name: f.name, dir: f.mimeType === FOLDER, modified: f.modifiedTime })))
      page = res.nextPageToken ?? ''
    } while (page)
    return out
  }

  async lock(name: string, owner: string, ttlMs: number): Promise<boolean> {
    const path = `.locks/${name}.json`
    const now = Date.now()
    try {
      const held = JSON.parse((await this.read(path)) ?? '{}') as { owner?: string; until?: number }
      if (held.owner && held.owner !== owner && (held.until ?? 0) > now) return false
    } catch {
      // An unreadable lock file is no lock.
    }
    await this.write(path, JSON.stringify({ owner, until: now + ttlMs }))
    return true
  }

  async unlock(name: string, owner: string): Promise<void> {
    const path = `.locks/${name}.json`
    try {
      const held = JSON.parse((await this.read(path)) ?? '{}') as { owner?: string }
      if (held.owner === owner) await this.write(path, JSON.stringify({ owner: '', until: 0 }))
    } catch {
      // Best effort: the lock expires on its own.
    }
  }

  location() {
    return 'Google Drive › Lattice'
  }

  /** A link to the Lattice folder in Drive, once it's known. */
  folderUrl(): string {
    return this.rootId ? `https://drive.google.com/drive/folders/${this.rootId}` : ''
  }
}
