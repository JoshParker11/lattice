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
export const CORPUS2_DIR = 'content/sets/telugu-lesson-2-study-set'
export const CORPUS3_DIR = 'content/sets/telugu-lesson-3-study-set'
const readSet = (dir: string) => JSON.parse(readFileSync(path.join(ROOT, dir, 'set.json'), 'utf8')) as ContentSet
/** The tutor's corpora, one per lesson. Lesson 2's script was transcribed from the tutor's romanized notes. */
export const CORPORA = [{ dir: CORPUS_DIR, set: readSet(CORPUS_DIR) }, { dir: CORPUS2_DIR, set: readSet(CORPUS2_DIR) }, { dir: CORPUS3_DIR, set: readSet(CORPUS3_DIR) }]
/** Lessons 2 and 3 were romanized by the tutor; their script was transcribed. */
const transcribed = (it: ContentSet['items'][number]) => CORPORA.slice(1).some((c) => c.set.items.includes(it))
export const corpus = { items: CORPORA.flatMap((c) => c.set.items) } as Pick<ContentSet, 'items'>
/** Lesson 2 words whose Telugu script was transcribed (not written by the tutor): listed for a check. */
export const TRANSCRIBED = new Set<string>()

export const lexicon = new Map<string, { te: string; validation: Validation; baseline?: boolean }>()

/** What a baseline (Lesson 3–4) word does in a sentence; filled in by baseline/register.ts. */
export type ExtRole =
  | 'noun' | 'person' | 'place' | 'place-to' | 'place-in' | 'thing'
  | 'postposition' | 'object' | 'possessive' | 'quote' | 'case' | 'connector'
  | 'adjective' | 'adverb' | 'time' | 'number' | 'question' | 'phrase' | 'experiencer'
  | 'verb-form' | 'want-to' | 'name' | 'doverb'
export interface ExtWord {
  role: ExtRole
  lex?: string
  cells?: string[]
  /** Pronoun forms: the subject pronoun they belong to. */
  of?: string
}
export const EXT = new Map<string, ExtWord>()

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
    if (transcribed(it)) TRANSCRIBED.add(w)
  })
}
for (const it of corpus.items.filter((i) => i.kind === 'word')) {
  const rom = it.rom.replace(/\s*\(.*\)$/, '').toLowerCase()
  if (/^[a-z]+$/.test(rom) && !lexicon.has(rom)) {
    lexicon.set(rom, { te: it.target, validation: 'tutor' })
    if (transcribed(it)) TRANSCRIBED.add(rom)
  }
}

/**
 * Lesson 2 words not in the tutor's lines: the other persons of be, watch and eat (made by the
 * Lesson 1 patterns), a few loanwords and names, and -aa questions on like / want. Draft.
 */
