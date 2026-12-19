// Builds data/konda.json for the Konda study app from the Lattice baseline working copy.
//
//   node build/build.mjs        (see README: runs this file with the Lattice copy's tsx)
//
// Every candidate sentence (tutor sentences, lesson models, the baseline word frames, Lesson 3 lines and
// the exit-test pool) is run through Lattice's own analyzer, so each sentence knows exactly which
// headwords and which grammar constructions it uses. The learning order is then built greedily so
// that, wherever possible, each new item (a word or a grammar pattern) can be met in a sentence in
// which it is the only new thing.

import fs from 'node:fs'
import path from 'node:path'

const LATTICE = path.resolve(process.env.LATTICE_DIR ?? path.join(import.meta.dirname, '..', '..', 'lattice-baseline'))
const OUT = path.join(import.meta.dirname, '..', 'data', 'konda.json')
const lat = (p: string) => path.join(LATTICE, p)
const imp = (p: string) => import('file:///' + lat(p).replace(/\\/g, '/'))

await imp('scripts/content/catalog.ts')
await imp('scripts/content/baseline/register.ts')
const LX = await imp('scripts/content/lexicon.ts')
const { analyze, scriptOf, tokensOf, isDraftLine, corpus, FORMS, EXT } = LX
const { framesFor } = await imp('scripts/content/baseline/words.ts')
const { VOCAB } = await imp('scripts/content/baseline/vocab.ts')
const { VERBS3 } = await imp('scripts/content/baseline/verbs.ts')
const { LESSON3, LESSON3_EXIT } = await imp('scripts/content/baseline/lesson3.ts')

const readJson = (p: string) => JSON.parse(fs.readFileSync(lat(p), 'utf8'))
const CUR = 'content/curriculum/te/'
const lexemes: any[] = readJson(CUR + 'lexemes.json').lexemes
const cons = readJson(CUR + 'constructions.json')
const lessons = [1, 2, 3, 4].map((n) => readJson(`${CUR}lesson-0${n}.json`))
const exitPool = readJson(CUR + 'exit-test.json')

// ---------- items: words (headwords + phrases) and grammar (constructions) ----------
const cellToCons = new Map<string, string>()
const cellLabel = new Map<string, string>()
for (const c of cons.cells) {
  cellToCons.set(c.id, c.constructionId)
  cellLabel.set(c.id, c.label)
}
for (const c of cons.constructions) for (const id of c.cellIds) if (!cellToCons.has(id)) cellToCons.set(id, c.id)
const consById = new Map<string, any>(cons.constructions.map((c: any) => [c.id, c]))
const consOf = (cell: string) => cellToCons.get(cell) ?? (consById.has(cell) ? cell : undefined)

const learnable = lexemes.filter((l) => l.id.startsWith('te.lex.') || l.id.startsWith('te.chunk.'))
const free = (id: string) => id.startsWith('te.loan.') || id.startsWith('te.morph.')
const vocabById = new Map<string, any>(VOCAB.map((v: any) => [v.id, v]))
const verbById = new Map<string, any>(VERBS3.map((v: any) => [v.id, v]))

// Key forms for verb cards: I did / I'm doing / I'll do / I won't, having done, must.
const KEY_FORMS: [string, (f: any) => boolean][] = [
  ['past · I', (f) => f.tense === 'past' && !f.neg && !f.question && f.persons.includes('1sg')],
  ['now · I', (f) => f.tense === 'progressive' && !f.neg && !f.question && f.persons.includes('1sg')],
  ['future · I', (f) => f.tense === 'future' && !f.neg && !f.question && f.persons.includes('1sg')],
  ["won't · I", (f) => f.tense === 'future' && f.neg && !f.question && f.persons.includes('1sg')],
]
const EXT_KEYS: [string, string][] = [['te.chain', 'having done, then…'], ['te.must', 'must']]
const capw = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
function keyForms(id: string): [string, string, string][] {
  const out: [string, string, string][] = []
  const forms = [...FORMS].filter(([, f]: any) => f.lexemeId === id)
  for (const [label, ok] of KEY_FORMS) {
    const hit: any = forms.find(([, f]) => ok(f))
    if (hit) out.push([capw(hit[0]), scriptOf(hit[0]), label])
  }
  for (const [cell, label] of EXT_KEYS) {
    const hit: any = [...EXT].find(([, e]: any) => e.lex === id && e.role === 'verb-form' && e.cells?.includes(cell))
    if (hit) out.push([capw(hit[0]), scriptOf(hit[0]), label])
  }
  return out
}

