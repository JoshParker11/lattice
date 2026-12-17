// The grammar lab: picking prompts and checking typed answers, with diagnostic error tags
// (person agreement, case marker, word recall…) so mistakes can be repaired by kind.

import { focusTargets, probesFor } from './curriculum'
import { seededRandom, shuffled } from './ids'
import { interleavedRound, type Round } from './interleave'
import type { Mastery } from './mastery'
import type { ContrastObservation, Curriculum, LearnerState, Outcome, Packet, Probe, Unit } from './types'

export interface AnswerResult {
  /** The whole message: a missing word that carries meaning makes it partial, even with the grammar right. */
  outcome: 'correct' | 'partial' | 'incorrect'
  errorTags: string[]
  note: string
  /** Per scored target, where the answer shows it (the verb form can be right in a wrong message). */
  targets?: Record<string, Outcome>
}

const TELUGU = /[\u0C00-\u0C7F]/

/** Romanized tokens from typed input (Telugu script is mapped back through the verified lexicon). */
export function answerTokens(answer: string, cur: Curriculum, prefer: string[] = []): string[] {
  return readAnswer(answer, cur, prefer).tokens
}

/**
 * Reads typed input as words: Telugu script through the verified lexicon, romanized words as typed,
 * and a romanized word that isn't a real one as the nearest real word (see nearestWord). `fixes`
 * lists those spelling readings ([typed, read as]) so feedback can mention them without failing them.
 */
export function readAnswer(answer: string, cur: Curriculum, prefer: string[] = []): { tokens: string[]; fixes: [string, string][] } {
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
  const known = vocabulary(cur)
  const preferred = new Set(prefer.map((x) => x.toLowerCase()))
  const fixes: [string, string][] = []
  const tokens = out.map((t) => {
    if (TELUGU.test(t) || known.has(t)) return t
    const w = nearestWord(t, cur, preferred)
    if (!w) return t
    fixes.push([t, w])
    return w
  })
  return { tokens, fixes }
}

// ── Forgiving romanization: spelling isn't what's being tested ───────────────────────────

const vocabCache = new WeakMap<Curriculum, Set<string>>()
/** Every romanized word the checker knows: the verified lexicon and every verb form. */
function vocabulary(cur: Curriculum): Set<string> {
  let v = vocabCache.get(cur)
  if (!v) vocabCache.set(cur, (v = new Set([...Object.keys(cur.lexicon), ...Object.keys(cur.forms)].map((x) => x.toLowerCase()))))
  return v
}

/** How many letters a typed word may be off (changed, added or dropped) and still be read as a real word. */
export const spellingTolerance = (length: number) => (length <= 3 ? 0 : length <= 6 ? 1 : 2)

/**
 * The real word a misspelt romanized word was meant to be: the nearest known word within the
 * tolerance. Equally near words go to the one the prompt expects (`prefer`); still tied, the word is
 * left as typed. A word that is itself real is never changed, so typing a different real form
 * (vellanu "I don't go" for vellaanu "I went", thinanu for thinnaanu) stays a grammar mistake.
 */
export function nearestWord(tok: string, cur: Curriculum, prefer: Set<string> = new Set()): string | null {
  const tol = spellingTolerance(tok.length)
  if (!tol) return null
  let best = Infinity
  let near: string[] = []
  for (const w of vocabulary(cur)) {
    if (Math.abs(w.length - tok.length) > tol) continue
    const d = editDistance(tok, w)
    if (d > tol || d > best) continue
    if (d < best) {
      best = d
      near = []
    }
    near.push(w)
  }
  if (near.length === 1) return near[0]
  const fav = near.filter((w) => prefer.has(w))
  return fav.length === 1 ? fav[0] : null
}

const readAs = (fixes: [string, string][]) => (fixes.length ? `Read ${fixes.map(([a, b]) => `“${a}” as ${b}`).join(', ')}: spelling doesn't count against you.` : '')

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
  const r = checkWhole(p, answer, cur)
  return { ...r, targets: targetOutcomes(p, r, answer, cur) }
}

/** Each target's outcome, credited only where the answer shows it. */
function targetOutcomes(p: Probe, r: AnswerResult, answer: string | number, cur: Curriculum): Record<string, Outcome> {
  const out: Record<string, Outcome> = {}
  const c = p.check
  if (r.outcome === 'correct' || !c || typeof answer !== 'string') {
    for (const t of p.targetIds) out[t] = r.outcome
    return out
  }
  const toks = answerTokens(answer, cur, expectedWords(p))
  const verbCells = new Set(cur.forms[c.verb]?.cellIds ?? [])
  const verbOk = toks.includes(c.verb) && !r.errorTags.includes('person_agreement')
  const said = (lexemeId: string) => (cur.lexemes[lexemeId]?.forms ?? []).some((f) => toks.includes(f.rom.toLowerCase())) || toks.includes(cur.lexemes[lexemeId]?.rom.toLowerCase() ?? '')
  for (const t of p.targetIds) {
    if (verbCells.has(t)) out[t] = verbOk ? 'correct' : 'incorrect'
    else if (cur.lexemes[t] && !cur.cells[t]) out[t] = said(t) ? 'correct' : 'incorrect'
    else out[t] = r.outcome === 'partial' && r.errorTags.includes('lexeme_recall') ? 'correct' : r.outcome
  }
  return out
}

