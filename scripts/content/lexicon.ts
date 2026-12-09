// Lexicon and grammar tables for the Lesson 1 curriculum build.
//
// Every Telugu spelling the curriculum uses comes from the tutor's corpus: the 96 sentences are
// aligned word by word (romanization ↔ script) into `lexicon`. Authored sentences are composed
// only from those words. Anything not in the corpus (survival phrases, a few yes/no forms made
// with the -aa rule) is marked draft, for the tutor to confirm.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import type { ContentSet, Person, Tense, Validation } from '../../src/core/types'

export const ROOT = path.resolve(import.meta.dirname, '..', '..')
export const CORPUS_DIR = 'content/sets/telugu-lesson-1-week-1-study-set'
export const corpus = JSON.parse(readFileSync(path.join(ROOT, CORPUS_DIR, 'set.json'), 'utf8')) as ContentSet

export const lexicon = new Map<string, { te: string; validation: Validation }>()

const PUNCT = /[.,!?]/g
export const tokensOf = (s: string) => s.toLowerCase().replace(PUNCT, ' ').trim().split(/\s+/).filter(Boolean)

for (const it of corpus.items.filter((i) => i.kind === 'sentence')) {
  const r = tokensOf(it.rom)
  const t = it.target.replace(PUNCT, ' ').trim().split(/\s+/)
  if (r.length !== t.length) throw new Error(`Can't align "${it.rom}" with "${it.target}"`)
  r.forEach((w, i) => {
    const had = lexicon.get(w)
    if (had && had.te !== t[i]) throw new Error(`Two spellings for "${w}": ${had.te} / ${t[i]}`)
    lexicon.set(w, { te: t[i], validation: 'tutor' })
  })
}
for (const it of corpus.items.filter((i) => i.kind === 'word')) {
  const rom = it.rom.replace(/\s*\(.*\)$/, '').toLowerCase()
  if (/^[a-z]+$/.test(rom) && !lexicon.has(rom)) lexicon.set(rom, { te: it.target, validation: 'tutor' })
}

/** Survival phrases. Common colloquial Telugu, but not from the tutor yet: draft. */
export const SURVIVAL = [
  { id: 'te.chunk.malli_cheppandi', rom: 'Malli cheppandi', te: 'మళ్ళీ చెప్పండి', en: 'Please say it again.' },
  { id: 'te.chunk.nemmadiga', rom: 'Konchem nemmadiga cheppandi', te: 'కొంచెం నెమ్మదిగా చెప్పండి', en: 'Please say it a little slowly.' },
  { id: 'te.chunk.ardham_kaaledu', rom: 'Naaku ardham kaaledu', te: 'నాకు అర్థం కాలేదు', en: "I didn't understand." },
  { id: 'te.chunk.ante_enti', rom: 'Ante enti?', te: 'అంటే ఏంటి?', en: 'What does that mean?' },
]

export const PERSONS: Person[] = ['1sg', '1pl', '2sg', '2resp', '3m', '3f', '3pl']
export const TENSES: Tense[] = ['progressive', 'past', 'future']
export const PERSON_LABEL: Record<Person, string> = { '1sg': 'I', '1pl': 'we', '2sg': 'you (informal)', '2resp': 'you (respectful)', '3m': 'he', '3f': 'she', '3pl': 'they' }
export const TENSE_LABEL: Record<Tense, string> = { progressive: 'now', past: 'yesterday', future: 'tomorrow / habit' }

type Table = Record<Person, string>
const row = (...f: string[]): Table => Object.fromEntries(PERSONS.map((p, i) => [p, f[i]])) as Table

export const VERBS = {
  go: {
    lex: 'te.lex.go',
    progressive: row('velthunnaanu', 'velthunnaamu', 'velthunnaavu', 'velthunnaaru', 'velthunnaadu', 'velthondi', 'velthunnaaru'),
    past: row('vellaanu', 'vellaamu', 'vellaavu', 'vellaaru', 'vellaadu', 'vellindi', 'vellaaru'),
    future: row('velthaanu', 'velthaamu', 'velthaavu', 'velthaaru', 'velthaadu', 'velthundi', 'velthaaru'),
    negFuture: row('vellanu', 'vellamu', 'vellavu', 'vellaru', 'velladu', 'velladhu', 'vellaru'),
    negProgressive: 'vellatledu',
    negPast: 'vellaledu',
    en: { base: 'go', ing: 'going', past: 'went' },
  },
  do: {
    lex: 'te.lex.do',
    progressive: row('chesthunnaanu', 'chesthunnaamu', 'chesthunnaavu', 'chesthunnaaru', 'chesthunnaadu', 'chesthondi', 'chesthunnaaru'),
    past: row('chesaanu', 'chesaamu', 'chesaavu', 'chesaaru', 'chesaadu', 'chesindi', 'chesaaru'),
    future: row('chesthaanu', 'chesthaamu', 'chesthaavu', 'chesthaaru', 'chesthaadu', 'chesthundi', 'chesthaaru'),
    negFuture: row('cheyanu', 'cheyamu', 'cheyavu', 'cheyaru', 'cheyadu', 'cheyadhu', 'cheyaru'),
    negProgressive: 'cheyatledu',
    negPast: 'cheyaledu',
    en: { base: 'do', ing: 'doing', past: 'did' },
  },
} as const
export type Verb = keyof typeof VERBS

