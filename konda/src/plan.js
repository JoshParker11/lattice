// Everything the app decides, as pure functions over (data, state, now): what's new next, which
// sentence to meet it in, the study queue, which sentences to read, and progress numbers.
import { AGAIN, DAY, addDays, answer, dayKey, dayStart, newCard, recallNow } from './srs.js'

export const SETTINGS = {
  newPerDay: 20,
  brake: 250, // reviews due today above this: new words halve
  retention: 0.9,
  production: 'review', // when the English → Telugu card starts: 'review' (after the first successful review), 'graduate', 'meet'
  script: 'both', // 'both' | 'rom' | 'te'
  autoplay: true,
  voice: '',
  rate: 0.9,
  dayHour: 4,
  readSize: 15,
}
const MAX_IN_FLIGHT = 10
const LEARN_AHEAD = 20 * 60_000

export const sentKey = (rom) => rom.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()

export function indexData(raw) {
  const items = raw.items
  const byId = new Map(items.map((it, i) => [it.id, i]))
  const inSent = items.map(() => [])
  raw.sentences.forEach((s, si) => s.w.forEach((i) => inSent[i].push(si)))
  const via = items.map(() => [])
  items.forEach((it, i) => {
    if (it.via && byId.has(it.via)) via[byId.get(it.via)].push(i)
  })
  const keys = raw.sentences.map((s) => sentKey(s.r))
  const words = items.filter((it) => it.k === 'w').length
  return { ...raw, items, byId, inSent, via, keys, words }
}

export function emptyState(settings = {}) {
  return { settings: { ...SETTINGS, ...settings }, met: new Map(), cards: new Map(), sents: new Map(), log: [] }
}

export const isMet = (data, st, i) => st.met.has(data.items[i].id)
export function metSet(data, st) {
  const out = new Set()
  data.items.forEach((it, i) => st.met.has(it.id) && out.add(i))
  return out
}

/** The next `n` items in learning order not met yet (grammar carried by a word comes with that word). */
export function upcoming(data, st, n = 1) {
  const out = []
  for (let i = 0; i < data.items.length && out.length < n; i++) {
    const it = data.items[i]
    if (st.met.has(it.id) || (it.via && data.byId.has(it.via) && !st.met.has(it.via))) continue
    out.push(i)
  }
  return out
}

const cardId = (item, dir) => `${item}|${dir}`

/** Changes from meeting item `i`: met entries (with any grammar it carries) and its new cards. */
export function meet(data, st, i, now, how = 'meet') {
  const it = data.items[i]
  const met = [{ id: it.id, at: now, how, ...(it.k === 'w' ? { word: 1 } : {}) }]
  for (const g of data.via[i]) if (!st.met.has(data.items[g].id)) met.push({ id: data.items[g].id, at: now, how })
  const cards = []
  if (it.k === 'w') {
    const r = st.cards.get(cardId(it.id, 'r')) ?? newCard(cardId(it.id, 'r'), it.id, 'r', now)
    if (how === 'known') {
      cards.push(answer(r, 4, now, opts(st)).card)
      cards.push(answer(newCard(cardId(it.id, 'p'), it.id, 'p', now), 4, now, opts(st)).card)
    } else {
      // First retrieval a minute later, after the next new item, not straight away.
      cards.push(st.cards.has(r.id) ? r : { ...r, due: now + 60_000 })
      if (st.settings.production === 'meet') cards.push(newCard(cardId(it.id, 'p'), it.id, 'p', now + 60_000))
    }
  }
  return { met, cards }
}

/** Mark items you already know (from before using Konda): reviews spread over the next days. */
export function markKnown(data, st, idxs, now) {
  const met = []
  const cards = []
  idxs.forEach((i, n) => {
    const it = data.items[i]
    if (st.met.has(it.id)) return
    met.push({ id: it.id, at: now, how: 'known' })
    if (it.k !== 'w') return
    for (const dir of ['r', 'p']) {
      const c = newCard(cardId(it.id, dir), it.id, dir, now)
      Object.assign(c, { state: 'review', S: 4, D: 5, last: now, reps: 1, ivl: 1 + ((n + (dir === 'p' ? 2 : 0)) % 5) })
      c.due = addDays(dayStart(now, st.settings.dayHour), c.ivl)
      cards.push(c)
    }
  })
  return { met, cards }
}

export const opts = (st) => ({ retention: st.settings.retention, dayHour: st.settings.dayHour })