function checkWhole(p: Probe, answer: string | number, cur: Curriculum): AnswerResult {
  if (p.options) {
    const ok = answer === p.answer
    return { outcome: ok ? 'correct' : 'incorrect', errorTags: ok ? [] : ['meaning'], note: ok ? '' : `It was: ${p.options[p.answer ?? 0]}` }
  }
  const c = p.check
  if (!c || typeof answer !== 'string') return { outcome: 'incorrect', errorTags: ['other'], note: '' }
  const { tokens: toks, fixes } = readAnswer(answer, cur, expectedWords(p))
  const r = judge(c, toks, cur)
  const spelling = readAs(fixes)
  return spelling ? { ...r, note: [r.note, spelling].filter(Boolean).join(' ') } : r
}

/** The words a prompt's answer is made of: preferred when a misspelling is equally near two real words. */
const expectedWords = (p: Probe) => (p.check ? [p.check.verb, ...p.check.required, ...p.check.optional] : [])

function judge(c: NonNullable<Probe['check']>, toks: string[], cur: Curriculum): AnswerResult {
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
  if (missing.length) return { outcome: 'partial', errorTags: ['lexeme_recall'], note: `Grammar right. Missing word: ${missing.join(' ')}.` }
  return { outcome: 'correct', errorTags: [], note: '' }
}

// ── Which alternative an answer chose (for contrast diagnostics) ─────────────────────────

const PRONOUN_PERSON: Record<string, string> = {
  nenu: '1sg', memu: '1pl', manamu: '1pl', nuvvu: '2sg', meeru: '2resp', athanu: '3m', ithanu: '3m', aame: '3f', eeme: '3f', vaallu: '3pl', veellu: '3pl',
}
const VERB_OF: Record<string, string> = { 'te.lex.go': 'go', 'te.lex.do': 'do', 'te.lex.watch': 'watch', 'te.lex.eat': 'eat' }
const WH = ['ekkadiki', 'ekkada', 'eppudu', 'emi', 'ela', 'edi']
const PLACE_WORDS = ['office', 'park', 'gym', 'dallas', 'delhi', 'mall']

/** Features of a typed answer, as far as its words show them (unknown ones are left out). */
export function answerFeatures(answer: string, cur: Curriculum): Record<string, string> {
  const toks = answerTokens(answer, cur)
  const f: Record<string, string> = {}
  const vt = [...toks].reverse().find((t) => cur.forms[t])
  const form = vt ? cur.forms[vt] : undefined
  const verb = form ? VERB_OF[form.lexemeId] : undefined
  const isBe = form?.lexemeId === 'te.lex.be'
  if (verb) f.verb = verb
  if (verb && form?.tense) f.tense = form.tense
  const subj = toks.find((t) => PRONOUN_PERSON[t])
  const cellPerson = (p: string) => !!form?.cellIds.some((c) => c.endsWith(`.${p}`))
  if (form?.person) f.person = form.person
  else if (subj && cellPerson(PRONOUN_PERSON[subj])) f.person = PRONOUN_PERSON[subj]
  else if (form && !subj) {
    const ps = ['1sg', '1pl', '2sg', '2resp', '3m', '3f', '3pl'].filter(cellPerson)
    if (ps.length === 1) f.person = ps[0]
  }
  const like = toks.some((t) => t === 'ishtam' || t === 'ishtamaa')
  const want = toks.some((t) => t === 'kaavaali' || t === 'kaavaalaa' || t === 'vaddhu')
  const feel = toks.includes('ga') && toks.some((t) => t === 'undhi' || t === 'undhaa' || t === 'ledu')
  const pred = like ? 'like' : want ? 'want' : feel ? 'feel' : isBe ? 'be' : ''
  if (pred) f.pred = pred
  const kinds = new Set<string>()
  if (toks.includes('kaadhu')) kinds.add('kaadhu')
  if (toks.includes('vaddhu')) kinds.add('vaddhu')
  if (toks.includes('ledu') || form?.neg) kinds.add('ledu')
  const neg = kinds.size > 0
  if (verb || pred || toks.includes('kaadhu')) f.polarity = neg ? 'neg' : 'pos'
  if (kinds.size === 1) f.negkind = [...kinds][0]
  f.qtype = toks.includes('kadha') ? 'tag' : toks.some((t) => WH.includes(t)) ? 'wh' : form?.question || toks.some((t) => /aa$/.test(t) && (t === 'ishtamaa' || t === 'kaavaalaa' || t === 'undhaa')) ? 'yesno' : 'statement'
  if (f.person === '2sg' && subj === 'nuvvu') f.register = 'informal'
  if (f.person === '2resp' && subj === 'meeru') f.register = 'respectful'
  if (toks.some((t) => t === 'manamu' || t === 'manaku')) f.inclusion = 'inclusive'
  else if (toks.some((t) => t === 'memu' || t === 'maaku')) f.inclusion = 'exclusive'
  if (toks.some((t) => ['ithanu', 'eeme', 'veellu'].includes(t))) f.near = 'near'
  else if (toks.some((t) => ['athanu', 'aame', 'vaallu'].includes(t))) f.near = 'far'
  const kiAfterPlace = toks.some((t, i) => t === 'ki' && PLACE_WORDS.includes(toks[i - 1])) || toks.includes('intiki')
  if (toks.includes('lo')) f.place = 'at'
  else if (kiAfterPlace) f.place = 'to'
  if (kiAfterPlace) f.case = 'destination'
  if (toks.includes('thanu') && verb) f.ref3 = 'thanu'
  else if (subj && (subj === 'athanu' || subj === 'aame') && form?.cellIds.some((c) => c.endsWith('.3pl'))) f.ref3 = 'respect'
  else if ((f.person === '3m' || f.person === '3f') && verb) f.ref3 = 'plain'
  if (toks.includes('idhi')) f.demo = 'this'
  else if (toks.includes('adhi')) f.demo = 'that'
  else if (toks.includes('edi')) f.demo = 'which'
  if (feel) f.manner = 'feel'
  else if (toks.includes('ga')) f.manner = 'how'
  if (isBe && form?.neg) f.absence = 'absent'
  else if (verb === 'go' && form?.neg && form.tense === 'past') f.absence = 'didnt'
  return f
}

