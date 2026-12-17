// The exit-test pool: every verb form with an English cue, every headword, and new sentences for
// every structure (never a sentence used in a unit). The app draws each test from it with a seed.

import type { AnswerCheck, Person } from '../../../src/core/types'
import { CELLS, LEXEMES } from '../catalog'
import { analyze, PERSONS, scriptOf as scriptFor, SUBJECTS, tokensOf, VERBS, verbForm } from '../lexicon'
import type { Line } from '../units'
import { LESSON3_EXIT } from './lesson3'
import { verbForms } from './paradigm'
import { EXTRA_FORMS, VERBS3, VOCAB } from './register'
import { framesFor, type Word } from './words'

const norm = (rom: string) => rom.toLowerCase().replace(/[.,!?]/g, '').replace(/\s+/g, ' ').trim()
const SUBJ: Record<Person, [string, string]> = { '1sg': ['I', 'am'], '1pl': ['we', 'are'], '2sg': ['you (informal)', 'are'], '2resp': ['you (respectful)', 'are'], '3m': ['he', 'is'], '3f': ['she', 'is'], '3pl': ['they', 'are'] }
type En = { base: string; ing: string; past: string }

/** Lesson 3 structures come first when naming what a sentence tests; then Lesson 2; then tenses. */
const L3_CELLS = new Set(Object.values(CELLS).filter((c) => /^te\.(have|equational|case\.object|poss\.other|pp\.|join|q\.more|describe|chain|must|can|cannot|wantto|lets|imp|quote|rel|cond|when)/.test(c.id)).map((c) => c.id))
function labelOf(cellIds: string[]): string | null {
  const pick = cellIds.find((c) => L3_CELLS.has(c)) ?? cellIds.find((c) => !/^te\.form\.|^te\.neg\./.test(c) && CELLS[c]) ?? cellIds.find((c) => CELLS[c])
  return pick ? CELLS[pick].label : null
}