interface Item {
  id: string
  k: 'w' | 'g'
  rom: string
  te: string
  en: string
  pos?: string
  topic?: string
  tutor?: 1
  forms?: [string, string, string][]
  rule?: string
  note?: string
  cells?: Record<string, string>
  alone?: 1
  lesson?: number
  /** Grammar met together with this word (the word carries it). */
  via?: string
}
const items: Item[] = []
const itemIdx = new Map<string, number>()
const addItem = (it: Item) => {
  itemIdx.set(it.id, items.length)
  items.push(it)
}
for (const l of learnable) {
  const v = vocabById.get(l.id)
  addItem({
    id: l.id,
    k: 'w',
    rom: l.rom,
    te: l.te,
    en: l.gloss,
    pos: l.pos,
    topic: l.topic ?? v?.topic,
    ...(l.validation === 'tutor' ? { tutor: 1 as const } : {}),
    ...(l.pos === 'verb' ? { forms: keyForms(l.id) } : {}),
    // Usage note (literal sense, when it's said), shown with the meaning.
    ...(v?.note ? { note: v.note } : {}),
  })
}
for (const c of cons.constructions) {
  addItem({
    id: c.id,
    k: 'g',
    rom: c.title,
    te: '',
    en: c.title,
    rule: c.rule,
    note: c.explanation,
    cells: Object.fromEntries(c.cellIds.map((id: string) => [id, cellLabel.get(id) ?? id])),
    ...(c.validation === 'tutor' ? { tutor: 1 as const } : {}),
  })
}

// ---------- sentences ----------
const loanGloss = new Map<string, string>()
for (const l of lexemes) if (free(l.id)) loanGloss.set(l.id, l.gloss)
const PARTICLES: Record<string, string> = { ki: 'to, for (-ki)', ku: 'to, for (-ku)', lo: 'in (-lo)', ni: 'object marker (-ni)', ga: '-ly, as (-ga)' }

interface Sent {
  r: string
  t: string
  e: string
  w: number[]
  k: [number, number[], string][]
  v: 0 | 1
  s: string
}
const sentences: Sent[] = []
const seenRom = new Map<string, number>()
const norm = (r: string) => tokensOf(r).join(' ')
const stats = { tried: 0, bad: 0, unmapped: new Set<string>() }

const safe = (r: string) => {
  try {
    return analyze(r)
  } catch {
    return undefined
  }
}
function tokenInfo(tok: string, prev?: string): [number, number[], string] {
  let a: any = safe(capw(tok))
  if (!a && prev) {
    const both = safe(capw(prev) + ' ' + tok)
    const pa = safe(capw(prev))
    if (both && pa) a = { lexemeIds: both.lexemeIds.filter((x: string) => !pa.lexemeIds.includes(x)), cellIds: both.cellIds.filter((x: string) => !pa.cellIds.includes(x)) }
  }
  const lexIds: string[] = a?.lexemeIds ?? []
  const word = lexIds.map((x) => itemIdx.get(x)).find((x) => x !== undefined && items[x].k === 'w')
  const gram = [...new Set((a?.cellIds ?? []).map(consOf).filter(Boolean).map((c: string) => itemIdx.get(c)!))] as number[]
  const labels = (a?.cellIds ?? []).map((c: string) => cellLabel.get(c)).filter(Boolean)
  const loan = lexIds.find(free)
  let gloss = labels.join(', ')
  if (word === undefined) gloss = loan ? loanGloss.get(loan) ?? '' : PARTICLES[tok] ?? gloss
  return [word ?? -1, gram, gloss]
}

