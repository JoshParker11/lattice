// The catalog: headwords (lexemes, chunks, morphemes, loanwords), constructions, and their
// independently testable cells. Built from the corpus word list and the verb tables.

import type { Cell, Construction, Lexeme } from '../../src/core/types'
import { corpus, DATIVES, FORMS, lexicon, PERSON_LABEL, PERSONS, SUBJECTS, SURVIVAL, TENSE_LABEL, TENSES, VERBS, cellId } from './lexicon'

type L = Omit<Lexeme, 'forms' | 'itemIds' | 'validation' | 'te'> & { te?: string; word?: string }

const LEX: L[] = [
  { id: 'te.lex.nenu', kind: 'lexeme', rom: 'Nenu', gloss: 'I', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.memu', kind: 'lexeme', rom: 'Memu', gloss: 'we (not including you)', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.manamu', kind: 'lexeme', rom: 'Manamu', gloss: 'we (you and me)', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.nuvvu', kind: 'lexeme', rom: 'Nuvvu', gloss: 'you (informal)', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.meeru', kind: 'lexeme', rom: 'Meeru', gloss: 'you (respectful / plural)', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.thanu', kind: 'lexeme', rom: 'Thanu', gloss: 'he / she (semi-formal)', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.athanu', kind: 'lexeme', rom: 'Athanu', gloss: 'he, that man', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.ithanu', kind: 'lexeme', rom: 'Ithanu', gloss: 'he, this man', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.aame', kind: 'lexeme', rom: 'Aame', gloss: 'she, that woman', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.eeme', kind: 'lexeme', rom: 'Eeme', gloss: 'she, this woman', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.vaallu', kind: 'lexeme', rom: 'Vaallu', gloss: 'they, those people', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.veellu', kind: 'lexeme', rom: 'Veellu', gloss: 'they, these people', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.go', kind: 'lexeme', rom: 'Vellatam', word: 'vellatam', gloss: 'to go', pos: 'verb', topic: 'actions', countable: true },
  { id: 'te.lex.do', kind: 'lexeme', rom: 'Cheyatam', word: 'cheyatam', gloss: 'to do', pos: 'verb', topic: 'actions', countable: true },
  { id: 'te.lex.avunu', kind: 'lexeme', rom: 'Avunu', gloss: 'yes', pos: 'interjection', topic: 'conversation', countable: true },
  { id: 'te.lex.ledu', kind: 'lexeme', rom: 'Ledu', gloss: "no; isn't", pos: 'interjection', topic: 'conversation', countable: true },
  { id: 'te.lex.ninna', kind: 'lexeme', rom: 'Ninna', gloss: 'yesterday', pos: 'adverb', topic: 'time', countable: true },
  { id: 'te.lex.ippudu', kind: 'lexeme', rom: 'Ippudu', gloss: 'now', pos: 'adverb', topic: 'time', countable: true },
  { id: 'te.lex.repu', kind: 'lexeme', rom: 'Repu', gloss: 'tomorrow', pos: 'adverb', topic: 'time', countable: true },
  { id: 'te.lex.ekkadiki', kind: 'lexeme', rom: 'Ekkadiki', gloss: 'where to?', pos: 'question word', topic: 'questions', countable: true },
  { id: 'te.lex.eppudu', kind: 'lexeme', rom: 'Eppudu', gloss: 'when?', pos: 'question word', topic: 'questions', countable: true },
  { id: 'te.lex.emi', kind: 'lexeme', rom: 'Emi', gloss: 'what?', pos: 'question word', topic: 'questions', countable: true },
  { id: 'te.lex.intiki', kind: 'lexeme', rom: 'Intiki', gloss: '(to) home', pos: 'noun', topic: 'places', countable: true },
  { id: 'te.chunk.vanta', kind: 'chunk', rom: 'Vanta cheyatam', word: 'vanta cheyatam', gloss: 'to cook', pos: 'phrase', topic: 'actions', countable: true },
  { id: 'te.chunk.phone', kind: 'chunk', rom: 'Phone cheyatam', word: 'phone cheyatam', gloss: 'to call', pos: 'phrase', topic: 'actions', countable: true },
  { id: 'te.chunk.help', kind: 'chunk', rom: 'Help cheyatam', word: 'help cheyatam', gloss: 'to help', pos: 'phrase', topic: 'actions', countable: true },
  { id: 'te.chunk.message', kind: 'chunk', rom: 'Message cheyatam', word: 'message cheyatam', gloss: 'to message', pos: 'phrase', topic: 'actions', countable: true },
  { id: 'te.morph.ki', kind: 'morpheme', rom: '-ku / -ki', word: '-ku / -ki', gloss: 'to (a place or a person)', pos: 'ending', topic: 'grammar', countable: false },
  { id: 'te.morph.aa', kind: 'morpheme', rom: '-aa', word: '-aa', gloss: 'turns a statement into a yes/no question', pos: 'ending', topic: 'grammar', countable: false },
  { id: 'te.loan.office', kind: 'lexeme', rom: 'office', gloss: 'office', pos: 'noun', topic: 'places', countable: false, loanword: true },
  { id: 'te.loan.park', kind: 'lexeme', rom: 'park', gloss: 'park', pos: 'noun', topic: 'places', countable: false, loanword: true },
  { id: 'te.loan.gym', kind: 'lexeme', rom: 'gym', gloss: 'gym', pos: 'noun', topic: 'places', countable: false, loanword: true },
  { id: 'te.loan.dallas', kind: 'lexeme', rom: 'Dallas', gloss: 'Dallas', pos: 'name', topic: 'places', countable: false, loanword: true },
]

