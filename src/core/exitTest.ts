// The baseline exit test: one long, timed test across everything Lessons 1–4 teach. Items are drawn
// from a pool built with the curriculum (content/curriculum/te/exit-test.json) using a seed, so every
// new test is different, and items from earlier tests are avoided while the pool allows.
// Typed answers are checked like practice (spelling slips forgiven, wrong forms not); each answer is
// timed, because the aim is to have it quickly, not just eventually.

import { checkAnswer } from './drills'
import { seededRandom, shuffled } from './ids'
import type { AnswerCheck, Curriculum, Probe } from './types'

export interface ExitPool {
  revision: string
  verbs: { id: string; lexemeId: string; cue: string; en: string; rom: string; te: string; kind: string }[]
  words: { id: string; lexemeId: string; rom: string; te: string; en: string; lesson: number }[]
  sentences: { id: string; cellIds: string[]; label: string; en: string; rom: string; te: string; expected: string[]; check: AnswerCheck }[]
  speaking: { monologue: string[]; questions: string[] }
}

export type SectionId = 'verbs' | 'say' | 'understand' | 'sentences' | 'listening'

export interface ExitItem {
  id: string
  section: SectionId
  prompt: string
  /** Telugu shown (understand) or spoken (listening). */
  givenRom?: string
  givenTe?: string
  options?: string[]
  answer?: number
  expected?: string[]
  expectedTe?: string
  en?: string
  check?: AnswerCheck
  /** What it tests, for the results ("you (informal) · past", "must (-aali)", a word). */
  label: string
}

export interface SectionSpec {
  id: SectionId
  title: string
  what: string
  count: number
  /** An answer this fast or faster counts as fluent. */
  fastMs: number
  /** Pass marks: share right, and share right *and* fast. */
  pass: { right: number; fast: number }
}

export const SECTIONS: SectionSpec[] = [
  { id: 'verbs', title: 'Verb forms', what: 'Type the one verb form: person × now / past / future / won\'t / didn\'t / must / can, across every verb.', count: 50, fastMs: 6_000, pass: { right: 0.9, fast: 0.8 } },
  { id: 'say', title: 'Words: say it', what: 'English → Telugu, one word or phrase each.', count: 70, fastMs: 6_000, pass: { right: 0.85, fast: 0.75 } },
  { id: 'understand', title: 'Words: understand', what: 'Telugu → pick the meaning.', count: 50, fastMs: 4_000, pass: { right: 0.9, fast: 0.85 } },
  { id: 'sentences', title: 'Sentences', what: 'New sentences, English → Telugu: every structure at least once.', count: 50, fastMs: 20_000, pass: { right: 0.85, fast: 0.75 } },
  { id: 'listening', title: 'Listening', what: 'Hear a new sentence, pick what it means.', count: 30, fastMs: 10_000, pass: { right: 0.85, fast: 0.8 } },
]

/** Builds a test from the pool. `avoid` = item ids from earlier tests (used last, only if the pool runs short). */
export function buildExitTest(pool: ExitPool, seed: string, avoid: Set<string> = new Set()): ExitItem[] {
  const rand = seededRandom(seed)
  /** Unused items first (avoid holds item ids from earlier tests: prefix + pool id). */
  const fresh = <T extends { id: string }>(xs: T[], prefix: string) => [...shuffled(xs.filter((x) => !avoid.has(prefix + x.id)), rand), ...shuffled(xs.filter((x) => avoid.has(prefix + x.id)), rand)]
  const spec = (id: SectionId) => SECTIONS.find((s) => s.id === id)!
  const out: ExitItem[] = []

  // Verb forms: spread over kinds of form and over verbs.
  const verbs = spreadBy(fresh(pool.verbs, 'v:'), (v) => `${v.kind}|${v.lexemeId}`, spec('verbs').count)
  for (const v of verbs)
    out.push({ id: `v:${v.id}`, section: 'verbs', prompt: `“${v.en}”`, expected: [v.rom], expectedTe: v.te, en: v.en, check: { verb: v.rom, required: [], optional: [] }, label: v.cue })

  // Words: different words for saying and understanding.
  const words = fresh(pool.words, 'w:')
  const say = spreadBy(words, (w) => w.lexemeId, spec('say').count)
  for (const w of say) {
    const toks = w.rom.toLowerCase().replace(/[.,!?]/g, '').split(/\s+/)
    out.push({ id: `w:${w.id}`, section: 'say', prompt: `“${w.en}”`, expected: [w.rom], expectedTe: w.te, en: w.en, check: { verb: toks.at(-1)!, required: toks.slice(0, -1), optional: [] }, label: w.rom })
  }
  const sayIds = new Set(say.map((w) => w.lexemeId))
  const glosses = [...new Set(pool.words.map((w) => w.en))]
  for (const w of words.filter((x) => !sayIds.has(x.lexemeId)).slice(0, spec('understand').count)) {
    const options = shuffled([w.en, ...shuffled(glosses.filter((g) => g !== w.en), rand).slice(0, 3)], rand)
    out.push({ id: `u:${w.id}`, section: 'understand', prompt: 'What does it mean?', givenRom: w.rom, givenTe: w.te, options, answer: options.indexOf(w.en), label: w.rom })
  }

  // Sentences: every structure once, then more from the least covered.
  const sents = spreadBy(fresh(pool.sentences, 's:'), (s) => s.label, spec('sentences').count)
  for (const s of sents) out.push({ id: `s:${s.id}`, section: 'sentences', prompt: `“${s.en}”`, expected: s.expected, expectedTe: s.te, en: s.en, check: s.check, label: s.label })

  // Listening: other sentences from the pool, meaning options from sentences of the same structure where possible.
  const used = new Set(sents.map((s) => s.id))
  const heard = spreadBy(fresh(pool.sentences.filter((s) => !used.has(s.id)), 'l:'), (s) => s.label, spec('listening').count)
  for (const s of heard) {
    const near = shuffled(pool.sentences.filter((x) => x.id !== s.id && x.en !== s.en && x.cellIds.some((c) => s.cellIds.includes(c))), rand)
    const far = shuffled(pool.sentences.filter((x) => x.id !== s.id && x.en !== s.en), rand)
    const wrong = [...new Set([...near, ...far].map((x) => x.en))].slice(0, 3)
    const options = shuffled([s.en, ...wrong], rand)
    out.push({ id: `l:${s.id}`, section: 'listening', prompt: 'Listen. What does it mean?', givenRom: s.rom, givenTe: s.te, options, answer: options.indexOf(s.en), label: s.label })
  }
  return out
}