export function buildExitPool(revision: string, used: Set<string>) {
  // Verb forms.
  const verbs: { id: string; lexemeId: string; cue: string; en: string; rom: string; te: string; kind: string }[] = []
  const add = (lexemeId: string, kind: string, cue: string, en: string, rom: string, te: string) => verbs.push({ id: `${lexemeId}:${kind}:${rom}`, lexemeId, cue, en, rom, te, kind })
  const tenseItems = (lexemeId: string, en: En, form: (tense: 'progressive' | 'past' | 'future', p: Person, neg: boolean) => [string, string] | undefined, name: string) => {
    for (const p of PERSONS) {
      const [s, be] = SUBJ[p]
      const items: [string, string, [string, string] | undefined][] = [
        ['now', `${s} ${be} ${en.ing}`, form('progressive', p, false)],
        ['past', `${s} ${en.past}`, form('past', p, false)],
        ['future', `${s} will ${en.base}`, form('future', p, false)],
        ["won't", `${s} won't ${en.base}`, form('future', p, true)],
      ]
      for (const [k, e, f] of items) if (f) add(lexemeId, k, `${s} · ${k} · ${name}`, e, f[0], f[1])
    }
  }
  for (const [key, v] of Object.entries(VERBS)) {
    tenseItems(v.lex, v.en, (tense, p, neg) => {
      const rom = verbForm(key as keyof typeof VERBS, tense, p, neg)
      return [rom, scriptFor(rom)]
    }, v.en.base)
  }
  for (const v of VERBS3) {
    const fs = verbForms(v)
    const f = (kind: string, p?: Person) => fs.find((x) => x.kind === kind && (!p || x.persons.includes(p)))
    tenseItems(v.id, v.en, (tense, p, neg) => {
      const x = f(neg ? "won't" : tense === 'progressive' ? 'now' : tense, p)
      return x ? [x.rom, x.te] : undefined
    }, v.en.base)
    const nn = f('not now'), np = f("didn't"), can = f('can', '1sg'), cant = f("can't", '1sg')
    if (np) add(v.id, "didn't", `didn't · ${v.en.base}`, `didn't ${v.en.base} (anyone)`, np.rom, np.te)
    if (nn) add(v.id, 'not now', `not now · ${v.en.base}`, `isn't ${v.en.ing} now (anyone)`, nn.rom, nn.te)
    add(v.id, 'must', `must · ${v.en.base}`, `have to ${v.en.base}`, v.must[0], v.must[1])
    if (can) add(v.id, 'can', `I · can · ${v.en.base}`, `I can ${v.en.base}`, can.rom, can.te)
    if (cant) add(v.id, "can't", `I · can't · ${v.en.base}`, `I can't ${v.en.base}`, cant.rom, cant.te)
    add(v.id, 'please', `please · ${v.en.base}`, `please ${v.en.base} (polite)`, v.polite[0], v.polite[1])
    add(v.id, "don't", `don't · ${v.en.base}`, `don't ${v.en.base}!`, v.dont[0], v.dont[1])
    add(v.id, 'and then', `and then · ${v.en.base}`, `having ${v.en.pp} (… and then)`, v.participle[0], v.participle[1])
    add(v.id, 'if', `if · ${v.en.base}`, `if (someone) ${v.en.base}s`, v.conditional[0], v.conditional[1])
  }
  for (const [k, x] of Object.entries(EXTRA_FORMS)) {
    const v = Object.values(VERBS).find((y) => y.lex === `te.lex.${k}`)
    if (!v) continue
    add(v.lex, 'must', `must · ${v.en.base}`, `have to ${v.en.base}`, x.must[0], x.must[1])
    add(v.lex, 'please', `please · ${v.en.base}`, `please ${v.en.base} (polite)`, x.polite[0], x.polite[1])
    add(v.lex, 'and then', `and then · ${v.en.base}`, `having ${v.en.past} (… and then)`, x.participle[0], x.participle[1])
  }

  // Words: every headword with Telugu of its own (not loanwords, endings or names).
  const words = Object.values(LEXEMES)
    .filter((l) => l.countable && !l.loanword && l.kind !== 'morpheme' && l.te && /^[A-Za-z ?.,!']+$/.test(l.rom))
    .map((l) => ({ id: l.id, lexemeId: l.id, rom: l.rom.replace(/^-/, ''), te: l.te, en: l.gloss, lesson: l.validation === 'draft' && VOCAB.some((v) => v.id === l.id) ? 4 : 1 }))

  // Sentences: authored per structure, plus every word's frames, never one used in a unit.
  const sentences: { id: string; cellIds: string[]; label: string; en: string; rom: string; te: string; expected: string[]; check: AnswerCheck }[] = []
  const seen = new Set<string>()
  const per = new Map<string, number>()
  const addSentence = (rom: string, en: string, cap = 12) => {
    const k = norm(rom)
    if (used.has(k) || seen.has(k)) return
    let a
    try {
      a = analyze(rom)
    } catch {
      return
    }
    const label = labelOf(a.cellIds)
    if (!label || (per.get(label) ?? 0) >= cap) return
    seen.add(k)
    per.set(label, (per.get(label) ?? 0) + 1)
    const toks = tokensOf(rom)
    const optional = toks.filter((t, i) => (i === 0 && SUBJECTS[t] && !['memu', 'manamu', 'meeru', 'vaallu', 'thanu', 'ithanu', 'eeme', 'veellu'].includes(t)) || ['ippudu', 'ninna', 'repu'].includes(t))
    sentences.push({ id: k.replace(/\s+/g, '_'), cellIds: a.cellIds, label, en, rom, te: scriptFor(rom), expected: [rom], check: { verb: toks.at(-1)!, required: toks.slice(0, -1).filter((t) => !optional.includes(t)), optional } })
  }
  for (const lines of Object.values(LESSON3_EXIT) as Line[][]) for (const l of lines) addSentence(l.rom, l.en, 20)
  const all: Word[] = [...VOCAB.map((v): Word => ({ kind: 'vocab', v })), ...VERBS3.map((v): Word => ({ kind: 'verb', v }))]
  for (const w of all) for (const s of framesFor(w)) if (w.kind === 'verb' || w.v.frame !== 'phrase') addSentence(s.rom, s.hint ? `${s.en} (${s.hint})` : s.en)

  const speaking = {
    monologue: ['your day today', 'last weekend', 'your plans for next week', 'your family', 'your home and where you live', "food you like and don't"],
    questions: [
      'What is your name? Where are you from?', 'Where do you live? Who do you live with?', 'What did you do yesterday?', 'What will you do tomorrow?',
      'What do you like to eat? What don\'t you like?', 'What do you do for work?', 'Do you have brothers or sisters?', 'Why are you learning Telugu?',
      'Where did you go last weekend?', 'What do you have to do this week?', 'Can you cook? What can you make?', 'What do you feel like doing now?',
      'How do you go to work?', 'What time do you wake up?', 'What will you do if it rains tomorrow?',
    ],
  }
  return { revision, verbs, words, sentences, speaking }
}