/** Unknown items in sentence `si`, not counting `self` (and the grammar `self` brings). */
export function novelty(data, si, known, self = -1) {
  const allow = self >= 0 ? new Set([self, ...data.via[self]]) : new Set()
  return data.sentences[si].w.filter((x) => !known.has(x) && !allow.has(x))
}

/**
 * Sentences to meet item `i` in: the best one where it's the only new thing, and a second, different
 * context. Prefers the tutor's sentences, 4–7 words, and sentences that reuse recently learned items.
 */
export function introFor(data, st, i, now = Date.now()) {
  const known = metSet(data, st)
  const recent = new Set([...st.met.values()].filter((m) => now - m.at < 2 * DAY).map((m) => data.byId.get(m.id)))
  const seen = new Set([...st.met.values()].map((m) => m.sent).filter(Boolean))
  const scored = data.inSent[i].map((si) => {
    const s = data.sentences[si]
    const n = novelty(data, si, known, i).length
    const len = s.k.length
    const reuse = s.w.filter((x) => recent.has(x)).length
    const score = -n * 10 + (s.v ? 2 : 0) - Math.abs(len - 5) * 0.6 + Math.min(reuse, 2) * 0.8 - (seen.has(data.keys[si]) ? 3 : 0) - (len < 2 ? 4 : 0)
    return { si, n, score }
  })
  scored.sort((a, b) => b.score - a.score || a.si - b.si)
  const main = scored[0]
  const shape = (si) => data.sentences[si].k.map(([w]) => w).join(',')
  const extra = scored.find((x) => x !== main && x.n === 0 && x.si !== main?.si && shape(x.si) !== shape(main.si) && data.sentences[x.si].k.length >= 2)
  return { main: main?.si ?? -1, mainNew: main?.n ?? 0, extra: extra?.si ?? -1 }
}

// A just-met word's Telugu → English card is in flight like a learning card; new English → Telugu cards wait in the day's reviews.
const isLearning = (c) => c.state === 'learning' || c.state === 'relearning' || (c.state === 'new' && c.dir === 'r')

export function today(st, now) {
  const start = dayStart(now, st.settings.dayHour)
  let newWords = 0
  for (const m of st.met.values()) if (m.how === 'meet' && m.at >= start && m.word) newWords++
  let reviews = 0
  let again = 0
  for (const l of st.log) if (l.t >= start) {
    reviews++
    if (l.g === AGAIN) again++
  }
  return { newWords, reviews, again, start }
}

export function dueToday(st, now) {
  const end = addDays(dayStart(now, st.settings.dayHour), 1)
  return [...st.cards.values()].filter((c) => !c.suspended && ((c.state === 'review' && c.due < end) || (c.state === 'new' && c.dir === 'p')))
}

/** New words allowed today: the daily target, halved while reviews pile up (the load brake). */
export function newBudget(st, now) {
  const due = dueToday(st, now).length + today(st, now).reviews
  const braking = due > st.settings.brake
  return { budget: braking ? Math.floor(st.settings.newPerDay / 2) : st.settings.newPerDay, braking }
}

/**
 * The next thing to study. Learning cards that are due come first (1 and 10 minute steps), then new
 * items interleaved with the day's reviews so both finish together, then learning cards a little early.
 */
export function nextStep(data, st, now, sess = { sinceNew: 99, recent: new Map() }) {
  const cards = [...st.cards.values()].filter((c) => !c.suspended)
  const sibRecent = (c) => (sess.recent.get(c.item) ?? -Infinity) > now - 10 * 60_000
  const learning = cards.filter(isLearning).sort((a, b) => a.due - b.due)
  const dueLearning = learning.filter((c) => c.due <= now)
  if (dueLearning.length) {
    const c = dueLearning.find((x) => x.id !== sess.last) ?? dueLearning[0]
    return { type: 'card', card: c }
  }
  const reviews = dueToday(st, now)
  const { budget, braking } = newBudget(st, now)
  const left = budget + (sess.bonus ?? 0) - today(st, now).newWords
  const next = upcoming(data, st, 1)[0]
  const grammarNext = next !== undefined && data.items[next].k === 'g'
  const canNew = next !== undefined && (left > 0 || (grammarNext && today(st, now).newWords > 0 && left >= 0)) && learning.length < MAX_IN_FLIGHT
  const ratio = reviews.length && left > 0 ? Math.min(5, Math.max(1, Math.floor(reviews.length / left))) : 1
  if (canNew && (!reviews.length || sess.sinceNew >= ratio)) return { type: 'meet', item: next, braking }
  if (reviews.length) {
    const pool = reviews.filter((c) => !sibRecent(c) && c.id !== sess.last)
    const from = pool.length ? pool : reviews
    // Shuffled, not in due order: the order of a session shouldn't become part of the memory.
    const c = from[Math.floor((sess.rand ?? Math.random)() * from.length)]
    return { type: 'card', card: c }
  }
  if (canNew) return { type: 'meet', item: next, braking }
  const ahead = learning.find((c) => c.due <= now + LEARN_AHEAD)
  if (ahead) return { type: 'card', card: ahead, early: true }
  if (learning.length) return { type: 'wait', until: learning[0].due }
  return { type: 'done', left: Math.max(0, left), braking, more: next !== undefined }
}