function addSentence(rom: string, en: string, source: string, te?: string) {
  if (!rom || !en || /[_{}[\]]/.test(rom)) return
  stats.tried++
  rom = rom.trim().replace(/\s+/g, ' ')
  const key = norm(rom)
  if (!key) return
  let a: any
  let script: string
  try {
    a = analyze(rom)
    script = scriptOf(rom)
  } catch {
    stats.bad++
    return
  }
  const w = new Set<number>()
  for (const id of a.lexemeIds) {
    if (free(id)) continue
    const i = itemIdx.get(id)
    if (i === undefined) stats.unmapped.add(id)
    else w.add(i)
  }
  for (const c of a.cellIds) {
    const cid = consOf(c)
    if (!cid) {
      if (!c.startsWith('te.morph.')) stats.unmapped.add(c)
      continue
    }
    w.add(itemIdx.get(cid)!)
  }
  const toks = rom.split(' ')
  const clean = (t?: string) => t?.toLowerCase().replace(/[.,!?]/g, '')
  const k = toks.map((t, i) => tokenInfo(clean(t)!, clean(toks[i - 1])))
  const v: 0 | 1 = isDraftLine(rom) ? 0 : 1
  const s: Sent = { r: rom, t: te && te.split(' ').length === toks.length ? te : script, e: en.trim(), w: [...w], k, v, s: source }
  const prev = seenRom.get(key)
  if (prev !== undefined) {
    if (v && !sentences[prev].v) sentences[prev] = s
    return
  }
  seenRom.set(key, sentences.length)
  sentences.push(s)
}

for (const it of corpus.items) if (it.kind === 'sentence') addSentence(it.rom, it.en, 'tutor', it.target)
for (const [n, L] of lessons.entries()) for (const m of L.models) addSentence(m.rom, m.en, `lesson ${n + 1}`, m.te)
for (const u of LESSON3) {
  for (const m of u.models) if (m && 'rom' in m) addSentence(m.rom, m.en, 'lesson 3')
  for (const x of u.extras ?? []) if (typeof x.expected === 'string' && x.en) addSentence(x.expected, x.en, 'lesson 3')
}
for (const ls of Object.values(LESSON3_EXIT) as any[]) for (const l of ls) addSentence(l.rom, l.en, 'lesson 3')
for (const s of exitPool.sentences) addSentence(s.rom, s.en, 'exit pool', s.te)
for (const v of VOCAB) if (!v.loanword) for (const f of framesFor({ kind: 'vocab', v })) addSentence(f.rom, f.en, 'frames')
for (const v of VERBS3) for (const f of framesFor({ kind: 'verb', v })) addSentence(f.rom, f.en, 'frames')

// ---------- learning order ----------
// Preference: Lattice's own curriculum order (tutor lessons first, then the interleaved baseline).
const pref = new Map<number, number>()
const units = lessons.flatMap((L, n) => L.units.map((u: any) => ({ ...u, lesson: n + 1 }))).sort((a: any, b: any) => a.order - b.order)
for (const u of units) {
  const ids = [...(u.introduceTargets ?? []).map(consOf), ...(u.introduceLexemes ?? [])]
  for (const id of ids) {
    const i = id ? itemIdx.get(id) : undefined
    if (i === undefined) continue
    if (!pref.has(i)) pref.set(i, pref.size)
    items[i].lesson ??= u.lesson
  }
}
const prio = (i: number) => vocabById.get(items[i].id)?.priority ?? verbById.get(items[i].id)?.priority ?? 2
const leftover = items.map((_, i) => i).filter((i) => !pref.has(i)).sort((a, b) => prio(a) - prio(b))
for (const i of leftover) pref.set(i, pref.size)

const inSent = items.map(() => [] as number[])
sentences.forEach((s, si) => s.w.forEach((i) => inSent[i].push(si)))