/**
 * For each contrast the prompt belongs to (among `contrastIds`): the alternative expected and the
 * one the answer chose, only when the answer shows it unambiguously. Never guesses: a dropped
 * subject with -aaru (you, respectful, or they) stays unknown.
 */
export function observeContrasts(cur: Curriculum, p: Probe, answer: string | number, r: AnswerResult, contrastIds: string[]): ContrastObservation[] {
  const meta = cur.practice?.[p.id]
  if (!meta) return []
  const out: ContrastObservation[] = []
  const typed = typeof answer === 'string' ? answerFeatures(answer, cur) : null
  for (const cid of contrastIds) {
    const expected = meta.members[cid]
    const c = cur.contrasts[cid]
    if (!expected || !c) continue
    let observed: string | undefined
    if (typeof answer === 'number') observed = answer === p.answer ? expected : meta.optionMembers?.[answer]?.[cid]
    else if (r.outcome === 'correct') observed = expected
    else if (typed) {
      const fits = c.members.filter((mb) => Object.entries(mb.when).every(([k, v]) => typed[k] === v))
      observed = fits.length === 1 ? fits[0].id : undefined
    }
    out.push({ contrastId: cid, expectedMemberId: expected, ...(observed && { observedMemberId: observed }), result: !observed ? 'unknown' : observed === expected ? 'correct' : 'confused', cue: meta.selection })
  }
  return out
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
 *   gate:     prompts aimed at what the last unit's gate still lacks, unanswered held-out sentences included (≈4).
 */
export interface DrillOptions {
  cur: Curriculum
  units: Unit[]
  packet: Packet
  mastery: Mastery
  answered: Set<string>
  mode: DrillMode
  seed: string
  targets?: string[]
  /** With the learner's evidence, practice rounds mix related forms (interleaving). */
  state?: Pick<LearnerState, 'evidence'>
  now?: number
  /** Turn mixing off (Settings): plain practice, as before. */
  interleave?: boolean
}

/** A drill round with how it was put together (mixed practice when it applies). */
export function drillRound(o: DrillOptions): Round {
  const last = o.units.at(-1)
  if (o.mode === 'practice' && !o.targets && o.state && o.interleave !== false && last) {
    const words = wordQuestions(o.cur, last, o.mastery, seededRandom(`${o.seed}|words`), 2)
    const r = interleavedRound({ cur: o.cur, units: o.units, packet: o.packet, mastery: o.mastery, state: o.state, answered: o.answered, seed: o.seed, now: o.now ?? Date.now(), words })
    if (r.probes.length) return r
  }
  const probes = drillSet({ ...o, state: undefined })
  const ctx = Object.fromEntries(probes.map((x) => [x.id, o.mode === 'check' ? 'review' : o.mode === 'practice' ? 'mixed' : 'targeted'] as const))
  return { probes, ctx, contrastIds: [], reason: '' }
}

export function drillSet(o: DrillOptions): Probe[] {
  const { cur, units, packet: p, mode } = o
  if (o.state && mode === 'practice' && !o.targets && o.interleave !== false) return drillRound(o).probes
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
  // Unanswered held-out sentences join in: with no separate check, this is where new sentences come from.
  const fresh = probesFor(cur, u, cells, 'holdout').filter((x) => !answered.has(x.id))
  const pool = [...probesFor(cur, u, cells, 'practice'), ...fresh].filter((x) => x.targetIds.some((t) => cells.includes(t)))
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