/** Answer a card; also starts the English → Telugu card when its time comes. */
export function grade(st, card, g, now) {
  const { card: c, log } = answer(card, g, now, opts(st))
  const out = { cards: [c], log: { ...log, k: `${now}:${c.id}` } }
  if (c.dir === 'r') {
    const pid = cardId(c.item, 'p')
    const when = st.settings.production
    const ready = (when === 'review' && card.state === 'review' && g > AGAIN) || (when === 'graduate' && c.state === 'review')
    if (ready && !st.cards.has(pid)) out.cards.push(newCard(pid, c.item, 'p', now))
  }
  return out
}

/** A word looked up while reading: if it isn't due soon, bring its card forward to tomorrow. */
export function lookedUp(st, itemId, now) {
  const c = st.cards.get(cardId(itemId, 'r'))
  if (!c || c.state !== 'review') return null
  const tomorrow = addDays(dayStart(now, st.settings.dayHour), 1)
  return c.due > tomorrow ? { ...c, due: tomorrow } : null
}

/**
 * Sentences to read: every word and pattern already met. Weighted toward the newest words and
 * patterns and the weakest cards, never the same sentence twice in a day, and interleaved so two
 * sentences in a row don't share a word or pattern when that can be avoided.
 */
export function readingSet(data, st, now, { n = 15, focus = 'all', mode = 'read', rand = Math.random } = {}) {
  const known = metSet(data, st)
  const metAt = new Map([...st.met.values()].map((m) => [data.byId.get(m.id), m.at]))
  const weak = (i) => {
    const c = st.cards.get(cardId(data.items[i].id, 'r'))
    return c ? 1 - recallNow(c, now) : 0
  }
  let pool = []
  data.sentences.forEach((s, si) => {
    if (!s.w.length || !s.w.every((x) => known.has(x))) return
    if (mode !== 'read' && s.k.length < 2) return
    if (typeof focus === 'number' && !s.w.includes(focus)) return
    if (focus === 'week' && !s.w.some((x) => now - (metAt.get(x) ?? 0) < 7 * DAY)) return
    const stat = st.sents.get(data.keys[si])
    const fresh = s.w.filter((x) => now - (metAt.get(x) ?? 0) < 3 * DAY).length
    const newGrammar = s.w.some((x) => data.items[x].k === 'g' && now - (metAt.get(x) ?? 0) < 7 * DAY)
    const score =
      2 * Math.min(fresh, 2) + (newGrammar ? 1.5 : 0) + s.w.reduce((a, x) => a + weak(x), 0) + (s.v ? 0.3 : 0) - 0.7 * (stat?.n ?? 0) - (stat && now - stat.last < DAY ? 5 : 0) + rand() * 0.8
    pool.push({ si, score })
  })
  pool.sort((a, b) => b.score - a.score)
  pool = pool.slice(0, n * 4)
  const out = []
  while (out.length < n && pool.length) {
    const prev = out.length ? new Set(data.sentences[out[out.length - 1]].w) : new Set()
    let k = pool.findIndex((p) => !data.sentences[p.si].w.some((x) => prev.has(x)))
    if (k < 0) k = 0
    out.push(pool[k].si)
    pool.splice(k, 1)
  }
  return out
}

