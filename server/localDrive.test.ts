import { mkdtempSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createDriveHandler, resolveDrivePath } from './localDrive'

let dir: string
let server: Server
let base: string

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'lattice-drive-'))
  const handle = createDriveHandler({ root: dir })
  server = createServer((req, res) => void handle(req, res))
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/drive`
})

afterAll(() => {
  server.close()
  rmSync(dir, { recursive: true, force: true })
})

const put = (p: string, body: string, ifAbsent = false) =>
  fetch(`${base}/file?path=${encodeURIComponent(p)}${ifAbsent ? '&ifAbsent=1' : ''}`, { method: 'PUT', body })

describe('local drive', () => {
  it('rejects paths that escape the root', () => {
    expect(() => resolveDrivePath(dir, '../x')).toThrow()
    expect(() => resolveDrivePath(dir, 'a/../../x')).toThrow()
    expect(() => resolveDrivePath(dir, 'C:/Windows/x')).toThrow()
    expect(() => resolveDrivePath(dir, '')).toThrow()
    expect(resolveDrivePath(dir, 'Speaking/CURRENT.json')).toBe(path.join(dir, 'Speaking', 'CURRENT.json'))
  })

  it('writes, reads and lists files', async () => {
    expect((await put('Speaking/a b/prompt.md', '# hi')).status).toBe(201)
    const r = await fetch(`${base}/file?path=${encodeURIComponent('Speaking/a b/prompt.md')}`)
    expect(await r.text()).toBe('# hi')
    const list = (await (await fetch(`${base}/list?path=Speaking`)).json()) as { name: string; dir: boolean }[]
    expect(list).toEqual([expect.objectContaining({ name: 'a b', dir: true })])
    expect((await fetch(`${base}/file?path=nope.md`)).headers.get('X-Drive-Missing')).toBe('1')
    expect((await put('../escape.md', 'x')).status).toBe(400)
  })

  it('never overwrites with ifAbsent (a stub Muse may have filled)', async () => {
    expect((await put('slot/response.json', '{"status":"final"}', true)).status).toBe(201)
    expect((await put('slot/response.json', '{"status":"empty"}', true)).status).toBe(409)
    const r = await fetch(`${base}/file?path=slot/response.json`)
    expect(await r.text()).toBe('{"status":"final"}')
  })

  it('locks are exclusive until released or expired', async () => {
    const lock = (owner: string, method = 'POST') => fetch(`${base}/lock?name=publish&owner=${owner}&ttl=60000`, { method })
    expect((await lock('tab-a')).status).toBe(200)
    expect((await lock('tab-b')).status).toBe(423)
    expect((await lock('tab-a')).status).toBe(200)
    await lock('tab-a', 'DELETE')
    expect((await lock('tab-b')).status).toBe(200)
  })
})