export const cellId = (tense: Tense, person: Person, neg = false) =>
  neg ? (tense === 'progressive' ? 'te.neg.progressive' : tense === 'past' ? 'te.neg.past' : `te.neg.future.${person}`) : `te.form.${tense}.${person}`

export function verbForm(v: Verb, tense: Tense, person: Person, neg = false): string {
  const t = VERBS[v]
  if (!neg) return t[tense][person]
  return tense === 'progressive' ? t.negProgressive : tense === 'past' ? t.negPast : t.negFuture[person]
}

/** Yes/no question: the final -u / -i becomes -aa (velthunnaavu → velthunnaavaa). */
export function questionForm(rom: string): string {
  if (!/[ui]$/.test(rom)) throw new Error(`No -aa form for ${rom}`)
  const q = rom.slice(0, -1) + 'aa'
  if (!lexicon.has(q)) {
    const base = lexicon.get(rom)
    if (!base) throw new Error(`No script for ${rom}`)
    const te = base.te.replace(/[\u0C41\u0C3F]$/, '\u0C3E')
    if (te === base.te) throw new Error(`Can't make the -aa form of ${base.te}`)
    lexicon.set(q, { te, validation: 'draft' })
  }
  return q
}

export interface Subject {
  person: Person
  lex: string
  en: string
  hint: string
  dative: string
  obj: string
  proximal?: boolean
  inclusive?: boolean
}

export const SUBJECTS: Record<string, Subject> = {
  nenu: { person: '1sg', lex: 'te.lex.nenu', en: 'I', hint: '', dative: 'naaku', obj: 'me' },
  memu: { person: '1pl', lex: 'te.lex.memu', en: 'we', hint: 'we, not including you', dative: 'maaku', obj: 'us', inclusive: true },
  manamu: { person: '1pl', lex: 'te.lex.manamu', en: 'we', hint: 'we, you and me', dative: 'manaku', obj: 'us', inclusive: true },
  nuvvu: { person: '2sg', lex: 'te.lex.nuvvu', en: 'you', hint: 'you, informal', dative: 'neeku', obj: 'you' },
  meeru: { person: '2resp', lex: 'te.lex.meeru', en: 'you', hint: 'you, respectful', dative: 'meeku', obj: 'you' },
  athanu: { person: '3m', lex: 'te.lex.athanu', en: 'he', hint: 'that man', dative: 'athaniki', obj: 'him' },
  ithanu: { person: '3m', lex: 'te.lex.ithanu', en: 'he', hint: 'this man', dative: 'ithaniki', obj: 'him', proximal: true },
  aame: { person: '3f', lex: 'te.lex.aame', en: 'she', hint: 'that woman', dative: 'aameki', obj: 'her' },
  eeme: { person: '3f', lex: 'te.lex.eeme', en: 'she', hint: 'this woman', dative: 'eemeki', obj: 'her', proximal: true },
  thanu: { person: '3f', lex: 'te.lex.thanu', en: 'she', hint: 'she, someone you both know', dative: 'thanaki', obj: 'her' },
  vaallu: { person: '3pl', lex: 'te.lex.vaallu', en: 'they', hint: 'those people', dative: 'vaallaki', obj: 'them' },
  veellu: { person: '3pl', lex: 'te.lex.veellu', en: 'they', hint: 'these people', dative: 'veellaki', obj: 'them', proximal: true },
}
export const DATIVES: Record<string, string> = Object.fromEntries(Object.entries(SUBJECTS).map(([k, s]) => [s.dative, k]))

export const PLACES: Record<string, { tokens: string[]; en: string; lex: string }> = {
  intiki: { tokens: ['intiki'], en: ' home', lex: 'te.lex.intiki' },
  office: { tokens: ['office', 'ki'], en: ' to the office', lex: 'te.loan.office' },
  park: { tokens: ['park', 'ki'], en: ' to the park', lex: 'te.loan.park' },
  gym: { tokens: ['gym', 'ki'], en: ' to the gym', lex: 'te.loan.gym' },
  dallas: { tokens: ['dallas', 'ki'], en: ' to Dallas', lex: 'te.loan.dallas' },
}

type VerbEn = { base: string; ing: string; past: string }
export const OBJECTS: Record<string, { lex: string; en: VerbEn; bare?: VerbEn; forRecipient?: boolean }> = {
  vanta: { lex: 'te.chunk.vanta', en: { base: 'cook', ing: 'cooking', past: 'cooked' }, forRecipient: true },
  phone: { lex: 'te.chunk.phone', en: { base: 'call', ing: 'calling', past: 'called' }, bare: { base: 'make a call', ing: 'making a call', past: 'made a call' } },
  help: { lex: 'te.chunk.help', en: { base: 'help', ing: 'helping', past: 'helped' } },
  message: { lex: 'te.chunk.message', en: { base: 'message', ing: 'messaging', past: 'messaged' } },
}

