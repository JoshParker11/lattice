// A tiny key-value wrapper over IndexedDB. One database ("lattice"), one object store ("kv").
// Values are stored by structured clone (no JSON round trip), so a large review log is cheap.
//
// Why not localStorage: its ~5 MB quota is shared by every project page on
// joshparker11.github.io, and the review log grows forever.

const DB = 'lattice'
const STORE = 'kv'

let dbp: Promise<IDBDatabase> | null = null

function open(): Promise<IDBDatabase> {
  dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB is blocked by another tab'))
  })
  return dbp
}

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode)
        const req = fn(tx.objectStore(STORE))
        tx.oncomplete = () => resolve(req.result)
        tx.onerror = () => reject(tx.error)
        tx.onabort = () => reject(tx.error)
      }),
  )
}

export const idbGet = <T>(key: string) => run<T | undefined>('readonly', (s) => s.get(key) as IDBRequest<T | undefined>)
export const idbSet = (key: string, value: unknown) => run('readwrite', (s) => s.put(value, key)).then(() => undefined)
export const idbDel = (key: string) => run('readwrite', (s) => s.delete(key)).then(() => undefined)

/** For tests: forget the open connection so a fresh fake database can be used. */
export function _resetIdb() {
  dbp = null
}
