// Local database: IndexedDB in this browser. Stores: kv (settings, misc), met (items you've met),
// cards (SRS cards), sents (sentence reading history), log (every answer, keyed by k = time:card).
const NAME = 'konda'
const STORES = { kv: null, met: 'id', cards: 'id', sents: 'id', log: 'k' }
let dbp

function open() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, 1)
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
  const [settings, met, cards, sents, log] = await Promise.all([
    new Promise((res) => {
      const r = tx.objectStore('kv').get('settings')
      r.onsuccess = () => res(r.result ?? {})
      r.onerror = () => res({})
    }),
    all(tx.objectStore('met')),
    all(tx.objectStore('cards')),
    all(tx.objectStore('sents')),
    all(tx.objectStore('log')),
  ])
  return { settings, met, cards, sents, log }
}

/** Write a batch of changes in one transaction: { met:[], cards:[], sents:[], log:[], settings }. */
export async function save(ch) {
  const db = await open()
  const tx = db.transaction(Object.keys(STORES), 'readwrite')
  for (const m of ch.met ?? []) tx.objectStore('met').put(m)
  for (const c of ch.cards ?? []) tx.objectStore('cards').put(c)
  for (const s of ch.sents ?? []) tx.objectStore('sents').put(s)
  for (const l of ch.log ?? []) tx.objectStore('log').put(l)
  if (ch.settings) tx.objectStore('kv').put(ch.settings, 'settings')
  for (const id of ch.deleteMet ?? []) tx.objectStore('met').delete(id)
  for (const id of ch.deleteCards ?? []) tx.objectStore('cards').delete(id)
  for (const k of ch.deleteLog ?? []) tx.objectStore('log').delete(k)
  await done(tx)
}

export async function exportAll() {
  return { app: 'Konda', version: 1, exportedAt: new Date().toISOString(), ...(await load()) }
}

export async function replaceAll(dump) {
  const lists = ['met', 'cards', 'sents', 'log']
  if (!lists.every((s) => Array.isArray(dump[s]) && dump[s].every((row) => row?.[STORES[s]] != null))) {
    throw new Error('Incomplete Konda backup')
  }
  const db = await open()
  const tx = db.transaction(Object.keys(STORES), 'readwrite')
  try {
    for (const s of Object.keys(STORES)) tx.objectStore(s).clear()
    for (const s of lists) for (const row of dump[s]) tx.objectStore(s).add(row)
    tx.objectStore('kv').put(dump.settings ?? {}, 'settings')
  } catch (err) {
    tx.abort()
    throw err
  }
  await done(tx)
}

export async function persist() {
  try {
    return await navigator.storage?.persist?.()
  } catch {
    return false
  }
}
