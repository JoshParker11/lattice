// The grammar lab: picking prompts and checking typed answers, with diagnostic error tags
// (person agreement, case marker, word recall…) so mistakes can be repaired by kind.

import { focusTargets, probesFor } from './curriculum'
import { seededRandom, shuffled } from './ids'
import type { Mastery } from './mastery'
import type { Curriculum, Packet, Probe, Unit } from './types'

export interface AnswerResult {
  outcome: 'correct' | 'partial' | 'incorrect'
  errorTags: string[]
  note: string
}

const TELUGU = /[\u0C00-\u0C7F]/

/** Romanized tokens from typed input (Telugu script is mapped back through the verified lexicon). */
export function answerTokens(answer: string, cur: Curriculum): string[] {
  const back = new Map(Object.entries(cur.lexicon).map(([rom, v]) => [v.te, rom]))
  const raw = answer.replace(/[.,!?;:"'“”‘’।]/g, ' ').trim().split(/\s+/).filter(Boolean)
  // Romanized d / dh are written both ways (ledu, undhi): accept either when only one word fits.
  const byD = new Map<string, string | null>()
  for (const rom of Object.keys(cur.lexicon)) {
    const k = rom.replace(/dh/g, 'd')
    byD.set(k, byD.has(k) ? null : rom)
  }
  const spell = (t: string) => (cur.lexicon[t] ? t : (byD.get(t.replace(/dh/g, 'd')) ?? t))
  const toks = raw.map((t) => (TELUGU.test(t) ? (back.get(t) ?? t) : spell(t.toLowerCase())))
  const out: string[] = []
  for (let i = 0; i < toks.length; i++) {
    if (toks[i] === 'inti' && toks[i + 1] === 'ki') {
      out.push('intiki')
      i++
    } else if (/^(office|park|gym|dallas|delhi|mall|ravi|priya)(ki|lo)$/.test(toks[i])) out.push(toks[i].slice(0, -2), toks[i].slice(-2))
    else if (/^(aakali|chali|fast)ga$/.test(toks[i])) out.push(toks[i].slice(0, -2), 'ga')
    else if (TELUGU.test(toks[i]) && /(కి|లో|గా)$/.test(toks[i]) && back.has(toks[i].slice(0, -2))) out.push(back.get(toks[i].slice(0, -2))!, back.get(toks[i].slice(-2)) ?? toks[i].slice(-2))
    else out.push(toks[i])
  }
  return out
}

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0][j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
  return d[a.length][b.length]
}

const FLIPS = ['ledu', 'kaadhu', 'vaddhu', 'kadha']
const CASES = ['ki', 'lo', 'ga']

const shortVowels = (s: string) => s.replace(/aa/g, 'a').replace(/ee/g, 'e').replace(/oo/g, 'o').replace(/ii/g, 'i').replace(/uu/g, 'u')

export function checkAnswer(p: Probe, answer: string | number, cur: Curriculum): AnswerResult {
  if (p.options) {
    const ok = answer === p.answer
    return { outcome: ok ? 'correct' : 'incorrect', errorTags: ok ? [] : ['meaning'], note: ok ? '' : `It was: ${p.options[p.answer ?? 0]}` }
  }
  const c = p.check
  if (!c || typeof answer !== 'string') return { outcome: 'incorrect', errorTags: ['other'], note: '' }
  const toks = answerTokens(answer, cur)
  if (!toks.length) return { outcome: 'incorrect', errorTags: ['lexeme_recall'], note: 'No answer.' }
  const want = cur.forms[c.verb]
  const verbs = toks.filter((t) => cur.forms[t])
  const said = verbs.at(-1)
  const tags: string[] = []
  let note = ''
  if (!toks.includes(c.verb)) {
    const got = said ? cur.forms[said] : undefined
    if (got && want) {
      if (got.lexemeId !== want.lexemeId) tags.push('lexeme_recall')
      if (!!got.neg !== !!want.neg) tags.push('polarity')
      if (got.tense !== want.tense) tags.push(got.lexemeId === want.lexemeId ? 'tense_aspect' : 'stem')
      if (!!got.question !== !!want.question) tags.push('question_formation')
      if (got.tense === want.tense && !!got.neg === !!want.neg && !got.cellIds.some((x) => want.cellIds.includes(x))) tags.push('person_agreement')
      note = `${said} → ${c.verb}`
    } else {
      const near = toks.find((t) => shortVowels(t) === shortVowels(c.verb) || editDistance(t, c.verb) <= 2)
      if (near && shortVowels(near) === shortVowels(c.verb)) {
        tags.push('other')
        note = `Vowel length: ${near} → ${c.verb}. Long and short vowels change the meaning.`
      } else if (near) {
        tags.push('other')
        note = `Spelling: ${near} → ${c.verb}`
      } else {
        tags.push('lexeme_recall')
        note = `The verb is ${c.verb}.`
      }
    }
    return { outcome: 'incorrect', errorTags: [...new Set(tags.length ? tags : ['other'])], note }
  }
  // Verb right. The subject, if said, must agree; missing nouns are a vocabulary gap, not a grammar error.
  const allowed = new Set([c.verb, ...c.required, ...c.optional])
  const pronouns = Object.keys(cur.forms).length ? toks.filter((t) => isPronoun(t, cur) && !allowed.has(t)) : []
  if (pronouns.length) {
    return { outcome: 'incorrect', errorTags: ['person_agreement'], note: `${pronouns[0]} doesn't match ${c.verb}; expected ${c.required.find((t) => isPronoun(t, cur)) ?? c.optional[0] ?? ''}`.trim() }
  }
  // Words that flip the meaning (not, isn't it?) or swap the case (in vs to) are errors, not extras.
  const flip = toks.find((t) => FLIPS.includes(t) && !allowed.has(t))
  if (flip) return { outcome: 'incorrect', errorTags: [flip === 'kadha' ? 'question_formation' : 'polarity'], note: `${flip} changes the meaning here.` }
  const swapped = CASES.find((k) => c.required.includes(k) && !toks.includes(k) && toks.some((t) => CASES.includes(t) && !allowed.has(t)))
  if (swapped) return { outcome: 'incorrect', errorTags: ['case_marker'], note: `-${swapped} here: ${swapped === 'lo' ? 'in / at' : swapped === 'ki' ? 'to' : 'how'}.` }
  const missing = c.required.filter((t) => !toks.includes(t))
  if (missing.some((t) => isPronoun(t, cur))) return { outcome: 'partial', errorTags: ['meaning'], note: `Say who: ${missing.filter((t) => isPronoun(t, cur)).join(', ')} (the ending alone is ambiguous here).` }
  if (missing.length) return { outcome: 'correct', errorTags: ['lexeme_recall'], note: `Grammar right. Missing word: ${missing.join(' ')}.` }
  return { outcome: 'correct', errorTags: [], note: '' }
}

function isPronoun(t: string, cur: Curriculum): boolean {
  return Object.values(cur.lexemes).some((l) => l.pos === 'pronoun' && l.forms.some((f) => f.rom.toLowerCase() === t))
}

export type DrillMode = 'practice' | 'check' | 'repair' | 'gate'

/**
 * Prompts for a drill round.
 *   practice: today's focus + due constructions, practice tier, mixed shapes (≈10).
 *   check:    unanswered holdouts on today's gate cells: listening, production and transfer (≈6).
 *   repair:   practice prompts on weak cells only (≈3 each).
 *   gate:     practice prompts aimed at what the last unit's gate still lacks (≈4).
 */
export function drillSet(o: { cur: Curriculum; units: Unit[]; packet: Packet; mastery: Mastery; answered: Set<string>; mode: DrillMode; seed: string; targets?: string[] }): Probe[] {
  const { cur, units, packet: p, mode } = o
  const last = units.at(-1)
  if (!last) return []
  const rand = seededRandom(o.seed)
  if (mode === 'gate') return gateSet(cur, last, o.mastery, o.answered, rand)
  const focus = o.targets ?? (mode === 'repair' ? p.repairTargetIds : [...units.flatMap(focusTargets), ...(mode === 'practice' ? p.reviewTargetIds : [])])
  if (mode === 'check') {
    const hold = shuffled(probesFor(cur, last, focus, 'holdout').filter((x) => !o.answered.has(x.id)), rand)
    const listen = hold.filter((x) => x.shape === 'listen').slice(0, 2)
    const prod = hold.filter((x) => x.shape !== 'listen' && x.check).slice(0, 4)
    const other = hold.filter((x) => !listen.includes(x) && !prod.includes(x)).slice(0, 1)
    return shuffled([...listen, ...prod, ...other], rand)
  }
  const pool = probesFor(cur, last, focus, 'practice')
  if (mode === 'repair') return focus.flatMap((t) => shuffled(pool.filter((x) => x.targetIds.includes(t) && x.check), rand).slice(0, 3))
  // Today's unit first, fresh prompts before ones already answered, then interleave shapes.
  const mine = new Set(units.map((u) => u.id))
  const ordered = shuffled(pool, rand).sort((a, b) => Number(o.answered.has(a.id)) - Number(o.answered.has(b.id)) || Number(!mine.has(a.unitId)) - Number(!mine.has(b.unitId)))
  const words = o.targets ? [] : wordQuestions(cur, last, o.mastery, rand, 3)
  const pick = [...ordered.slice(0, 10 - words.length), ...words]
  const recog = shuffled(pick.filter((x) => x.options), rand)
  const prod = pick.filter((x) => !x.options)
  const out: Probe[] = []
  while (recog.length || prod.length) {
    if (recog.length) out.push(recog.shift()!)
    if (prod.length) out.push(prod.shift()!)
    if (prod.length) out.push(prod.shift()!)
  }
  return out
}

/**
 * "What does this word mean?" questions for words you've been taught (up to unit `u`), words not
 * yet recognized first. Answered unaided in two sessions, a word counts as recognized.
 */
export function wordQuestions(cur: Curriculum, u: Unit, m: Mastery, rand: () => number, n: number): Probe[] {
  const recognized = new Set(m.words.recognized)
  const taught = (t: string) => t.startsWith('te.lex.') && !!m.targets[t]?.introducedAt
  const pool = Object.values(cur.probes).filter((p) => {
    const pu = cur.units.find((x) => x.id === p.unitId)
    return p.tier === 'practice' && !!p.options && !!pu && pu.order <= u.order && p.targetIds.length > 0 && p.targetIds.every(taught)
  })
  return shuffled(pool, rand)
    .sort((a, b) => Number(a.targetIds.every((t) => recognized.has(t))) - Number(b.targetIds.every((t) => recognized.has(t))))
    .slice(0, n)
}

/** Prompts on a unit's gate forms, chosen for the requirement still missing; unanswered ones first. */
function gateSet(cur: Curriculum, u: Unit, m: Mastery, answered: Set<string>, rand: () => number): Probe[] {
  const g = m.units[u.id]?.gate
  const cells = u.gate?.cellIds ?? []
  const weakCell = g?.cells.find((c) => !c.success || c.unresolved || !c.covered)?.id
  const pool = probesFor(cur, u, cells, 'practice').filter((x) => x.targetIds.some((t) => cells.includes(t)))
  const typed = pool.filter((x) => !x.options && x.check)
  const byPart: Record<string, Probe[]> = {
    recognition: pool.filter((x) => x.options),
    production: typed,
    transfer: typed.filter((x) => x.novel),
    cells: pool.filter((x) => weakCell && x.targetIds.includes(weakCell) && (x.novel || x.shape === 'transform' || !x.options)),
  }
  const want = (g?.nextPart && byPart[g.nextPart]?.length ? byPart[g.nextPart] : typed.length ? typed : pool)
  // Enough prompts to meet the requirement if every answer is right, plus one spare.
  const toGo = g?.nextPart && g.nextPart !== 'cells' ? g[g.nextPart].toGo : 2
  const ordered = shuffled(want, rand).sort((a, b) => Number(answered.has(a.id)) - Number(answered.has(b.id)))
  return ordered.slice(0, Math.max(3, toGo + 1))
}

/** A fresh prompt on the same target for a later retest in the same session (never the same prompt). */
export function retestFor(cur: Curriculum, unit: Unit, missed: Probe, used: Set<string>): Probe | null {
  const pool = probesFor(cur, unit, missed.targetIds, 'practice').filter((x) => x.id !== missed.id && !used.has(x.id) && x.targetIds.some((t) => missed.targetIds.includes(t)))
  return pool.find((x) => !!x.check === !!missed.check) ?? pool[0] ?? null
}

/** Share of an input's countable headwords already met (a rough lexical coverage figure). */
export function inputCoverage(cur: Curriculum, inputId: string, mastery: Mastery): { known: number; total: number } {
  const a = cur.inputs[inputId]
  if (!a) return { known: 0, total: 0 }
  const words = a.lexemeIds.filter((id) => cur.lexemes[id] && cur.lexemes[id].countable && !cur.lexemes[id].loanword)
  return { known: words.filter((id) => mastery.targets[id]?.introducedAt).length, total: words.length }
}
