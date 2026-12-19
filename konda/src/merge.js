// Merging two copies of Konda's progress (this device and the one in Google Drive), so studying on
// a phone and a computer never overwrites either. Pure: (a, b) → merged.
//
// - Rows (met, cards, sents, edits) carry `w`, when this device last wrote them: the later write wins.
//   Rows from before sync have no `w`; then a card's last review (or more reps) decides.
// - The answer log is append-only: the union of both, keyed by `k`.
// - Deletions (undo, "forget", resetting a word) leave tombstones in `dead` (key → time), so a
//   merge doesn't bring a deleted row back; a row written after the deletion survives it.
// - `epoch` changes only on "Reset all": the copy with the later epoch replaces the other.
// - Settings: the later `_at` wins.

const STORES = { met: 'id', cards: 'id', sents: 'id', log: 'k', edits: 'id' }
const DEAD_DAYS = 60

const rowTime = (store, r) => r.w ?? (store === 'cards' ? r.last ?? r.created ?? 0 : store === 'met' ? r.at ?? 0 : r.last ?? 0)

function newer(store, a, b) {
  const ta = rowTime(store, a)
  const tb = rowTime(store, b)
  if (ta !== tb) return ta > tb ? a : b
  if (store === 'cards' && (a.reps ?? 0) !== (b.reps ?? 0)) return (a.reps ?? 0) > (b.reps ?? 0) ? a : b
  return a
}

export function emptyDump() {
  return { app: 'Konda', version: 1, epoch: 0, dead: {}, settings: {}, met: [], cards: [], sents: [], log: [], edits: [] }
}

export function mergeDumps(a, b, now = Date.now()) {
  if (!b) return normalize(a)
  if (!a) return normalize(b)
  const ea = a.epoch ?? 0
  const eb = b.epoch ?? 0
  if (ea !== eb) return normalize(ea > eb ? a : b)
  const dead = {}
  for (const d of [a.dead ?? {}, b.dead ?? {}]) for (const [k, t] of Object.entries(d)) if (t > now - DEAD_DAYS * 86_400_000) dead[k] = Math.max(dead[k] ?? 0, t)
  const out = { app: 'Konda', version: 1, epoch: ea, dead }
  for (const [store, key] of Object.entries(STORES)) {
    const rows = new Map()
    for (const r of [...(a[store] ?? []), ...(b[store] ?? [])]) {
      const id = r?.[key]
      if (id == null) continue
      const prev = rows.get(id)
      rows.set(id, prev ? newer(store, prev, r) : r)
    }
    out[store] = [...rows.values()].filter((r) => {
      const t = dead[`${store}:${r[key]}`]
      return t == null || (store !== 'log' && rowTime(store, r) > t)
    })
    out[store].sort((x, y) => (String(x[key]) < String(y[key]) ? -1 : String(x[key]) > String(y[key]) ? 1 : 0))
  }
  const sa = a.settings ?? {}
  const sb = b.settings ?? {}
  out.settings = (sb._at ?? 0) > (sa._at ?? 0) ? sb : sa
  return out
}

function normalize(d) {
  return mergeDumps({ ...emptyDump(), ...d }, { ...emptyDump(), epoch: d.epoch ?? 0 })
}

/** The parts that matter for "did anything change" (key order and export time ignored). */
export function fingerprint(d) {
  const n = normalize(d)
  return JSON.stringify([n.epoch, n.dead, n.settings, n.met, n.cards, n.sents, n.log, n.edits], (k, v) =>
    v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((x) => [x, v[x]])) : v,
  )
}