const known = new Set<number>()
const order: number[] = []
const pending = new Set(items.map((_, i) => i).filter((i) => inSent[i].length || items[i].k === 'w'))
const unused = items.filter((_, i) => !pending.has(i)).map((it) => it.id)
const novelty = (si: number) => sentences[si].w.filter((i) => !known.has(i))
// A word can bring its own grammar (tho brings "with X", ishtam brings "I like X"): the grammar is
// carried by that word's own token, so meeting both in one sentence is still one new thing.
// Only when the word appears in its own dictionary form (tho, kaani, ithanu): never a verb in a new
// tense, never a pronoun met through another form (nee for nuvvu).
const bare = (s: string) => s.toLowerCase().replace(/[.,!?]/g, '')
const carried = (si: number, i: number) => {
  const roms = sentences[si].r.split(' ')
  return new Set(sentences[si].k.flatMap(([w, g], j) => (w === i && bare(roms[j]) === bare(items[i].rom) ? g : [])))
}
const fits = (si: number, i: number) => {
  const n = novelty(si)
  if (!n.includes(i)) return false
  if (items[i].k === 'g') return n.length === 1
  const c = carried(si, i)
  return n.every((x) => x === i || (items[x].k === 'g' && c.has(x)))
}
const iPlus1 = (i: number) => inSent[i].some((si) => fits(si, i))
const bring = (i: number) => {
  const si = inSent[i].filter((s) => fits(s, i)).sort((a, b) => novelty(a).length - novelty(b).length)[0]
  return si === undefined ? [] : novelty(si).filter((x) => x !== i)
}
// The item that, met first, makes `top` meetable: a sentence has exactly {top, x} new and x is ready now.
const helperFor = (top: number) => {
  const xs = inSent[top].map(novelty).filter((n) => n.length === 2).map((n) => n.find((x) => x !== top)!)
  return [...new Set(xs)].filter(iPlus1).sort((a, b) => pref.get(a)! - pref.get(b)!)[0]
}
const why: Record<string, number> = { phrase: 0, word: 0, helper: 0 }
const WINDOW = 6
let headSince = -1
let head = -1
let alone = 0
const meet = (pick: number) => {
  const together = iPlus1(pick) ? bring(pick) : []
  if (!iPlus1(pick)) {
    items[pick].alone = 1
    alone++
    why[items[pick].pos === 'phrase' ? 'phrase' : 'word']++
  }
  for (const i of [pick, ...together]) {
    if (i !== pick) items[i].via = items[pick].id
    order.push(i)
    known.add(i)
    pending.delete(i)
  }
}
while (pending.size) {
  const byPref = [...pending].sort((a, b) => pref.get(a)! - pref.get(b)!)
  if (byPref[0] !== head) [head, headSince] = [byPref[0], order.length]
  const win = byPref.slice(0, WINDOW)
  const ready = win.filter(iPlus1)
  // Follow the curated order; within a small window, skip ahead to keep each step one new thing and
  // avoid three of a kind in a row. If the head can't be met, bring in the one item that unlocks it.
  if (ready.length && (ready[0] === head || order.length - headSince < 4)) {
    const last = order.slice(-2).map((i) => items[i])
    const same = (i: number) => last.length === 2 && last.every((x) => x.k === items[i].k && (x.k === 'g' || x.topic === items[i].topic || x.pos === items[i].pos))
    meet(ready.find((i) => !same(i)) ?? ready[0])
    continue
  }
  const h = helperFor(head)
  if (h !== undefined) {
    why.helper++
    meet(h)
    continue
  }
  meet(items[head].k === 'w' ? head : (win.find((i) => items[i].k === 'w') ?? head))
}
// Reindex items (and every reference) into learning order.
const newIdx = new Map<number, number>(order.map((old, n) => [old, n]))
const outItems = order.map((old) => items[old])
for (const s of sentences) {
  s.w = s.w.map((i) => newIdx.get(i)!).filter((x) => x !== undefined).sort((a, b) => a - b)
  s.k = s.k.map(([w, g, l]) => [w < 0 ? -1 : newIdx.get(w) ?? -1, g.map((x) => newIdx.get(x)!).filter((x) => x !== undefined), l])
}

