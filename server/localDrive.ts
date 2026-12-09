// The local data folder: a tiny file API over one folder on disk (the "Lattice"
// folder). The browser app talks to it through src/io/drive.ts; nothing else in the app knows
// whether files live on disk or in Google Drive.
//
//   GET    /api/drive/health                         { ok, kind, root }
//   GET    /api/drive/file?path=Speaking/CURRENT.json  file text (404 when missing)
//   PUT    /api/drive/file?path=…[&ifAbsent=1]       write (atomic); ifAbsent → 409 if it exists
//   GET    /api/drive/list?path=Speaking/packets      [{ name, dir, size, modified }]
//   POST   /api/drive/rename?from=…&to=…
//   POST   /api/drive/lock?name=…&owner=…&ttl=ms     200, or 423 while someone else holds it
//   DELETE /api/drive/lock?name=…&owner=…
//
// Paths are relative to the root and may not escape it. File contents are data only: the
// server never executes or interprets them.

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'

export interface LocalDriveOptions {
  /** The Lattice folder on disk. */
  root: string
  maxWriteBytes?: number
  maxReadBytes?: number
}

export const DEFAULT_ROOT = () => path.resolve(process.env.LATTICE_DIR ?? path.join(process.cwd(), 'drive', 'Lattice'))

export class DrivePathError extends Error {}

/** Resolves a logical path inside the root, or throws. */
export function resolveDrivePath(root: string, rel: string | null | undefined): string {
  if (!rel || typeof rel !== 'string') throw new DrivePathError('path is required')
  if (rel.includes('\0')) throw new DrivePathError('bad path')
  const clean = rel.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!clean || clean.split('/').some((seg) => seg === '..' || seg === '.')) throw new DrivePathError('path may not contain . or .. segments')
  if (/^[a-zA-Z]:/.test(clean)) throw new DrivePathError('absolute paths are not allowed')
  const base = path.resolve(root)
  const full = path.resolve(base, clean)
  if (full !== base && !full.startsWith(base + path.sep)) throw new DrivePathError('path escapes the drive root')
  return full
}

function send(res: ServerResponse, status: number, body: unknown, type = 'application/json; charset=utf-8') {
  res.statusCode = status
  res.setHeader('Content-Type', type)
  res.setHeader('Cache-Control', 'no-store')
  res.end(typeof body === 'string' ? body : JSON.stringify(body))
}

function readBody(req: IncomingMessage, limit: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (c: Buffer) => {
      size += c.length
      if (size > limit) {
        reject(new DrivePathError(`body larger than ${limit} bytes`))
        req.destroy()
        return
      }
      chunks.push(c)
    })
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

/** Write to a temp file in the same folder, then rename, so readers never see half a file. */
function atomicWrite(file: string, text: string) {
  mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.${process.pid}.${Date.now().toString(36)}.tmp`
  writeFileSync(tmp, text, 'utf8')
  renameSync(tmp, file)
}

interface LockFile {
  owner: string
  expires: number
}

export function createDriveHandler(opts: LocalDriveOptions) {
  const root = path.resolve(opts.root)
  const maxWrite = opts.maxWriteBytes ?? 32 * 1024 * 1024
  const maxRead = opts.maxReadBytes ?? 32 * 1024 * 1024
  mkdirSync(root, { recursive: true })

  const lockPath = (name: string) => {
    if (!/^[\w.-]{1,64}$/.test(name)) throw new DrivePathError('bad lock name')
    return path.join(root, '.locks', `${name}.json`)
  }

  return async function handle(req: IncomingMessage, res: ServerResponse, next?: () => void): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost')
    if (!url.pathname.startsWith('/api/drive/')) {
      if (next) next()
      else send(res, 404, { error: 'not found' })
      return
    }
    const route = url.pathname.slice('/api/drive/'.length)
    const q = url.searchParams
    try {
      if (route === 'health' && req.method === 'GET') return send(res, 200, { ok: true, kind: 'local', root })

      if (route === 'file' && req.method === 'GET') {
        const file = resolveDrivePath(root, q.get('path'))
        // Missing files answer 204 (not 404) so routine "does it exist yet?" reads stay quiet.
        if (!existsSync(file) || !statSync(file).isFile()) {
          res.setHeader('X-Drive-Missing', '1')
          return send(res, 204, '')
        }
        const st = statSync(file)
        if (st.size > maxRead) return send(res, 413, { error: 'file too large' })
        res.setHeader('X-Modified', new Date(st.mtimeMs).toISOString())
        return send(res, 200, readFileSync(file, 'utf8'), 'text/plain; charset=utf-8')
      }

      if (route === 'file' && req.method === 'PUT') {
        const file = resolveDrivePath(root, q.get('path'))
        const body = await readBody(req, maxWrite)
        const exists = existsSync(file)
        if (q.get('ifAbsent') === '1') {
          if (exists) return send(res, 409, { error: 'exists' })
          mkdirSync(path.dirname(file), { recursive: true })
          try {
            // 'wx' fails if another writer created it in the meantime.
            writeFileSync(file, body, { encoding: 'utf8', flag: 'wx' })
          } catch {
            return send(res, 409, { error: 'exists' })
          }
          return send(res, 201, { created: true })
        }
        atomicWrite(file, body)
        return send(res, exists ? 200 : 201, { created: !exists })
      }

      if (route === 'list' && req.method === 'GET') {
        const dir = q.get('path') ? resolveDrivePath(root, q.get('path')) : root
        if (!existsSync(dir) || !statSync(dir).isDirectory()) return send(res, 200, [])
        const entries = readdirSync(dir, { withFileTypes: true })
          .filter((e) => !e.name.startsWith('.') && !e.name.endsWith('.tmp'))
          .map((e) => {
            const st = statSync(path.join(dir, e.name))
            return { name: e.name, dir: e.isDirectory(), size: st.size, modified: new Date(st.mtimeMs).toISOString() }
          })
        return send(res, 200, entries)
      }

      if (route === 'rename' && req.method === 'POST') {
        const from = resolveDrivePath(root, q.get('from'))
        const to = resolveDrivePath(root, q.get('to'))
        if (!existsSync(from)) return send(res, 404, { error: 'missing' })
        if (existsSync(to)) return send(res, 409, { error: 'target exists' })
        mkdirSync(path.dirname(to), { recursive: true })
        renameSync(from, to)
        return send(res, 200, { ok: true })
      }

      if (route === 'lock') {
        const file = lockPath(q.get('name') ?? '')
        const owner = q.get('owner') ?? ''
        if (!owner) throw new DrivePathError('owner is required')
        const now = Date.now()
        const held: LockFile | null = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as LockFile) : null
        if (req.method === 'POST') {
          if (held && held.owner !== owner && held.expires > now) return send(res, 423, { owner: held.owner, expires: held.expires })
          const ttl = Math.min(Math.max(Number(q.get('ttl')) || 30_000, 1_000), 10 * 60_000)
          atomicWrite(file, JSON.stringify({ owner, expires: now + ttl }))
          return send(res, 200, { ok: true })
        }
        if (req.method === 'DELETE') {
          if (held && held.owner === owner) unlinkSync(file)
          return send(res, 200, { ok: true })
        }
      }

      return send(res, 405, { error: 'unsupported' })
    } catch (e) {
      if (e instanceof DrivePathError) return send(res, 400, { error: e.message })
      return send(res, 500, { error: (e as Error).message })
    }
  }
}
