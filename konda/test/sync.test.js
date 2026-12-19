import assert from 'node:assert/strict'
import { test } from 'node:test'
import { emptyDump, fingerprint, mergeDumps } from '../src/merge.js'

const dump = (x) => ({ ...emptyDump(), ...x })
const NOW = Date.parse('2026-12-19T12:00:00Z')

test('merging keeps both devices\' work: answers, words met and cards', () => {
  const phone = dump({ met: [{ id: 'a', at: 1, w: 10 }], cards: [{ id: 'a|r', last: 5, reps: 1, w: 10 }], log: [{ k: '10:a|r', t: 10 }] })
  const mac = dump({ met: [{ id: 'b', at: 2, w: 20 }], cards: [{ id: 'b|r', last: 6, reps: 1, w: 20 }], log: [{ k: '20:b|r', t: 20 }] })
  const m = mergeDumps(phone, mac, NOW)
  assert.deepEqual(m.met.map((x) => x.id), ['a', 'b'])
  assert.deepEqual(m.cards.map((x) => x.id), ['a|r', 'b|r'])
  assert.deepEqual(m.log.map((x) => x.k), ['10:a|r', '20:b|r'])
})

test('the same card studied on two devices: the later write wins; without write times, the later review', () => {
  const older = { id: 'a|r', last: 100, reps: 2, w: 100 }
  const later = { id: 'a|r', last: 200, reps: 3, w: 200 }
  assert.equal(mergeDumps(dump({ cards: [later] }), dump({ cards: [older] }), NOW).cards[0].reps, 3)
  assert.equal(mergeDumps(dump({ cards: [older] }), dump({ cards: [later] }), NOW).cards[0].reps, 3)
  const legacyA = { id: 'x|r', last: 50, reps: 1 }
  const legacyB = { id: 'x|r', last: 70, reps: 2 }
  assert.equal(mergeDumps(dump({ cards: [legacyA] }), dump({ cards: [legacyB] }), NOW).cards[0].last, 70)
})

test('an undo or "forget" isn\'t brought back by the other copy, but a later re-learn is kept', () => {
  const t = (x) => NOW - 10_000 + x
  const here = dump({ dead: { 'met:a': t(300), 'cards:a|r': t(300), [`log:${t(250)}:a|r`]: t(300) } })
  const drive = dump({ met: [{ id: 'a', at: t(250), w: t(250) }], cards: [{ id: 'a|r', last: t(250), w: t(250) }], log: [{ k: `${t(250)}:a|r`, t: t(250) }] })
  const m = mergeDumps(here, drive, NOW)
  assert.equal(m.met.length, 0)
  assert.equal(m.cards.length, 0)
  assert.equal(m.log.length, 0)
  const relearned = dump({ met: [{ id: 'a', at: t(400), w: t(400) }] })
  assert.equal(mergeDumps(here, relearned, NOW).met.length, 1)
})

test('tombstones older than 60 days are dropped', () => {
  const old = NOW - 61 * 86_400_000
  assert.deepEqual(mergeDumps(dump({ dead: { 'met:z': old, 'met:y': NOW } }), dump({}), NOW).dead, { 'met:y': NOW })
})

test('"Reset all" (a newer epoch) replaces the other copy; equal epochs merge', () => {
  const reset = dump({ epoch: 500, met: [] })
  const drive = dump({ epoch: 0, met: [{ id: 'a', w: 1 }] })
  assert.equal(mergeDumps(reset, drive, NOW).met.length, 0)
  assert.equal(mergeDumps(drive, reset, NOW).met.length, 0)
  assert.equal(mergeDumps(dump({ epoch: 500 }), dump({ epoch: 500, met: [{ id: 'a', w: 1 }] }), NOW).met.length, 1)
})

test('settings: the later change wins', () => {
  const m = mergeDumps(dump({ settings: { newPerDay: 20, _at: 1 } }), dump({ settings: { newPerDay: 25, _at: 2 } }), NOW)
  assert.equal(m.settings.newPerDay, 25)
})