// ---------- the target video: Future City transcript coverage ----------
const videoPath = path.join(import.meta.dirname, 'future-city.json')
let video: any = null
if (fs.existsSync(videoPath)) {
  const vj = JSON.parse(fs.readFileSync(videoPath, 'utf8'))
  const teNorm = (t: string) => t.replace(/[\u200c\u200d]/g, '')
  const teToItem = new Map<string, number>()
  for (const [rom, entry] of LX.lexicon as Map<string, any>) {
    const a = safe(capw(rom))
    const id = a?.lexemeIds.find((x: string) => itemIdx.has(x))
    if (id && newIdx.has(itemIdx.get(id)!)) teToItem.set(teNorm(entry.te), newIdx.get(itemIdx.get(id)!)!)
  }
  const SUF = ['లలో', 'లకు', 'లను', 'లతో', 'లని', 'ల్లో', 'లోని', 'నుంచి', 'లు', 'లో', 'కి', 'కు', 'ని', 'ను', 'తో', 'గా', 'ే']
  const lookup = (t: string) => {
    if (teToItem.has(t)) return teToItem.get(t)
    for (const s of SUF) if (t.endsWith(s) && t.length > s.length + 2 && teToItem.has(t.slice(0, -s.length))) return teToItem.get(t.slice(0, -s.length))
    return undefined
  }
  const freeSet = new Set<string>(vj.free)
  const counts = new Map<string, number>()
  let total = 0
  for (const line of vj.lines) {
    for (const m of line.te.matchAll(/\d+|[\u0C00-\u0C7F\u200c\u200d]+/g)) {
      const t = teNorm(m[0])
      total++
      const key = /^\d+$/.test(t) || freeSet.has(t) ? 'free' : String(lookup(t) ?? 'x')
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  video = { title: vj.title, total, free: counts.get('free') ?? 0, unknown: counts.get('x') ?? 0, items: Object.fromEntries([...counts].filter(([k]) => k !== 'free' && k !== 'x')) }
}

const out = { version: 1, builtAt: new Date().toISOString(), source: readJson(CUR + 'lexemes.json').revision, items: outItems, sentences, video }
fs.mkdirSync(path.dirname(OUT), { recursive: true })
fs.writeFileSync(OUT, JSON.stringify(out))
const words = outItems.filter((i) => i.k === 'w').length
console.log(`${words} words, ${outItems.length - words} grammar patterns, ${sentences.length} sentences (${stats.bad} of ${stats.tried} candidates rejected)`)
console.log(`met alone (no one-new-thing sentence available): ${alone} ${JSON.stringify(why)} (${outItems.filter((i) => i.alone).map((i) => i.rom).join(', ')})`)
console.log('grammar met with its word:', outItems.filter((i) => i.via).map((i) => `${i.rom} ← ${i.via}`).join('; '))

if (unused.length) console.log('grammar never seen in a sentence:', unused.join(', '))
if (stats.unmapped.size) console.log('unmapped ids:', [...stats.unmapped].join(', '))
if (video) console.log(`video: ${video.total} tokens, ${video.free} free, ${Object.values(video.items).reduce((a: number, b: any) => a + b, 0)} on the word list`)
if (process.env.ORDER) for (const [n, it] of outItems.entries()) {
  const si = sentences.findIndex((s) => s.w.includes(n) && s.w.every((x) => x <= n) && s.w.filter((x) => x === n || outItems[x].via === it.id).length >= 1)
  console.log(String(n).padStart(3), it.k, it.alone ? 'ALONE' : '     ', it.via ? '+' : ' ', it.rom.padEnd(28), si >= 0 ? sentences[si].r : '')
}
console.log(`wrote ${OUT} (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB)`)