/** Takes up to `n` items, one per key first (round robin), so no single verb, word or structure dominates. */
function spreadBy<T>(xs: T[], key: (x: T) => string, n: number): T[] {
  const groups = new Map<string, T[]>()
  for (const x of xs) groups.set(key(x), [...(groups.get(key(x)) ?? []), x])
  const out: T[] = []
  for (let round = 0; out.length < n; round++) {
    let added = false
    for (const g of groups.values())
      if (g[round] && out.length < n) {
        out.push(g[round])
        added = true
      }
    if (!added) break
  }
  return out
}

export interface ExitAnswer {
  id: string
  section: SectionId
  label: string
  given: string
  right: boolean
  ms: number
  expected?: string
  note?: string
}

/** Scores one answer: typed answers like practice (spelling forgiven), choices by option. */
export function scoreExit(item: ExitItem, given: string | number, ms: number, cur: Curriculum): ExitAnswer {
  if (item.options) {
    const right = given === item.answer
    return { id: item.id, section: item.section, label: item.label, given: typeof given === 'number' ? (item.options[given] ?? '') : String(given), right, ms, expected: item.options[item.answer ?? 0] }
  }
  const probe = { id: item.id, unitId: '', targetIds: [], skill: 'production', shape: 'translate', prompt: item.prompt, expected: item.expected ?? [], expectedTe: item.expectedTe, en: item.en, check: item.check, novel: true, tier: 'holdout', validation: 'draft' } as unknown as Probe
  const r = checkAnswer(probe, String(given), cur)
  return { id: item.id, section: item.section, label: item.label, given: String(given), right: r.outcome === 'correct', ms, expected: item.expected?.[0], note: r.note || undefined }
}

export interface SectionResult {
  id: SectionId
  title: string
  n: number
  right: number
  fast: number
  medianMs: number
  pass: boolean
  misses: ExitAnswer[]
  slow: ExitAnswer[]
}

export function summarize(answers: ExitAnswer[]): SectionResult[] {
  return SECTIONS.map((s) => {
    const xs = answers.filter((a) => a.section === s.id)
    const right = xs.filter((a) => a.right)
    const fast = right.filter((a) => a.ms <= s.fastMs)
    const ms = xs.map((a) => a.ms).sort((a, b) => a - b)
    const n = xs.length
    return {
      id: s.id, title: s.title, n, right: right.length, fast: fast.length, medianMs: ms.length ? ms[Math.floor(ms.length / 2)] : 0,
      pass: n > 0 && right.length / n >= s.pass.right && fast.length / n >= s.pass.fast,
      misses: xs.filter((a) => !a.right), slow: right.filter((a) => a.ms > s.fastMs),
    }
  })
}

/** Speaking, scored with the tutor (or from your recording): 0 = couldn't, 1 = with effort / errors, 2 = easily. */
export const SPEAKING_RUBRIC = [
  'Monologue: kept going for 3 minutes, no pause over ~5 seconds',
  'Monologue: used past, now and future correctly',
  'Monologue: joined ideas (kaani, kooda, tharvaatha, endukante, -i)',
  'Conversation: understood the questions at natural speed',
  'Conversation: answered in Telugu only (English only for "how do you say…")',
  'Conversation: asked questions back',
  'Pronunciation: understood without effort (long / short vowels, t / th, d / dh)',
]

/** Markdown summary, to keep or send to the tutor. */
export function resultMarkdown(o: { seed: string; at: string; results: SectionResult[]; speaking?: number[] }): string {
  const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`
  const lines = [
    `# Baseline exit test · ${o.at.slice(0, 10)}`,
    '',
    `Test ${o.seed}. ${o.results.every((r) => r.pass) ? '**All timed sections passed.**' : 'Not all sections passed yet.'}`,
    '',
    '| Section | Right | Right and fast | Median time | Pass |',
    '|---|---|---|---|---|',
    ...o.results.map((r) => `| ${r.title} | ${r.right}/${r.n} | ${r.fast}/${r.n} | ${sec(r.medianMs)} | ${r.pass ? 'yes' : 'no'} |`),
    '',
  ]
  if (o.speaking?.some((x) => x >= 0)) {
    lines.push('## Speaking (0–2)', '', ...SPEAKING_RUBRIC.map((t, i) => `- ${t}: ${o.speaking![i] >= 0 ? o.speaking![i] : '–'}`), '')
  }
  for (const r of o.results) {
    if (!r.misses.length && !r.slow.length) continue
    lines.push(`## ${r.title}`, '')
    for (const a of r.misses) lines.push(`- ✗ ${a.label}: “${a.given || '—'}” → ${a.expected ?? ''}`)
    for (const a of r.slow) lines.push(`- slow (${sec(a.ms)}): ${a.label}`)
    lines.push('')
  }
  return lines.join('\n')
}
