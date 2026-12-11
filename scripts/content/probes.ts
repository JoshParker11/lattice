// Probe generation. For every grammar cell a unit introduces:
//   practice: 2 production, 1 transform, 1 meaning check, 1 listening check;
//   holdout:  2 novel transfer sentences, 1 novel transform, 1 novel listening check.
// Holdouts never appear in teaching material (`seen`), so a correct answer is real transfer.
// Choices use minimal pairs: the same sentence with another person, time or polarity.

import { seededRandom, shuffled } from '../../src/core/ids'
import type { AnswerCheck, Person, Probe, Tense } from '../../src/core/types'
import { compose, type Composed, type Frame } from './frames'
import { analyze, BE, FORMS, lexicon, PERSONS, scriptOf, SUBJECTS, TENSES, tokensOf } from './lexicon'
import type { ExtraProbe, UnitDef } from './units'

/** Probe id → the Telugu behind each English option (aligned with `options`), for diagnostics. */
export const OPTION_ROMS = new Map<string, string[]>()

export const norm = (rom: string) => rom.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()

export interface ProbeContext {
  unit: UnitDef
  unitId: string
  /** Is this target taught by this unit or an earlier one (or supported here)? */
  known: (id: string) => boolean
  seen: Set<string>
  corpusRoms: Set<string>
  gloss: (lexemeId: string) => { rom: string; gloss: string } | undefined
  lexemesSoFar: string[]
}

const parseCell = (id: string): { tense: Tense; person?: Person; neg: boolean } | null => {
  let m = id.match(/^te\.form\.(progressive|past|future)\.(\w+)$/)
  if (m) return { tense: m[1] as Tense, person: m[2] as Person, neg: false }
  m = id.match(/^te\.neg\.(progressive|past)$/)
  if (m) return { tense: m[1] as Tense, neg: true }
  m = id.match(/^te\.neg\.future\.(\w+)$/)
  if (m) return { tense: 'future', person: m[1] as Person, neg: true }
  return null
}

const cellOf = (tense: Tense, person: Person, neg: boolean) =>
  neg ? (tense === 'future' ? `te.neg.future.${person}` : `te.neg.${tense}`) : `te.form.${tense}.${person}`

/** Subject must be said when dropping it would change or blur the meaning. */
const subjectRequired = (s: string) => {
  const S = SUBJECTS[s]
  return ['2resp', '3pl', '1pl'].includes(S.person) || !!S.proximal || s === 'thanu'
}

export function checkFor(c: Composed): AnswerCheck {
  const optional: string[] = []
  if (!subjectRequired(c.frame.s)) optional.push(c.frame.s)
  if (c.frame.t && c.frame.t !== 'eppudu') optional.push(c.frame.t)
  const required = c.tokens.filter((t) => t !== c.verb && !optional.includes(t))
  return { verb: c.verb, required, optional }
}

export function acceptedAnswers(c: Composed): string[] {
  const out = [c.rom]
  if (!subjectRequired(c.frame.s)) {
    const rest = c.tokens.slice(1).join(' ')
    out.push(rest.charAt(0).toUpperCase() + rest.slice(1) + c.rom.slice(-1))
  }
  return out
}

const lineValidation = (roms: string[], corpus: Set<string>) =>
  roms.every((r) => corpus.has(norm(r))) ? ('tutor' as const) : ('draft' as const)