const EXTRA: Record<string, string> = {
  // be (somewhere)
  unnaamu: 'ఉన్నాము', unnaavu: 'ఉన్నావు', unnaaru: 'ఉన్నారు', unnaadu: 'ఉన్నాడు', lemu: 'లేము', levu: 'లేవు', leru: 'లేరు',
  baagunnaanu: 'బాగున్నాను', ekkada: 'ఎక్కడ',
  ishtamaa: 'ఇష్టమా', kaavaalaa: 'కావాలా',
  // loanwords and names
  coffee: 'కాఫీ', friend: 'ఫ్రెండ్', fast: 'ఫాస్ట్', ravi: 'రవి', priya: 'ప్రియ',
  // watch
  chusthunnaamu: 'చూస్తున్నాము', chusthunnaavu: 'చూస్తున్నావు', chusthunnaaru: 'చూస్తున్నారు', chusthunnaadu: 'చూస్తున్నాడు', chusthondi: 'చూస్తోంది',
  chusaamu: 'చూసాము', chusaavu: 'చూసావు', chusaaru: 'చూసారు', chusaadu: 'చూసాడు', chusindi: 'చూసింది',
  chusthaamu: 'చూస్తాము', chusthaavu: 'చూస్తావు', chusthaaru: 'చూస్తారు', chusthaadu: 'చూస్తాడు', chusthundi: 'చూస్తుంది',
  chudanu: 'చూడను', chudamu: 'చూడము', chudavu: 'చూడవు', chudaru: 'చూడరు', chudadu: 'చూడడు', chudadhu: 'చూడదు',
  chudatledu: 'చూడట్లేదు', chudaledu: 'చూడలేదు',
  // eat
  thintunnaamu: 'తింటున్నాము', thintunnaavu: 'తింటున్నావు', thintunnaaru: 'తింటున్నారు', thintunnaadu: 'తింటున్నాడు', thintondi: 'తింటోంది',
  thinnaamu: 'తిన్నాము', thinnaaru: 'తిన్నారు', thinnaadu: 'తిన్నాడు', thinnadi: 'తిన్నది',
  thintaamu: 'తింటాము', thintaavu: 'తింటావు', thintaaru: 'తింటారు', thintaadu: 'తింటాడు', thintundi: 'తింటుంది',
  thinanu: 'తినను', thinamu: 'తినము', thinavu: 'తినవు', thinaru: 'తినరు', thinadu: 'తినడు', thinadhu: 'తినదు',
  thinatledu: 'తినట్లేదు', thinaledu: 'తినలేదు',
}
for (const [rom, te] of Object.entries(EXTRA)) if (!lexicon.has(rom)) lexicon.set(rom, { te, validation: 'draft' })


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
  watch: {
    lex: 'te.lex.watch',
    progressive: row('chusthunnaanu', 'chusthunnaamu', 'chusthunnaavu', 'chusthunnaaru', 'chusthunnaadu', 'chusthondi', 'chusthunnaaru'),
    past: row('chusaanu', 'chusaamu', 'chusaavu', 'chusaaru', 'chusaadu', 'chusindi', 'chusaaru'),
    future: row('chusthaanu', 'chusthaamu', 'chusthaavu', 'chusthaaru', 'chusthaadu', 'chusthundi', 'chusthaaru'),
    negFuture: row('chudanu', 'chudamu', 'chudavu', 'chudaru', 'chudadu', 'chudadhu', 'chudaru'),
    negProgressive: 'chudatledu',
    negPast: 'chudaledu',
    en: { base: 'watch', ing: 'watching', past: 'watched' },
  },
  eat: {
    lex: 'te.lex.eat',
    progressive: row('thintunnaanu', 'thintunnaamu', 'thintunnaavu', 'thintunnaaru', 'thintunnaadu', 'thintondi', 'thintunnaaru'),
    past: row('thinnaanu', 'thinnaamu', 'thinnaavu', 'thinnaaru', 'thinnaadu', 'thinnadi', 'thinnaaru'),
    future: row('thintaanu', 'thintaamu', 'thintaavu', 'thintaaru', 'thintaadu', 'thintundi', 'thintaaru'),
    negFuture: row('thinanu', 'thinamu', 'thinavu', 'thinaru', 'thinadu', 'thinadhu', 'thinaru'),
    negProgressive: 'thinatledu',
    negPast: 'thinaledu',
    en: { base: 'eat', ing: 'eating', past: 'ate' },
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
  /** Thanu: he or she; the verb ending says which. */
  also?: Person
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
  thanu: { person: '3f', lex: 'te.lex.thanu', en: 'she', hint: 'she, someone you both know', dative: 'thanaki', obj: 'her', also: '3m' },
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
  delhi: { tokens: ['delhi', 'ki'], en: ' to Delhi', lex: 'te.loan.delhi' },
  mall: { tokens: ['mall', 'ki'], en: ' to the mall', lex: 'te.loan.mall' },
}

/** Lesson 2: things (loanwords), people's names, and plain words with no grammar of their own. */
export const NOUNS: Record<string, string> = {
  pizza: 'te.loan.pizza', coffee: 'te.loan.coffee', movies: 'te.loan.movies', flight: 'te.loan.flight', friend: 'te.loan.friend',
  fast: 'te.loan.fast', next: 'te.loan.next_week', week: 'te.loan.next_week',
}
export const NAMES: Record<string, string> = { ravi: 'te.loan.ravi', priya: 'te.loan.priya' }
export const WORDS2: Record<string, string> = {
  ishtam: 'te.lex.ishtam', ishtamaa: 'te.lex.ishtam', kaavaali: 'te.lex.kaavaali', kaavaalaa: 'te.lex.kaavaali', vaddhu: 'te.lex.vaddhu',
  kaadhu: 'te.lex.kaadhu', kadha: 'te.lex.kadha', mana: 'te.lex.mana', naa: 'te.lex.naa', oka: 'te.lex.oka', okati: 'te.lex.okati',
  chaala: 'te.lex.chaala', ela: 'te.lex.ela', ala: 'te.lex.ala', ila: 'te.lex.ila', appudu: 'te.lex.appudu', edi: 'te.lex.edi',
  adhi: 'te.lex.adhi', idhi: 'te.lex.idhi', aakali: 'te.lex.aakali', chali: 'te.lex.chali', ga: 'te.morph.ga', lo: 'te.morph.lo',
  baagunnaanu: 'te.chunk.baagunnaanu', ekkada: 'te.lex.ekkada',
}
/** Be (somewhere): present forms and their negatives. Ledu (he / she / it isn't) is the same word as "no". */
export const BE: Record<string, { person: Person[]; neg: boolean; question?: boolean }> = {
  unnaanu: { person: ['1sg'], neg: false }, unnaamu: { person: ['1pl'], neg: false }, unnaavu: { person: ['2sg'], neg: false },
  unnaaru: { person: ['2resp', '3pl'], neg: false }, unnaadu: { person: ['3m'], neg: false }, undhi: { person: ['3f'], neg: false },
  lenu: { person: ['1sg'], neg: true }, lemu: { person: ['1pl'], neg: true }, levu: { person: ['2sg'], neg: true }, leru: { person: ['2resp', '3pl'], neg: true },
}
for (const [rom, b] of Object.entries({ ...BE })) if (!b.neg) BE[questionForm(rom)] = { ...b, question: true }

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

