// Where Lattice keeps its shared files: a "drive" of plain markdown, CSV and JSON files under one
// Lattice folder: the Lattice folder in Google Drive (googleDrive.ts) on the hosted site, or a local
// folder served by server/localDrive.ts on your computer (docs/GOOGLE_DRIVE.md). Nothing else changes.
// Paths are logical and relative to the Lattice folder, e.g. "Speaking/CURRENT.json".

export interface DriveEntry {
  name: string
  dir: boolean
  modified: string
}

export interface DriveAdapter {
  readonly kind: 'local' | 'google' | 'memory'
  available(): Promise<boolean>
  /** File text, or null when it doesn't exist. */
  read(path: string): Promise<string | null>
  /** ifAbsent: create only; never overwrite (used for the response stub Muse fills in). */
  write(path: string, text: string, opts?: { ifAbsent?: boolean }): Promise<'created' | 'updated' | 'exists'>
  list(path: string): Promise<DriveEntry[]>
  /** Best-effort cross-tab / cross-process mutual exclusion for publishing and sync. */
  lock(name: string, owner: string, ttlMs: number): Promise<boolean>
  unlock(name: string, owner: string): Promise<void>
  /** Where the files are, for the Settings page. */
  location(): string
}

export class DriveError extends Error {}

export class LocalDrive implements DriveAdapter {
  readonly kind = 'local' as const
  private root = ''
  constructor(private base = '/api/drive') {}

  private async call(path: string, init?: RequestInit): Promise<Response> {
    let res: Response
    try {
      res = await fetch(`${this.base}/${path}`, { cache: 'no-store', ...init })
    } catch (e) {
      throw new DriveError(`Lattice's local file server isn't reachable (${(e as Error).message}). Start it with npm run dev or npm start.`)
    }
    return res
  }

  async available(): Promise<boolean> {
    try {
      const res = await this.call('health')
      if (!res.ok) return false
      const j = (await res.json()) as { ok: boolean; root: string }
      this.root = j.root
      return j.ok
    } catch {
      return false
    }
  }

  async read(path: string): Promise<string | null> {
    const res = await this.call(`file?path=${encodeURIComponent(path)}`)
    if (res.status === 404 || res.headers.get('X-Drive-Missing')) return null
    if (!res.ok) throw new DriveError(`read ${path}: ${res.status} ${await res.text()}`)
    return res.text()
  }

  async write(path: string, text: string, opts: { ifAbsent?: boolean } = {}): Promise<'created' | 'updated' | 'exists'> {
    const res = await this.call(`file?path=${encodeURIComponent(path)}${opts.ifAbsent ? '&ifAbsent=1' : ''}`, { method: 'PUT', body: text, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
    if (res.status === 409) return 'exists'
    if (!res.ok) throw new DriveError(`write ${path}: ${res.status} ${await res.text()}`)
    return res.status === 201 ? 'created' : 'updated'
  }

  async list(path: string): Promise<DriveEntry[]> {
    const res = await this.call(`list?path=${encodeURIComponent(path)}`)
    if (!res.ok) throw new DriveError(`list ${path}: ${res.status}`)
    return res.json()
  }

  async lock(name: string, owner: string, ttlMs: number): Promise<boolean> {
    const res = await this.call(`lock?name=${name}&owner=${encodeURIComponent(owner)}&ttl=${ttlMs}`, { method: 'POST' })
    return res.ok
  }

  async unlock(name: string, owner: string): Promise<void> {
    await this.call(`lock?name=${name}&owner=${encodeURIComponent(owner)}`, { method: 'DELETE' }).catch(() => undefined)
  }

  location() {
    return this.root || 'local folder'
  }
}

/** In-memory drive for tests (and a model of what any adapter must do). */
export class MemoryDrive implements DriveAdapter {
  readonly kind = 'memory' as const
  files = new Map<string, string>()
  locks = new Map<string, { owner: string; until: number }>()
  up = true
  writes: string[] = []

  async available() {
    return this.up
  }
  async read(path: string) {
    if (!this.up) throw new DriveError('offline')
    return this.files.get(path) ?? null
  }
  async write(path: string, text: string, opts: { ifAbsent?: boolean } = {}) {
    if (!this.up) throw new DriveError('offline')
    if (opts.ifAbsent && this.files.has(path)) return 'exists' as const
    const had = this.files.has(path)
    this.files.set(path, text)
    this.writes.push(path)
    return had ? ('updated' as const) : ('created' as const)
  }
  async list(path: string) {
    const prefix = path.replace(/\/?$/, '/')
    const names = new Map<string, boolean>()
    for (const k of this.files.keys())
      if (k.startsWith(prefix)) {
        const rest = k.slice(prefix.length).split('/')
        names.set(rest[0], rest.length > 1)
      }
    return [...names].map(([name, dir]) => ({ name, dir, modified: '' }))
  }
  async lock(name: string, owner: string, ttlMs: number) {
    const l = this.locks.get(name)
    if (l && l.owner !== owner && l.until > Date.now()) return false
    this.locks.set(name, { owner, until: Date.now() + ttlMs })
    return true
  }
  async unlock(name: string, owner: string) {
    if (this.locks.get(name)?.owner === owner) this.locks.delete(name)
  }
  location() {
    return 'memory'
  }
}
