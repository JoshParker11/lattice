// Lessons 3–4 (the baseline): the interleaved unit sequence, dialogues, word cards and the review list.
//
// Order: each Lesson 3 structure unit is preceded by the words its sentences need, then followed by
// word units (Lesson 4) until the next structure, an even share of what's left each time. Word units
// take the most useful words first (priority 1, then 2, then 3), mix kinds of word, and only take a
// word once two of its practice sentences can be built from what is already taught.

import type { DialogueDef } from '../dialogues'
import { UNITS2 } from '../lesson2'
import { analyze, SURVIVAL } from '../lexicon'
import { UNITS as UNITS1, type UnitDef } from '../units'
import { LESSON3, LESSON3_DIALOGUES } from './lesson3'
import { BASELINE_WORD_ITEMS, GRAMMAR_WORDS, VERBS3, VOCAB } from './register'
import type { VocabEntry } from './types'
import { framesFor, usable, usableFrames, type Word, wordId, wordUnit } from './words'

export const BASELINE_WORDS_DIR = 'content/sets/lattice-baseline-words'
export { BASELINE_WORD_ITEMS }

const norm = (rom: string) => rom.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()

// ── What's known after Lessons 1–2 ──────────────────────────────────────────────────────
const known = new Set<string>([...UNITS1, ...UNITS2].flatMap((u) => [...u.lex, ...u.targets, ...u.supported]))
for (const s of SURVIVAL) known.add(s.id)
const isKnown = (id: string) => known.has(id) || id.startsWith('te.loan.') || id.startsWith('te.morph.')

// ── The word pool, most useful first, kinds interleaved ─────────────────────────────────
const bucketOf = (w: Word) =>
  w.kind === 'verb' ? 'verb'
  : ['thing', 'food', 'drink', 'body'].includes(w.v.frame) ? 'thing'
  : w.v.frame === 'place' ? 'place'
  : w.v.frame === 'person' ? 'person'
  : ['adjective', 'adverb'].includes(w.v.frame) ? 'describe'
  : w.v.frame === 'phrase' || w.v.frame === 'doverb' ? 'phrase'
  : 'other'
/** Connectors are taught by the "joining" structure unit itself. */
export const CONNECTORS = VOCAB.filter((v) => v.frame === 'connector')
const ALL_WORDS: Word[] = [
  // Loanwords (school, bus, time) are free to use anywhere and never counted, so they get no unit of their own.
  ...VOCAB.filter((v) => v.frame !== 'connector' && !v.loanword).map((v): Word => ({ kind: 'vocab', v })),
  ...VERBS3.map((v): Word => ({ kind: 'verb', v })),
]
const POOL: Word[] = []
for (const pr of [1, 2, 3]) {
  const buckets = new Map<string, Word[]>()
  for (const w of ALL_WORDS.filter((x) => x.v.priority === pr)) buckets.set(bucketOf(w), [...(buckets.get(bucketOf(w)) ?? []), w])
  for (let i = 0; ; i++) {
    let added = false
    for (const xs of buckets.values())
      if (xs[i]) {
        POOL.push(xs[i])
        added = true
      }
    if (!added) break
  }
}
const byId = new Map(ALL_WORDS.map((w) => [wordId(w), w]))

const ready = (w: Word, extra: Set<string> = new Set()) => {
  const k = (id: string) => isKnown(id) || extra.has(id)
  if (w.kind === 'vocab' && w.v.frame === 'phrase') return usable(w.v.rom, (id) => id === wordId(w) || k(id))
  return usableFrames(w, k).length >= 3
}

// ── Schedule ─────────────────────────────────────────────────────────────────────────────
const seen = new Set<string>()
const out: UnitDef[] = []
const placed = new Set<string>()
// Words a structure unit teaches itself (question words, the first describing words) aren't word units.
for (const g of LESSON3) for (const id of g.lex) placed.add(id)
let wordCode = 0
function placeWordUnit(words: Word[]) {
  const u = wordUnit({ code: `l4u${String(++wordCode).padStart(2, '0')}`, words, known: isKnown, seen })
  for (const w of words) placed.add(wordId(w))
  for (const t of [...u.lex, ...u.targets]) known.add(t)
  out.push(u)
}
/** Next words that can be practised now: up to six, no more than two of a kind. */
function pick(force: Word[] = []): Word[] {
  const take: Word[] = force.filter((w) => !placed.has(wordId(w))).slice(0, 6)
  const extra = new Set(take.map(wordId))
  const kinds = (b: string) => take.filter((w) => bucketOf(w) === b).length
  const add = (w: Word) => {
    take.push(w)
    extra.add(wordId(w))
  }
  for (const w of POOL) {
    if (take.length >= 6) break
    if (!placed.has(wordId(w)) && !take.includes(w) && kinds(bucketOf(w)) < 2 && ready(w, extra)) add(w)
  }
  for (const w of POOL) {
    if (take.length >= 6) break
    if (!placed.has(wordId(w)) && !take.includes(w) && ready(w, extra)) add(w)
  }
  return take
}