/** Predicates of "to me it is …" sentences: the person who likes, wants or feels takes -ku / -ki. */
const EXPERIENCER = new Set(['ishtam', 'ishtamaa', 'kaavaali', 'kaavaalaa', 'vaddhu'])

/** What a Telugu line (romanized) uses: headwords and grammar cells. Throws on unknown words. */
export function analyze(rom: string): Analysis {
  const lex = new Set<string>()
  const cells = new Set<string>()
  const out: Analysis = { lexemeIds: [], cellIds: [] }
  for (const clause of rom.split(/[.?!]/)) {
    let ctx: Person | undefined
    let ctxWord = ''
    const toks = tokensOf(clause)
    const ext = (t: string | undefined) => (t ? EXT.get(t) : undefined)
    const feels = toks.includes('ga') && toks.some((t) => t === 'undhi' || t === 'undhaa' || t === 'ledu')
    // Lesson 3–4: "feel like going" (vellaalani undhi), "I know" (naaku telusu), describing (pedda ga undhi).
    const wantTo = toks.some((t) => ext(t)?.role === 'want-to')
    const describes = toks.some((t) => ext(t)?.role === 'adjective')
    const nominal = toks.some((t) => EXPERIENCER.has(t)) || feels || wantTo || toks.some((t) => ext(t)?.role === 'experiencer')
    const hasVerb = toks.some((t) => FORMS.has(t) || BE[t])
    const personBefore = (i: number) => NAMES[toks[i - 1]] || toks[i - 1] === 'friend' || ['person', 'name'].includes(ext(toks[i - 1])?.role ?? '')
    // Possession: Naaku oka car undhi (I have a car) / Naaku time ledu (I don't have time). Only in
    // Lesson 3–4 sentences (a baseline word present), so Lesson 1–2 analyses never change.
    const have =
      toks.some((t) => EXT.has(t)) && !nominal && !toks.includes('lo') && !toks.some((t) => FORMS.has(t)) &&
      toks.some((t, i) => !!DATIVES[t] || (t === 'ki' && personBefore(i))) && toks.some((t) => !!BE[t] || t === 'ledu')
    // Naa daggara oka car undhi: "near me there is a car" = I have a car (things you have).
    const haveNear =
      !nominal && !toks.includes('lo') && !toks.some((t) => FORMS.has(t)) && toks.some((t) => !!BE[t] || t === 'ledu') &&
      toks.some((t, i) => t === 'daggara' && (toks[i - 1] === 'naa' || toks[i - 1] === 'mana' || ext(toks[i - 1])?.role === 'possessive'))
    const owns = have || haveNear
    toks.forEach((w, i) => {
      const s = SUBJECTS[w]
      const d = DATIVES[w]
      const f = FORMS.get(w)
      if (s) {
        lex.add(s.lex)
        ctx = s.person
        ctxWord = w
        if (s.proximal) cells.add('te.ref.proximal')
        if (s.inclusive) cells.add('te.pronoun.inclusive')
      } else if (d) {
        const b = SUBJECTS[d]
        lex.add(b.lex)
        // Naaku pizza ishtam: the liker, not a recipient. Naaku oka car undhi: the owner.
        if (!have) cells.add(nominal ? (b.person.startsWith('3') ? 'te.experiencer.other' : 'te.experiencer') : 'te.case.recipient')
        if (b.proximal) cells.add('te.ref.proximal')
        if (b.inclusive) cells.add('te.pronoun.inclusive')
      } else if (TIMES[w]) lex.add(TIMES[w].lex)
      else if (w === 'intiki') {
        lex.add(PLACES.intiki.lex)
        cells.add('te.case.destination')
      } else if (PLACES[w]) lex.add(PLACES[w].lex)
      else if (w === 'ki') {
        const prev = toks[i - 1]
        if (PLACES[prev] || ext(prev)?.role === 'place') cells.add('te.case.destination')
        else if (personBefore(i)) {
          if (!have) cells.add(nominal ? 'te.experiencer.other' : 'te.case.recipient')
        } else throw new Error(`"ki" after "${prev}" in "${rom}"`)
      } else if (w === 'lo') {
        if (!PLACES[toks[i - 1]] && !['place', 'thing', 'noun'].includes(ext(toks[i - 1])?.role ?? '')) throw new Error(`"lo" after a non-place in "${rom}"`)
        lex.add(WORDS2.lo)
        cells.add('te.case.in')
      } else if (OBJECTS[w]) lex.add(OBJECTS[w].lex)
      else if (NOUNS[w]) lex.add(NOUNS[w])
      else if (NAMES[w]) lex.add(NAMES[w])
      else if (BE[w]) {
        const b = BE[w]
        lex.add('te.lex.be')
        if (owns) cells.add(b.neg ? 'te.have.neg' : 'te.have')
        else if (!(wantTo && w.startsWith('undh'))) cells.add(feels && w.startsWith('undh') ? (describes ? 'te.describe' : 'te.feel') : b.neg ? 'te.be.neg' : 'te.be.loc')
        if (b.question) cells.add('te.q.yesno')
        const person = ctx && b.person.includes(ctx) ? ctx : b.person[0]
        Object.assign(out, { person, neg: b.neg, question: b.question || out.question })
      } else if (w === 'ledu' && toks.length >= 2 && i === toks.length - 1 && !hasVerb && toks[i - 1] !== 'ishtam') {
        // Athanu office lo ledu / mana flight repu ledu: isn't (there). Naaku aakali ga ledu: not feeling it.
        lex.add(SIMPLE.ledu)
        if (owns) cells.add('te.have.neg')
        else if (!wantTo) cells.add(feels ? (describes ? 'te.describe' : 'te.feel') : 'te.be.neg')
      } else if (SIMPLE[w]) lex.add(SIMPLE[w])
      else if (WORDS2[w]) {
        lex.add(WORDS2[w])
        if (w === 'ishtam') cells.add(toks[i + 1] === 'ledu' ? 'te.like.neg' : 'te.like.pos')
        else if (w === 'kaavaali') cells.add('te.want.pos')
        else if (w === 'vaddhu') cells.add('te.want.neg')
        else if (w === 'ishtamaa' || w === 'kaavaalaa') cells.add('te.like.q')
        else if (w === 'kaadhu') cells.add('te.no.kaadhu')
        else if (w === 'kadha') cells.add('te.q.tag')
        else if (w === 'naa' || w === 'mana') cells.add('te.poss')
        else if (w === 'idhi' || w === 'adhi' || w === 'edi') cells.add('te.demo.thing')
        else if (w === 'ga') cells.add('te.adv.ga')
      } else if (f) {
        lex.add(f.lexemeId)
        let person = f.persons.length === 1 ? f.persons[0] : ctx && f.persons.includes(ctx) ? ctx : f.persons[0]
        if (ctxWord === 'thanu' && !f.persons.includes('3f') && f.persons.includes('3m')) cells.add('te.ref.thanu')
        // Athanu / Aame with -aaru: respectful he or she.
        if ((ctx === '3m' || ctx === '3f') && !f.persons.includes(ctx) && f.persons.includes('3pl') && ctxWord !== 'thanu') {
          person = '3pl'
          cells.add('te.register.respect3')
        }
        const cell = f.neg && f.tense !== 'future' ? f.cellIds[0] : cellId(f.tense, person, f.neg)
        cells.add(cell)
        if (f.lexemeId === 'te.lex.watch' || f.lexemeId === 'te.lex.eat') cells.add(f.lexemeId === 'te.lex.watch' ? 'te.verb.watch' : 'te.verb.eat')
        if (f.question) cells.add('te.q.yesno')
        Object.assign(out, { person, tense: f.tense, neg: f.neg, question: f.question || out.question })
      } else if (ext(w)) {
        const e = ext(w)!
        if (e.lex) lex.add(e.lex)
        // In "naa daggara … undhi" daggara means having it, not nearness.
        if (!(w === 'daggara' && haveNear)) for (const c of e.cells ?? []) cells.add(c)
        // Vellaali ani anukuntunnaanu: must + ani = planning to.
        if (e.role === 'quote' && ext(toks[i - 1])?.cells?.includes('te.must')) cells.add('te.plan')
        const s = e.of ? SUBJECTS[e.of] : undefined
        if (s) {
          lex.add(s.lex)
          if (s.proximal) cells.add('te.ref.proximal')
          if (s.inclusive) cells.add('te.pronoun.inclusive')
        }
      } else throw new Error(`Unknown word "${w}" in "${rom}"`)
    })
  }
  out.lexemeIds = [...lex]
  out.cellIds = [...cells]
  return out
}
