// Local database: IndexedDB in this browser. Stores: kv (settings, misc), met (items you've met),
// cards (SRS cards), sents (sentence reading history), log (every answer, keyed by k = time:card),
// edits (your own meanings and notes for items, keyed by item id).
const NAME = 'konda'
const STORES = { kv: null, met: 'id', cards: 'id', sents: 'id', log: 'k', edits: 'id' }
let dbp

function open() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 2)
    r.onupgradeneeded = () => {
      for (const [s, key] of Object.entries(STORES)) {
        if (r.result.objectStoreNames.contains(s)) continue
        r.result.createObjectStore(s, key ? { keyPath: key } : undefined)
      }
    }
    r.onsuccess = () => resolve(r.result)
    r.onerror = () => reject(r.error)
  })
  return dbp
}
const done = (tx) => new Promise((res, rej) => {
  tx.oncomplete = () => res()
  tx.onerror = tx.onabort = () => rej(tx.error)
})
const all = (store) => new Promise((res, rej) => {
  const r = store.getAll()
  r.onsuccess = () => res(r.result)
  r.onerror = () => rej(r.error)
})

export async function load() {
  const db = await open()
  const tx = db.transaction(Object.keys(STORES), 'readonly')
  const kv = (key, fallback) => new Promise((res) => {
    const r = tx.objectStore('kv').get(key)
    r.onsuccess = () => res(r.result ?? fallback)
    r.onerror = () => res(fallback)
  })
  const [settings, epoch, dead, met, cards, sents, log, edits] = await Promise.all([
    kv('settings', {}),
    kv('epoch', 0),
    kv('dead', {}),
    all(tx.objectStore('met')),
    all(tx.objectStore('cards')),
    all(tx.objectStore('sents')),
    all(tx.objectStore('log')),
    all(tx.objectStore('edits')),
  ])
  return { settings, epoch, dead, met, cards, sents, log, edits }
}

/**
 * Write a batch of changes in one transaction: { met:[], cards:[], sents:[], log:[], settings }.
 * Rows are stamped with `w` (write time) and deletions leave tombstones, so syncing with another
 * device can tell which copy is newer (see merge.js).
 */
export async function save(ch) {
  const db = await open()
  const now = Date.now()
  for (const x of [...(ch.met ?? []), ...(ch.cards ?? []), ...(ch.sents ?? []), ...(ch.edits ?? [])]) x.w = now
  if (ch.settings) ch.settings._at = now
  const tx = db.transaction(Object.keys(STORES), 'readwrite')
  const deleted = [...(ch.deleteMet ?? []).map((id) => `met:${id}`), ...(ch.deleteCards ?? []).map((id) => `cards:${id}`), ...(ch.deleteLog ?? []).map((k) => `log:${k}`), ...(ch.deleteEdits ?? []).map((id) => `edits:${id}`)]
  if (deleted.length) {
    const kv = tx.objectStore('kv')
    const r = kv.get('dead')
    r.onsuccess = () => kv.put({ ...(r.result ?? {}), ...Object.fromEntries(deleted.map((k) => [k, now])) }, 'dead')
  }
  for (const m of ch.met ?? []) tx.objectStore('met').put(m)
  for (const c of ch.cards ?? []) tx.objectStore('cards').put(c)
  for (const s of ch.sents ?? []) tx.objectStore('sents').put(s)
  for (const l of ch.log ?? []) tx.objectStore('log').put(l)
  for (const x of ch.edits ?? []) tx.objectStore('edits').put(x)
  for (const id of ch.deleteEdits ?? []) tx.objectStore('edits').delete(id)
  if (ch.settings) tx.objectStore('kv').put(ch.settings, 'settings')
  for (const id of ch.deleteMet ?? []) tx.objectStore('met').delete(id)
  for (const id of ch.deleteCards ?? []) tx.objectStore('cards').delete(id)
  for (const k of ch.deleteLog ?? []) tx.objectStore('log').delete(k)
  await done(tx)
}

export async function exportAll() {
  return { app: 'Konda', version: 1, exportedAt: new Date().toISOString(), ...(await load()) }
}

/** Replace everything with `dump` (its epoch and tombstones too, when it has them). */
export async function replaceAll(dump) {
  const lists = ['met', 'cards', 'sents', 'log', 'edits']
  // Backups from before edits existed have no edits list.
  dump = { ...dump, edits: dump.edits ?? [] }
  if (!lists.every((s) => Array.isArray(dump[s]) && dump[s].every((row) => row?.[STORES[s]] != null))) {
    throw new Error('Incomplete Konda backup')
  }
  const db = await open()
  const tx = db.transaction(Object.keys(STORES), 'readwrite')
  try {
    for (const s of Object.keys(STORES)) tx.objectStore(s).clear()
    for (const s of lists) for (const row of dump[s]) tx.objectStore(s).add(row)
    tx.objectStore('kv').put(dump.settings ?? {}, 'settings')
    tx.objectStore('kv').put(dump.epoch ?? 0, 'epoch')
    tx.objectStore('kv').put(dump.dead ?? {}, 'dead')
  } catch (err) {
    tx.abort()
    throw err
  }
  await done(tx)
}

/** Rows from a sync merge, written as they are (no new write stamps), plus deletions and tombstones. */
export async function putRaw(ch, dead) {
  const db = await open()
  const tx = db.transaction(Object.keys(STORES), 'readwrite')
  for (const s of ['met', 'cards', 'sents', 'log', 'edits']) {
    for (const row of ch[s] ?? []) tx.objectStore(s).put(row)
    for (const key of ch[`gone_${s}`] ?? []) tx.objectStore(s).delete(key)
  }
  if (ch.settings) tx.objectStore('kv').put(ch.settings, 'settings')
  if (dead) tx.objectStore('kv').put(dead, 'dead')
  await done(tx)
}

export async function persist() {
  try {
    return await navigator.storage?.persist?.()
  } catch {
    return false
  }
}