const words = corpus.items.filter((i) => i.kind === 'word')
const wordRom = (r: string) => r.replace(/\s*\(.*\)$/, '').toLowerCase()
const wordByRom = new Map(words.map((w) => [wordRom(w.rom), w]))

/** The lexeme a corpus word entry belongs to (pronoun case forms and verb forms join their headword). */
export function lexemeOfWord(rom: string, group: string): string | undefined {
  const r = wordRom(rom)
  if (SUBJECTS[r]) return SUBJECTS[r].lex
  if (DATIVES[r]) return SUBJECTS[DATIVES[r]].lex
  if (group.startsWith('Verb: go')) return 'te.lex.go'
  if (group.startsWith('Verb: do')) return 'te.lex.do'
  return LEX.find((l) => (l.word ?? l.rom.toLowerCase()) === r)?.id
}

export const LEXEMES: Record<string, Lexeme> = {}
for (const l of LEX) {
  const key = l.word ?? l.rom.toLowerCase()
  const w = wordByRom.get(key)
  const te = l.te ?? w?.target ?? lexicon.get(key)?.te
  if (!te) throw new Error(`No script for lexeme ${l.id}`)
  const { word: _w, ...rest } = l
  void _w
  LEXEMES[l.id] = { ...rest, te, forms: [], itemIds: [], validation: 'tutor' }
}
for (const s of SURVIVAL)
  LEXEMES[s.id] = { id: s.id, kind: 'chunk', rom: s.rom, te: s.te, gloss: s.en, pos: 'phrase', topic: 'survival', countable: true, forms: [], itemIds: [], validation: 'draft' }

for (const w of words) {
  const id = lexemeOfWord(w.rom, w.group ?? '')
  if (!id) throw new Error(`Word "${w.rom}" (${w.group}) has no headword`)
  LEXEMES[id].itemIds.push(w.id)
  LEXEMES[id].forms.push({ rom: w.rom, te: w.target, itemId: w.id })
}

export const CELLS: Record<string, Cell> = {}
export const CONSTRUCTIONS: Record<string, Construction> = {}

const formsOf = (rom: string) => {
  const w = wordByRom.get(rom)
  return { rom: rom.charAt(0).toUpperCase() + rom.slice(1), te: lexicon.get(rom)!.te, ...(w && { itemId: w.id }) }
}

const RULES: Record<string, [title: string, rule: string, explanation: string]> = {
  'te.form.progressive': ['Now (progressive)', 'velthunna- / chesthunna- + person ending', 'Something happening right now. The stem says what, the ending says who: -naanu I, -naamu we, -naavu you (informal), -naaru you (respectful) / they, -naadu he; she is -ondi.'],
  'te.form.past': ['Yesterday (past)', 'vell- / ches- + -aanu, -aamu, -aavu, -aaru, -aadu; she -indi', 'A finished action. The past stem differs from the now-stem: vell- (went) vs velth- (going), ches- (did) vs chesth- (doing).'],
  'te.form.future': ['Tomorrow / habit (future)', 'velth- / chesth- + -aanu, -aamu, -aavu, -aaru, -aadu; she -undi', 'Will do, or does habitually; context decides.'],
  'te.neg.progressive': ["Isn't happening now", 'vellatledu / cheyatledu for every person', 'One form for everyone; the pronoun says who.'],
  'te.neg.past': ["Didn't happen", 'vellaledu / cheyaledu for every person', "One form for everyone. Don't confuse it with vellatledu (not now)."],
  'te.neg.future': ["Won't happen", 'vell- / chey- + short endings: -anu, -amu, -avu, -aru, -adu; she -adhu', 'Short vowels: vellanu (I won\'t go) vs vellaanu (I went).'],
  'te.q.yesno': ['Yes/no questions', 'final -u / -i → -aa', 'Velthunnaavu → Velthunnaavaa? Answer Avunu or Ledu.'],
  'te.discourse.qa_shift': ['Answering: you → I', 'Meeru …-naaru? → Nenu …-naanu', 'When asked about yourself, switch the pronoun and the ending.'],
  'te.register.you': ['Informal or respectful you', 'Nuvvu (friends, younger) vs Meeru (elders, polite, plural)', 'Choose by relationship, not by grammar.'],
  'te.pronoun.inclusive': ['We: with or without you', 'Memu / Maaku (not you) vs Manamu / Manaku (you and me)', 'Telugu marks whether the listener is included.'],
  'te.case.destination': ['To a place', '-ki / -ku after a place: intiki, office ki', 'Where someone goes.'],
  'te.case.recipient': ['To a person', '-ki / -ku on the person: naaku, meeku, athaniki', 'The person you help, call or message.'],
  'te.ref.proximal': ['This one / that one', 'Ithanu, Eeme, Veellu (here) vs Athanu, Aame, Vaallu (there)', 'Proximal vs distal people.'],
}