test('merging is order-blind and settles: merging again changes nothing', () => {
  const a = dump({ met: [{ id: 'b', w: 2 }, { id: 'a', w: 1 }], log: [{ k: '2' }, { k: '1' }] })
  const b = dump({ met: [{ id: 'c', w: 3 }], log: [{ k: '3' }] })
  const ab = mergeDumps(a, b, NOW)
  assert.equal(fingerprint(ab), fingerprint(mergeDumps(b, a, NOW)))
  assert.equal(fingerprint(mergeDumps(ab, b, NOW)), fingerprint(ab))
  assert.equal(fingerprint(mergeDumps(ab, null, NOW)), fingerprint(ab))
  assert.equal(fingerprint({ ...a, exportedAt: 'x' }), fingerprint(a))
})

test('an old backup (no epoch or tombstones) merges cleanly into an empty device', () => {
  const backup = { app: 'Konda', version: 1, exportedAt: 'x', settings: { newPerDay: 20 }, met: [{ id: 'a', at: 1 }], cards: [{ id: 'a|r', last: 1 }], sents: [], log: [{ k: '1:a|r' }] }
  const m = mergeDumps(dump({}), backup, NOW)
  assert.equal(m.met.length, 1)
  assert.equal(m.cards.length, 1)
  assert.equal(m.log.length, 1)
})

// ---------- Google Drive file handling, against a fake Drive ----------

function fakeDrive() {
  const files = new Map()
  let n = 0
  const store = new Map()
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) }
  store.set('konda:google-token', JSON.stringify({ value: 't', expires: Date.now() + 3_600_000 }))
  globalThis.fetch = async (url, init = {}) => {
    const u = new URL(url)
    const ok = (body, status = 200) => ({ ok: true, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) })
    if (u.pathname === '/drive/v3/files' && (init.method ?? 'GET') === 'GET') {
      const qs = u.searchParams.get('q')
      const tag = qs.match(/key='(\w+)' and value='(\w+)'/)
      return ok({ files: [...files.values()].filter((f) => f.appProperties?.[tag[1]] === tag[2]).map((f) => ({ id: f.id })) })
    }
    if (u.pathname === '/drive/v3/files' && init.method === 'POST') {
      const meta = JSON.parse(init.body)
      const f = { id: `f${++n}`, ...meta, body: '' }
      files.set(f.id, f)
      return ok({ id: f.id })
    }
    const id = u.pathname.split('/').pop()
    const f = files.get(id)
    if (!f) return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) }
    if (u.pathname.startsWith('/upload/')) {
      f.body = init.body
      return ok({ id })
    }
    return ok(f.body)
  }
  return files
}

test('Drive: finds or makes Lattice/Konda/konda-progress.json, reads it empty, then round-trips progress', async () => {
  const files = fakeDrive()
  const gd = await import('../src/gdrive.js')
  assert.equal(gd.isSignedIn(), true)
  assert.equal(await gd.readProgress(), null)
  const names = [...files.values()].map((f) => f.name)
  assert.deepEqual(names, ['Lattice', 'Konda', 'konda-progress.json'])
  const [root, folder, file] = [...files.values()]
  assert.deepEqual(folder.parents, [root.id])
  assert.deepEqual(file.parents, [folder.id])
  await gd.writeProgress(dump({ met: [{ id: 'a', w: 1 }] }))
  assert.equal((await gd.readProgress()).met[0].id, 'a')
  // Deleted in Drive: found missing, made again, no error.
  files.delete(file.id)
  assert.equal(await gd.readProgress(), null)
  assert.equal([...files.values()].filter((f) => f.name === 'konda-progress.json').length, 1)
})

test('your own meanings merge like other rows: the later edit wins, a reset stays reset', () => {
  const now = Date.now()
  const a = { ...emptyDump(), edits: [{ id: 'te.x', en: 'old', note: '', w: now - 5000 }] }
  const b = { ...emptyDump(), edits: [{ id: 'te.x', en: 'new', note: 'n', w: now - 1000 }] }
  assert.equal(mergeDumps(a, b, now).edits[0].en, 'new')
  assert.equal(mergeDumps(b, a, now).edits[0].en, 'new')
  const reset = { ...emptyDump(), dead: { 'edits:te.x': now - 500 } }
  assert.equal(mergeDumps(b, reset, now).edits.length, 0)
  // A backup from before edits existed still merges.
  const old = { ...emptyDump() }
  delete old.edits
  assert.equal(mergeDumps(old, b, now).edits.length, 1)
})