/** Every Telugu line a structure unit uses, to find the words it needs first. */
const linesOf = (u: UnitDef) =>
  [
    ...u.models.map((m) => ('rom' in m ? m.rom : '')),
    ...u.extras.flatMap((x) => [typeof x.expected === 'string' ? x.expected : '', x.givenRom ?? '', ...(x.kind === 'choice' && !x.givenRom ? (x.options ?? []).filter((o) => /^[A-Z][a-z]+ .*[a-z]/.test(o) && !/\b(I|you|he|she|we|they|the|a)\b/.test(o)) : [])]),
  ].filter(Boolean)
const lexemesIn = (l: string) => {
  try {
    return analyze(l).lexemeIds
  } catch {
    return []
  }
}

// Lesson 3's own sentences are reserved: a word unit never uses one (its checks must stay new).
for (const g of LESSON3) for (const l of linesOf(g)) seen.add(norm(l))
const remainingWords = () => POOL.filter((w) => !placed.has(wordId(w))).length
LESSON3.forEach((g, i) => {
  // Words this structure's sentences use, taught just before it.
  const needs = [...new Set(linesOf(g).flatMap(lexemesIn))].filter((id) => byId.has(id) && !placed.has(id) && !g.lex.includes(id)).map((id) => byId.get(id)!)
  for (let guard = 0; needs.some((w) => !placed.has(wordId(w))) && guard < 20; guard++) {
    const ws = pick(needs.filter((w) => !placed.has(wordId(w))))
    if (!ws.length) break
    placeWordUnit(ws)
  }
  out.push(g)
  for (const t of [...g.lex, ...g.targets, ...g.supported]) known.add(t)
  for (const l of linesOf(g)) seen.add(norm(l))
  // Then word units up to the next structure: an even share of what's left.
  const share = Math.ceil(remainingWords() / 6 / Math.max(1, LESSON3.length - i))
  for (let k = 0; k < share; k++) {
    const ws = pick()
    if (ws.length < 3) break
    placeWordUnit(ws)
  }
})
for (let guard = 0; remainingWords() && guard < 200; guard++) {
  const ws = pick()
  if (!ws.length) break
  placeWordUnit(ws)
}
/** Words that never became practicable (their sentences need something never taught). */
export const UNPLACED = POOL.filter((w) => !placed.has(wordId(w))).map(wordId)

export const BASELINE_UNITS: UnitDef[] = out
export const BASELINE_DIALOGUES: DialogueDef[] = LESSON3_DIALOGUES

// ── Review list for the tutor ───────────────────────────────────────────────────────────
export function baselineReview(sentences: string[]): string[] {
  const unsure = [...VOCAB.filter((v) => v.unsure).map((v) => `- [ ] ${v.rom} — ${v.te} — ${v.en}`), ...VERBS3.filter((v) => v.unsure).map((v) => `- [ ] ${v.rom} — ${v.te} — to ${v.en.base}`)]
  const line = (v: VocabEntry) => `- [ ] ${v.rom} — ${v.te} — ${v.en}${v.to ? ` · ${v.to[0]} / ${v.in?.[0]}` : ''}${v.pred ? ` · ${v.pred[0]}` : ''}`
  const topics = [...new Set(VOCAB.map((v) => v.topic))]
  return [
    '# Lessons 3–4 (baseline): words and forms for the tutor to check',
    '',
    "All of Lessons 3–4 is authored, not from the tutor. Tick what sounds natural; correct anything that doesn't. The first",
    'list is what the author was least sure of.',
    '',
    `## Least sure (${unsure.length})`,
    '',
    ...unsure,
    '',
    '## Grammar words',
    '',
    ...GRAMMAR_WORDS.map((g) => `- [ ] ${g.rom} — ${g.te} — ${g.en}`),
    '',
    `## Verbs (${VERBS3.length}): one sentence · having done · must · please`,
    '',
    ...VERBS3.map((v) => `- [ ] ${v.rom} (${v.te}) — to ${v.en.base}: ${framesFor({ kind: 'verb', v })[0]?.rom ?? ''} · ${v.participle[0]} · ${v.must[0]} · ${v.polite[0]}`),
    '',
    ...topics.flatMap((t) => [`## Words: ${t}`, '', ...VOCAB.filter((v) => v.topic === t).map(line), '']),
    `## Lessons 3–4 sentences (${sentences.length})`,
    '',
    ...sentences,
    '',
  ]
}