/** Typed romanization vs the answer: 'exact', 'close' (a slip: doubled letter, dh/d, th/t, one letter) or 'wrong'. */
export function compareRom(typed, expected) {
  const clean = (s) => s.toLowerCase().replace(/[^a-z]/g, '')
  const a = clean(typed)
  const b = clean(expected)
  if (!a) return 'empty'
  if (a === b) return 'exact'
  const loose = (s) => s.replace(/dh/g, 'd').replace(/th/g, 't').replace(/(.)\1+/g, '$1').replace(/y/g, 'i')
  if (loose(a) === loose(b) || lev(a, b) <= 1) return 'close'
  return 'wrong'
}
function lev(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

/** Share of the target video's words you'd recognise: met, and solid (in review, recall ≥ 90% now). */
export function coverage(data, st, now) {
  const v = data.video
  if (!v) return null
  let met = v.free
  let solid = v.free
  for (const [k, n] of Object.entries(v.items)) {
    const it = data.items[Number(k)]
    if (!it || !st.met.has(it.id)) continue
    met += n
    const c = st.cards.get(cardId(it.id, 'r'))
    if (c && c.state === 'review' && recallNow(c, now) >= 0.9) solid += n
  }
  const all = Object.values(v.items).reduce((a, b) => a + b, 0) + v.free
  return { met: met / v.total, solid: solid / v.total, baseline: all / v.total, free: v.free / v.total, title: v.title }
}

/** Per-day history (new words met, reviews, recall rate on review cards) for the last `days` days. */
export function history(data, st, now, days = 30) {
  const out = new Map()
  for (let d = days - 1; d >= 0; d--) out.set(dayKey(addDays(now, -d), st.settings.dayHour), { newWords: 0, grammar: 0, reviews: 0, recalled: 0, tested: 0 })
  for (const m of st.met.values()) {
    const row = out.get(dayKey(m.at, st.settings.dayHour))
    if (!row || m.how !== 'meet') continue
    const it = data.items[data.byId.get(m.id)]
    if (it?.k === 'w') row.newWords++
    else row.grammar++
  }
  for (const l of st.log) {
    const row = out.get(dayKey(l.t, st.settings.dayHour))
    if (!row) continue
    row.reviews++
    if (l.from === 'review') {
      row.tested++
      if (l.g > AGAIN) row.recalled++
    }
  }
  return [...out].map(([day, r]) => ({ day, ...r }))
}

/** Reviews falling due on each of the next `days` days (today includes anything overdue). */
export function forecast(st, now, days = 14) {
  const start = dayStart(now, st.settings.dayHour)
  const out = Array(days).fill(0)
  for (const c of st.cards.values()) {
    if (c.suspended) continue
    if (c.state === 'new' || isLearning(c)) {
      out[0]++
      continue
    }
    const d = Math.max(0, Math.round((dayStart(c.due, st.settings.dayHour) - start) / DAY))
    if (d < days) out[d]++
  }
  return out
}

export function summary(data, st, now) {
  let words = 0
  let grammar = 0
  let solid = 0
  for (const [i, it] of data.items.entries()) {
    if (!st.met.has(it.id)) continue
    if (it.k === 'g') grammar++
    else {
      words++
      const c = st.cards.get(cardId(it.id, 'r'))
      if (c && c.state === 'review' && c.S >= 7 && recallNow(c, now) >= 0.85) solid++
    }
    void i
  }
  const tested = st.log.filter((l) => l.from === 'review' && now - l.t < 7 * DAY)
  const recall = tested.length ? tested.filter((l) => l.g > AGAIN).length / tested.length : null
  return { words, grammar, solid, totalWords: data.words, totalGrammar: data.items.length - data.words, recall, tested: tested.length }
}

/** Items you already know according to a Lattice progress snapshot (words and grammar you've answered right). */
export function fromSnapshot(data, snap) {
  const out = new Set()
  const teOf = new Map()
  const romOf = new Map()
  data.items.forEach((it, i) => {
    if (it.k !== 'w') return
    teOf.set(it.te, i)
    romOf.set(it.rom.toLowerCase(), i)
  })
  const okStage = (s) => ['developing', 'usable', 'stable', 'retained', 'productive', 'recognized'].includes(s)
  for (const w of snap.words ?? []) if (okStage(w.stage) && teOf.has(w.te)) out.add(teOf.get(w.te))
  for (const f of snap.wordForms ?? []) if (okStage(f.stage) && romOf.has(String(f.headword).toLowerCase())) out.add(romOf.get(String(f.headword).toLowerCase()))
  const labelTo = new Map()
  data.items.forEach((it, i) => it.k === 'g' && Object.values(it.cells ?? {}).forEach((l) => labelTo.set(l, i)))
  for (const g of snap.grammar ?? []) if (okStage(g.stage) && labelTo.has(g.label)) out.add(labelTo.get(g.label))
  // Grammar a known word carries comes with it.
  for (const i of [...out]) for (const g of data.via[i]) out.add(g)
  return [...out].sort((a, b) => a - b)
}