export function generateProbes(ctx: ProbeContext): Probe[] {
  const { unit, known } = ctx
  const out: Probe[] = []
  let n = 0
  const nextId = () => `${unit.code}.p${String(++n).padStart(2, '0')}`
  const used = new Set<string>()

  const subjectsFor = (person?: Person) => Object.keys(SUBJECTS).filter((s) => known(SUBJECTS[s].lex) && (!person || SUBJECTS[s].person === person))
  const places = (['intiki', 'office', 'park', 'gym'] as const).filter((p) => p !== 'intiki' || known('te.lex.intiki'))
  const objects = (['vanta', 'phone'] as const).filter((o) => known(`te.chunk.${o}`))
  const timeFor = (tense: Tense) => (tense === 'progressive' ? (known('te.lex.ippudu') ? ['ippudu', undefined] : [undefined]) : tense === 'past' ? ['ninna'] : ['repu']) as Frame['t'][]
  const cellKnown = (tense: Tense, person: Person, neg: boolean) => known(cellOf(tense, person, neg))

  const tryCompose = (f: Frame): Composed | null => {
    try {
      return compose(f)
    } catch {
      return null
    }
  }

  /** A pronoun hint, only when another known pronoun has the same English (you, we, he, she, they). */
  const withHint = (c: Composed) => {
    const S = SUBJECTS[c.frame.s]
    const twin = subjectsFor().some((s) => s !== c.frame.s && SUBJECTS[s].en === S.en)
    return twin && S.hint ? `“${c.en}” (${S.hint})` : `“${c.en}”`
  }

  /** Minimal-pair English distractors: other people (this unit's contrasts first), another time, the other polarity. */
  function distractorLines(c: Composed): { en: string; rom: string }[] {
    const f = c.frame
    const p = SUBJECTS[f.s].person
    const alts: { en: string; rom: string }[] = []
    const inUnit = (s: string) => unit.targets.includes(cellOf(f.tense, SUBJECTS[s].person, !!f.neg))
    const others = subjectsFor()
      .filter((s) => SUBJECTS[s].person !== p && SUBJECTS[s].en !== SUBJECTS[f.s].en && cellKnown(f.tense, SUBJECTS[s].person, !!f.neg))
      .sort((a, b) => Number(inUnit(b)) - Number(inUnit(a)))
    const add = (x: Composed | null) => alts.push({ en: x?.en ?? '', rom: x?.rom ?? '' })
    for (const s of others.slice(0, 2)) add(tryCompose({ ...f, s }))
    const otherTense = TENSES.find((t) => t !== f.tense && cellKnown(t, p, !!f.neg))
    if (otherTense) add(tryCompose({ ...f, tense: otherTense, t: timeFor(otherTense)[0] }))
    if (cellKnown(f.tense, p, !f.neg)) add(tryCompose({ ...f, neg: !f.neg }))
    const seenEn = new Set<string>()
    return alts.filter((a) => a.en && a.en !== c.en && !seenEn.has(a.en) && !!seenEn.add(a.en)).slice(-3)
  }

  function choiceProbe(c: Composed, shape: 'meaning' | 'listen', tier: 'practice' | 'holdout', targets: string[], rand: () => number): Probe | null {
    const lines = distractorLines(c)
    const wrong = lines.map((x) => x.en)
    if (!wrong.length) return null
    const options = shuffled([c.en, ...wrong.slice(0, 3)], rand)
    const id = nextId()
    OPTION_ROMS.set(id, options.map((o) => (o === c.en ? c.rom : lines.find((x) => x.en === o)!.rom)))
    return {
      id, unitId: ctx.unitId, targetIds: targets, skill: 'recognition', shape,
      prompt: shape === 'listen' ? 'Listen. What does it mean?' : 'What does it mean?',
      givenRom: c.rom, givenTe: c.te, expected: [c.en], options, answer: options.indexOf(c.en), en: c.en,
      novel: !ctx.seen.has(norm(c.rom)), tier, validation: lineValidation([c.rom], ctx.corpusRoms),
    }
  }

  function produceProbe(c: Composed, tier: 'practice' | 'holdout', targets: string[], prompt?: string, given?: Composed, skillOverride?: Probe['skill']): Probe {
    const novel = !ctx.seen.has(norm(c.rom))
    const skill = skillOverride ?? (tier === 'holdout' && novel ? 'transfer' : 'production')
    return {
      id: nextId(), unitId: ctx.unitId, targetIds: targets, skill,
      shape: given ? 'transform' : 'translate',
      prompt: prompt ?? (tier === 'holdout' ? `New sentence, in Telugu: ${withHint(c)}` : `Say it in Telugu: ${withHint(c)}`),
      givenRom: given?.rom, givenTe: given?.te, expected: acceptedAnswers(c), expectedTe: c.te, en: c.en, check: checkFor(c),
      novel, tier, validation: lineValidation([c.rom, ...(given ? [given.rom] : [])], ctx.corpusRoms),
    }
  }

  for (const cell of unit.probeCells) {
    const info = parseCell(cell)
    if (!info) throw new Error(`Not a verb cell: ${cell}`)
    const rand = seededRandom(`${unit.code}|${cell}`)
    const subs = subjectsFor(info.person)
    const frames: Frame[] = []
    for (const s of subs)
      for (const t of timeFor(info.tense)) {
        for (const p of places) frames.push({ s, v: 'go', tense: info.tense, neg: info.neg, t, p })
        for (const o of objects) frames.push({ s, v: 'do', tense: info.tense, neg: info.neg, t, o })
      }
    const all = shuffled(frames, rand).map(tryCompose).filter((c): c is Composed => !!c && !used.has(norm(c.rom)))
    if (all.length < 4) throw new Error(`${unit.code}: not enough sentence variety for ${cell}`)
    const take = (pred: (c: Composed) => boolean) => {
      const c = all.find((x) => !used.has(norm(x.rom)) && pred(x))
      if (c) used.add(norm(c.rom))
      return c
    }
    const fresh = (c: Composed) => !ctx.seen.has(norm(c.rom))
    const targets = [cell]

    const p1 = take((c) => c.frame.v === 'go')
    const p2 = take((c) => c.frame.v === 'do') ?? take(() => true)
    for (const c of [p1, p2]) if (c) out.push(produceProbe(c, 'practice', targets))
    const m = take(() => true)
    if (m) {
      const pr = choiceProbe(m, 'meaning', 'practice', targets, rand)
      if (pr) out.push(pr)
    }
    const l = take(() => true)
    if (l) {
      const pr = choiceProbe(l, 'listen', 'practice', targets, rand)
      if (pr) out.push(pr)
    }
    for (let k = 0; k < 2; k++) {
      const h = take(fresh)
      if (h) out.push(produceProbe(h, 'holdout', targets))
    }
    const lh = take(fresh)
    if (lh) {
      const pr = choiceProbe(lh, 'listen', 'holdout', targets, rand)
      if (pr) out.push(pr)
    }

    // Transforms: polarity for negatives, time for the first unit of a tense, otherwise person.
    for (const tier of ['practice', 'holdout'] as const) {
      const target = take(tier === 'holdout' ? fresh : () => true)
      if (!target) continue
      const f = target.frame
      const p = SUBJECTS[f.s].person
      let source: Composed | null = null
      let how = ''
      if (info.neg && cellKnown(f.tense, p, false)) {
        source = tryCompose({ ...f, neg: false })
        how = 'Make it negative'
      } else if (info.tense !== 'progressive' && cellKnown('progressive', p, false) && !PERSONS.some((q) => q !== p && cellKnown(info.tense, q, false) && !unit.targets.includes(cellOf(info.tense, q, false)))) {
        source = tryCompose({ ...f, tense: 'progressive', t: known('te.lex.ippudu') ? 'ippudu' : undefined })
        how = info.tense === 'past' ? 'Make it about yesterday' : 'Make it about tomorrow'
      } else {
        const other = subjectsFor().find((s) => SUBJECTS[s].person !== p && cellKnown(f.tense, SUBJECTS[s].person, !!f.neg))
        if (other) source = tryCompose({ ...f, s: other })
        const S = SUBJECTS[f.s]
        how = `Make it about “${S.hint || S.en}”`
      }
      if (source) out.push(produceProbe(target, tier, targets, `${how}:`, source))
    }
  }

  for (const lexId of ctx.unit.lex) {
    const g = ctx.gloss(lexId)
    if (!g) continue
    const rand = seededRandom(`${unit.code}|${lexId}`)
    const others = shuffled(ctx.lexemesSoFar.filter((x) => x !== lexId).map(ctx.gloss).filter((x): x is { rom: string; gloss: string } => !!x && x.gloss !== g.gloss), rand).slice(0, 3)
    if (others.length < 2) continue
    const options = shuffled([g.gloss, ...others.map((o) => o.gloss)], rand)
    out.push({
      id: nextId(), unitId: ctx.unitId, targetIds: [lexId], skill: 'recognition', shape: 'meaning', prompt: `What does “${g.rom}” mean?`,
      givenRom: g.rom, expected: [g.gloss], options, answer: options.indexOf(g.gloss), novel: false, tier: 'practice', validation: 'tutor',
    })
  }

  for (const x of unit.extras) out.push(extraProbe(x))

  function extraProbe(x: ExtraProbe): Probe {
    if (x.kind === 'choice' && x.givenRom) {
      analyze(x.givenRom)
      const opts = x.options ?? []
      const rand = seededRandom(`${unit.code}|${x.givenRom}|${x.shape}`)
      const options = shuffled(opts, rand)
      return {
        id: nextId(), unitId: ctx.unitId, targetIds: x.targets, skill: 'recognition', shape: x.shape ?? 'meaning', prompt: x.prompt,
        givenRom: x.givenRom, givenTe: scriptOf(x.givenRom), expected: [opts[0]], options, answer: options.indexOf(opts[0]), en: opts[0],
        novel: !ctx.seen.has(norm(x.givenRom)), tier: x.tier, validation: lineValidation([x.givenRom], ctx.corpusRoms),
      }
    }
    if (x.kind === 'choice') {
      const opts = x.options ?? []
      for (const o of opts) if (lexicon.has(o.toLowerCase().split(/[\s.,?!]/)[0])) analyze(o)
      const rand = seededRandom(`${unit.code}|${x.prompt}`)
      const options = shuffled(opts, rand)
      return {
        id: nextId(), unitId: ctx.unitId, targetIds: x.targets, skill: x.skill, shape: 'contrast', prompt: x.prompt,
        expected: [opts[0]], options, answer: options.indexOf(opts[0]), novel: x.tier === 'holdout', tier: x.tier,
        validation: lineValidation(opts.filter((o) => /[a-z]/.test(o)), ctx.corpusRoms),
      }
    }
    if (typeof x.expected === 'string') return lineProbe(x, x.expected)
    const c = compose(x.expected!)
    const p = produceProbe(c, x.tier, x.targets, x.prompt, undefined, x.skill)
    if (x.givenRom) {
      analyze(x.givenRom)
      Object.assign(p, { shape: 'answer', givenRom: x.givenRom, givenTe: scriptOf(x.givenRom) })
    }
    if (x.kind === 'produce' && x.skill === 'interaction') p.shape = 'ask'
    return p
  }

  /** A typed-answer prompt for a written-out line: the last word (Telugu is verb-final) must be exact. */
  function lineProbe(x: ExtraProbe, rom: string): Probe {
    analyze(rom)
    const toks = tokensOf(rom)
    const key = toks.at(-1)!
    const subj = SUBJECTS[toks[0]] && !subjectRequired(toks[0]) && toks.length > 2 && (FORMS.has(key) || !!BE[key]) ? toks[0] : undefined
    const optional = toks.filter((t, i) => (i === 0 && t === subj) || ['ippudu', 'ninna', 'repu'].includes(t))
    const required = toks.slice(0, -1).filter((t) => !optional.includes(t))
    const expected = [rom]
    if (subj) {
      const rest = rom.slice(rom.indexOf(' ') + 1)
      expected.push(rest.charAt(0).toUpperCase() + rest.slice(1))
    }
    const novel = !ctx.seen.has(norm(rom))
    if (x.tier === 'holdout' && !novel) throw new Error(`${unit.code}: holdout "${rom}" was already taught`)
    if (x.givenRom) analyze(x.givenRom)
    const shape = x.kind === 'transform' ? 'transform' : x.kind === 'answer' ? 'answer' : x.skill === 'interaction' ? 'ask' : 'translate'
    return {
      id: nextId(), unitId: ctx.unitId, targetIds: x.targets, skill: x.skill, shape, prompt: x.prompt,
      ...(x.givenRom && { givenRom: x.givenRom, givenTe: scriptOf(x.givenRom) }),
      expected, expectedTe: scriptOf(rom), en: x.en, check: { verb: key, required, optional }, novel, tier: x.tier,
      validation: lineValidation([rom, ...(x.givenRom ? [x.givenRom] : [])], ctx.corpusRoms),
    }
  }

  return out
}