export const TIMES: Record<string, { lex: string; en: string }> = {
  ippudu: { lex: 'te.lex.ippudu', en: ' now' },
  ninna: { lex: 'te.lex.ninna', en: ' yesterday' },
  repu: { lex: 'te.lex.repu', en: ' tomorrow' },
  eppudu: { lex: 'te.lex.eppudu', en: '' },
}

export const SIMPLE: Record<string, string> = {
  avunu: 'te.lex.avunu',
  ledu: 'te.lex.ledu',
  ekkadiki: 'te.lex.ekkadiki',
  emi: 'te.lex.emi',
  ki: 'te.morph.ki',
}

/** Every verb surface form (and its -aa question) → what it realises. */
export const FORMS = new Map<string, { lexemeId: string; cellIds: string[]; persons: Person[]; tense: Tense; neg: boolean; question: boolean }>()
for (const v of Object.keys(VERBS) as Verb[]) {
  for (const tense of TENSES)
    for (const neg of [false, true])
      for (const p of PERSONS) {
        const f = verbForm(v, tense, p, neg)
        const add = (rom: string, question: boolean) => {
          const had = FORMS.get(rom)
          const cell = cellId(tense, p, neg)
          if (had) {
            if (!had.persons.includes(p)) had.persons.push(p)
            if (!had.cellIds.includes(cell)) had.cellIds.push(cell)
          } else FORMS.set(rom, { lexemeId: VERBS[v].lex, cellIds: [cell], persons: [p], tense, neg, question })
        }
        add(f, false)
        if (!neg && lexicon.has(f)) add(questionForm(f), true)
      }
}
for (const [rom] of FORMS) if (!lexicon.has(rom)) throw new Error(`Verb form ${rom} has no script`)

export function scriptOf(rom: string): string {
  return rom
    .split(/(\s+)/)
    .map((part) => {
      if (/^\s+$/.test(part) || !part) return part
      const m = part.match(/^([A-Za-z]+)([.,!?]*)$/)
      if (!m) throw new Error(`Bad token "${part}" in "${rom}"`)
      const hit = lexicon.get(m[1].toLowerCase())
      if (!hit) throw new Error(`No verified spelling for "${m[1]}" (in "${rom}")`)
      return hit.te + m[2]
    })
    .join('')
}

export const isDraftLine = (rom: string) => tokensOf(rom).some((w) => lexicon.get(w)?.validation === 'draft')

export interface Analysis {
  lexemeIds: string[]
  cellIds: string[]
  person?: Person
  tense?: Tense
  neg?: boolean
  question?: boolean
}

/** What a Telugu line (romanized) uses: headwords and grammar cells. Throws on unknown words. */
export function analyze(rom: string): Analysis {
  const lex = new Set<string>()
  const cells = new Set<string>()
  const out: Analysis = { lexemeIds: [], cellIds: [] }
  for (const clause of rom.split(/[.?!]/)) {
    let ctx: Person | undefined
    const toks = tokensOf(clause)
    toks.forEach((w, i) => {
      const s = SUBJECTS[w]
      const d = DATIVES[w]
      const f = FORMS.get(w)
      if (s) {
        lex.add(s.lex)
        ctx = s.person
        if (s.proximal) cells.add('te.ref.proximal')
        if (s.inclusive) cells.add('te.pronoun.inclusive')
      } else if (d) {
        const b = SUBJECTS[d]
        lex.add(b.lex)
        cells.add('te.case.recipient')
        if (b.proximal) cells.add('te.ref.proximal')
        if (b.inclusive) cells.add('te.pronoun.inclusive')
      } else if (TIMES[w]) lex.add(TIMES[w].lex)
      else if (w === 'intiki') {
        lex.add(PLACES.intiki.lex)
        cells.add('te.case.destination')
      } else if (PLACES[w]) lex.add(PLACES[w].lex)
      else if (w === 'ki') {
        if (!PLACES[toks[i - 1]]) throw new Error(`"ki" after a non-place in "${rom}"`)
        cells.add('te.case.destination')
      } else if (OBJECTS[w]) lex.add(OBJECTS[w].lex)
      else if (SIMPLE[w]) lex.add(SIMPLE[w])
      else if (f) {
        lex.add(f.lexemeId)
        const person = f.persons.length === 1 ? f.persons[0] : ctx && f.persons.includes(ctx) ? ctx : f.persons[0]
        const cell = f.neg && f.tense !== 'future' ? f.cellIds[0] : cellId(f.tense, person, f.neg)
        cells.add(cell)
        if (f.question) cells.add('te.q.yesno')
        Object.assign(out, { person, tense: f.tense, neg: f.neg, question: f.question || out.question })
      } else throw new Error(`Unknown word "${w}" in "${rom}"`)
    })
  }
  out.lexemeIds = [...lex]
  out.cellIds = [...cells]
  return out
}