const GRID: Record<string, Construction['grid']> = {
  'te.form.progressive': 'affirmative', 'te.form.past': 'affirmative', 'te.form.future': 'affirmative',
  'te.neg.progressive': 'negative', 'te.neg.past': 'negative', 'te.neg.future': 'negative',
  'te.q.yesno': 'question', 'te.discourse.qa_shift': 'discourse', 'te.register.you': 'discourse',
  'te.pronoun.inclusive': 'referent', 'te.ref.proximal': 'referent', 'te.case.destination': 'case', 'te.case.recipient': 'case',
}

function construction(id: string, cellIds: string[], contrasts: string[] = []) {
  const [title, rule, explanation] = RULES[id]
  CONSTRUCTIONS[id] = { id, title, grid: GRID[id], rule, explanation, prerequisites: [], cellIds, contrasts, validation: 'tutor' }
}

for (const tense of TENSES) {
  const ids: string[] = []
  for (const p of PERSONS) {
    const id = cellId(tense, p)
    ids.push(id)
    CELLS[id] = {
      id, constructionId: `te.form.${tense}`, label: `${PERSON_LABEL[p]} · ${TENSE_LABEL[tense]}`, person: p, tense, polarity: 'pos',
      forms: (['go', 'do'] as const).map((v) => ({ verb: v, ...formsOf(VERBS[v][tense][p]) })),
    }
  }
  construction(`te.form.${tense}`, ids, tense === 'progressive' ? [] : ['te.form.progressive'])
}
for (const tense of ['progressive', 'past'] as const) {
  const id = `te.neg.${tense}`
  CELLS[id] = {
    id, constructionId: id, label: tense === 'progressive' ? "not · now (everyone)" : "didn't · yesterday (everyone)", tense, polarity: 'neg',
    forms: (['go', 'do'] as const).map((v) => ({ verb: v, ...formsOf(tense === 'progressive' ? VERBS[v].negProgressive : VERBS[v].negPast) })),
  }
  construction(id, [id], tense === 'past' ? ['te.neg.progressive'] : ['te.form.progressive'])
}
{
  const ids: string[] = []
  for (const p of PERSONS) {
    const id = cellId('future', p, true)
    ids.push(id)
    CELLS[id] = {
      id, constructionId: 'te.neg.future', label: `${PERSON_LABEL[p]} · won't`, person: p, tense: 'future', polarity: 'neg',
      forms: (['go', 'do'] as const).map((v) => ({ verb: v, ...formsOf(VERBS[v].negFuture[p]) })),
    }
  }
  construction('te.neg.future', ids, ['te.form.past'])
}
const single: Record<string, string[]> = {
  'te.q.yesno': ['velthunnaavaa', 'chesaavaa'],
  'te.discourse.qa_shift': ['velthunnaaru', 'velthunnaanu'],
  'te.register.you': ['nuvvu', 'meeru'],
  'te.pronoun.inclusive': ['memu', 'manamu'],
  'te.case.destination': ['intiki'],
  'te.case.recipient': ['naaku', 'neeku', 'meeku', 'athaniki', 'aameki', 'vaallaki'],
  'te.ref.proximal': ['ithanu', 'athanu', 'eeme', 'aame', 'veellu', 'vaallu'],
}
for (const [id, roms] of Object.entries(single)) {
  CELLS[id] = { id, constructionId: id, label: RULES[id][0], polarity: 'pos', forms: roms.map((r) => ({ verb: '', ...formsOf(r) })) }
  construction(id, [id])
}

export const FORM_INDEX = Object.fromEntries(
  [...FORMS].map(([rom, f]) => [rom, { lexemeId: f.lexemeId, cellIds: f.cellIds, ...(f.persons.length === 1 && { person: f.persons[0] }), tense: f.tense, neg: f.neg, question: f.question }]),
)
