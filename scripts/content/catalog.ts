// The catalog: headwords (lexemes, chunks, morphemes, loanwords), constructions, and their
// independently testable cells. Built from the corpus word list and the verb tables.

import type { Cell, Construction, Lexeme } from '../../src/core/types'
import { BE, CORPORA, corpus, DATIVES, FORMS, lexicon, PERSON_LABEL, PERSONS, SUBJECTS, SURVIVAL, TENSE_LABEL, TENSES, VERBS, cellId } from './lexicon'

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
  // ── Lesson 2 ──
  { id: 'te.lex.ishtam', kind: 'lexeme', rom: 'Ishtam', gloss: 'liking (Naaku X ishtam: I like X)', pos: 'noun', topic: 'feelings', countable: true },
  { id: 'te.lex.kaavaali', kind: 'lexeme', rom: 'Kaavaali', gloss: 'want, need', pos: 'verb', topic: 'feelings', countable: true },
  { id: 'te.lex.vaddhu', kind: 'lexeme', rom: 'Vaddhu', gloss: "don't want", pos: 'verb', topic: 'feelings', countable: true },
  { id: 'te.lex.kaadhu', kind: 'lexeme', rom: 'Kaadhu', gloss: "no, that's not so", pos: 'interjection', topic: 'conversation', countable: true },
  { id: 'te.lex.kadha', kind: 'lexeme', rom: 'Kadha', gloss: "…isn't it?", pos: 'particle', topic: 'conversation', countable: true },
  { id: 'te.lex.mana', kind: 'lexeme', rom: 'Mana', gloss: 'our (yours and mine)', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.naa', kind: 'lexeme', rom: 'Naa', gloss: 'my', pos: 'pronoun', topic: 'people', countable: true },
  { id: 'te.lex.oka', kind: 'lexeme', rom: 'Oka', gloss: 'a, an', pos: 'number', topic: 'numbers', countable: true },
  { id: 'te.lex.okati', kind: 'lexeme', rom: 'Okati', gloss: 'one', pos: 'number', topic: 'numbers', countable: true },
  { id: 'te.lex.chaala', kind: 'lexeme', rom: 'Chaala', gloss: 'a lot, very', pos: 'adverb', topic: 'other', countable: true },
  { id: 'te.lex.watch', kind: 'lexeme', rom: 'Chudatam', word: 'chudatam', gloss: 'to watch, to see', pos: 'verb', topic: 'actions', countable: true },
  { id: 'te.lex.eat', kind: 'lexeme', rom: 'Thinatam', word: 'thinatam', gloss: 'to eat', pos: 'verb', topic: 'actions', countable: true },
  { id: 'te.lex.be', kind: 'lexeme', rom: 'Undatam', word: 'undatam', te: 'ఉండటం', gloss: 'to be (somewhere)', pos: 'verb', topic: 'actions', countable: true },
  { id: 'te.lex.ekkada', kind: 'lexeme', rom: 'Ekkada', gloss: 'where? (at)', pos: 'question word', topic: 'questions', countable: true },
  { id: 'te.chunk.baagunnaanu', kind: 'chunk', rom: 'Baagunnaanu', gloss: "I'm fine", pos: 'phrase', topic: 'conversation', countable: true },
  { id: 'te.lex.aakali', kind: 'lexeme', rom: 'Aakali', gloss: 'hunger', pos: 'noun', topic: 'feelings', countable: true },
  { id: 'te.lex.chali', kind: 'lexeme', rom: 'Chali', gloss: 'cold, chill', pos: 'noun', topic: 'feelings', countable: true },
  { id: 'te.lex.ela', kind: 'lexeme', rom: 'Ela', gloss: 'how?', pos: 'question word', topic: 'questions', countable: true },
  { id: 'te.lex.ala', kind: 'lexeme', rom: 'Ala', gloss: 'like that', pos: 'adverb', topic: 'this and that', countable: true },
  { id: 'te.lex.ila', kind: 'lexeme', rom: 'Ila', gloss: 'like this', pos: 'adverb', topic: 'this and that', countable: true },
  { id: 'te.lex.appudu', kind: 'lexeme', rom: 'Appudu', gloss: 'then, at that time', pos: 'adverb', topic: 'time', countable: true },
  { id: 'te.lex.edi', kind: 'lexeme', rom: 'Edi', gloss: 'which (one)?', pos: 'question word', topic: 'questions', countable: true },
  { id: 'te.lex.adhi', kind: 'lexeme', rom: 'Adhi', gloss: 'that (thing)', pos: 'pronoun', topic: 'this and that', countable: true },
  { id: 'te.lex.idhi', kind: 'lexeme', rom: 'Idhi', gloss: 'this (thing)', pos: 'pronoun', topic: 'this and that', countable: true },
  { id: 'te.morph.ga', kind: 'morpheme', rom: '-ga', word: '-ga', gloss: '-ly: how something is or feels', pos: 'ending', topic: 'grammar', countable: false },
  { id: 'te.morph.lo', kind: 'morpheme', rom: '-lo', word: '-lo', gloss: 'in, at', pos: 'ending', topic: 'grammar', countable: false },
  { id: 'te.loan.pizza', kind: 'lexeme', rom: 'pizza', gloss: 'pizza', pos: 'noun', topic: 'food', countable: false, loanword: true },
  { id: 'te.loan.coffee', kind: 'lexeme', rom: 'coffee', gloss: 'coffee', pos: 'noun', topic: 'food', countable: false, loanword: true },
  { id: 'te.loan.movies', kind: 'lexeme', rom: 'movies', gloss: 'movies', pos: 'noun', topic: 'things', countable: false, loanword: true },
  { id: 'te.loan.flight', kind: 'lexeme', rom: 'flight', gloss: 'flight', pos: 'noun', topic: 'things', countable: false, loanword: true },
  { id: 'te.loan.friend', kind: 'lexeme', rom: 'friend', gloss: 'friend', pos: 'noun', topic: 'people', countable: false, loanword: true },
  { id: 'te.loan.fast', kind: 'lexeme', rom: 'fast', gloss: 'fast', pos: 'adverb', topic: 'other', countable: false, loanword: true },
  { id: 'te.loan.next_week', kind: 'lexeme', rom: 'next week', word: 'next', te: 'నెక్స్ట్ వీక్', gloss: 'next week', pos: 'adverb', topic: 'time', countable: false, loanword: true },
  { id: 'te.loan.delhi', kind: 'lexeme', rom: 'Delhi', gloss: 'Delhi', pos: 'name', topic: 'places', countable: false, loanword: true },
  { id: 'te.loan.mall', kind: 'lexeme', rom: 'mall', gloss: 'mall', pos: 'noun', topic: 'places', countable: false, loanword: true },
  { id: 'te.loan.ravi', kind: 'lexeme', rom: 'Ravi', gloss: 'Ravi (a name)', pos: 'name', topic: 'people', countable: false, loanword: true },
  { id: 'te.loan.priya', kind: 'lexeme', rom: 'Priya', gloss: 'Priya (a name)', pos: 'name', topic: 'people', countable: false, loanword: true },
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
  if (group.startsWith('Verb: watch')) return 'te.lex.watch'
  if (group.startsWith('Verb: eat')) return 'te.lex.eat'
  if (group === 'Be') return 'te.lex.be'
  const verb = group.match(/^Verb: (\w+)/)?.[1]
  if (verb && LEXEMES[`te.lex.${verb}`]) return `te.lex.${verb}`
  // Lesson 3 words also find the baseline headwords (registered later, in baseline/register.ts).
  return LEX.find((l) => (l.word ?? l.rom.toLowerCase()) === r)?.id ?? Object.values(LEXEMES).find((l) => l.rom.toLowerCase() === r)?.id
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
  // Lesson 3's words belong to baseline headwords: baseline/register.ts attaches them.
  if (!id && CORPORA[2].set.items.includes(w)) continue
  if (!id) throw new Error(`Word "${w.rom}" (${w.group}) has no headword`)
  LEXEMES[id].itemIds.push(w.id)
  LEXEMES[id].forms.push({ rom: w.rom, te: w.target, itemId: w.id })
}

const VERB_KEYS = Object.keys(VERBS) as (keyof typeof VERBS)[]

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
  // Lesson 2
  'te.like': ['Like', 'Naaku X ishtam · Naaku X ishtam ledu', 'The one who likes takes -ku / -ki (naaku, neeku); the thing liked comes next; ishtam ends it. Add ledu for "don\'t like".'],
  'te.want': ['Want', 'Naaku X kaavaali · Naaku X vaddhu', 'Same shape as ishtam: to me, X, is wanted. Vaddhu is "don\'t want" (not ledu).'],
  'te.like.q': ['Do you like / want?', 'ishtam → ishtamaa? · kaavaali → kaavaalaa?', 'The same -aa that makes any yes/no question.'],
  'te.experiencer': ['Who likes: me, you', 'Naaku, Neeku, Meeku + ishtam / kaavaali', 'The person who likes, wants or feels is "to me", not "I".'],
  'te.experiencer.other': ['Who likes: someone else', 'Ravi ki, naa friend ki, athaniki + ishtam', 'Put -ki on a name or a person, just like naaku.'],
  'te.poss': ['My, our', 'naa (my) · mana (our: yours and mine)', 'Before the thing: naa friend, mana flight.'],
  'te.be': ['Be somewhere', 'place + lo + unnaanu / unnaavu / unnaaru / unnaadu / undhi', 'The same endings as the verbs: -aanu I, -aavu you, -aaru you (respectful) / they, -aadu he; she / it: undhi.'],
  'te.case.in': ['In a place', 'place + lo: Delhi lo, office lo', '-lo is "in, at"; -ki is "to".'],
  'te.no.kaadhu': ["Kaadhu: that's not so", 'Kaadhu, … · Athanu Ravi kaadhu', 'Correcting something that isn\'t true, or saying someone or something isn\'t X.'],
  'te.q.tag': ["…kadha? (isn't it?)", 'statement + kadha?', 'Check something you think is true. Answer Avunu or Kaadhu.'],
  'te.no.choice': ['Which no', 'Ledu (isn\'t there, don\'t have) · Kaadhu (not so) · Vaddhu (don\'t want)', 'Three different noes.'],
  'te.verb.watch': ['Watch (chudatam)', 'chusthunna- now · chus- past · chusth- future · chuda- not', 'The Lesson 1 endings on a new verb.'],
  'te.verb.eat': ['Eat (thinatam)', 'thintunna- now · thinn- past · thint- future · thina- not', 'The Lesson 1 endings on a new verb.'],
  'te.ref.thanu': ['Thanu: he or she', 'Thanu … velthaadu (he) · Thanu … velthundi (she)', 'Thanu is used for anyone you both know; the verb ending says he or she.'],
  'te.register.respect3': ['Respectful he / she', 'Athanu / Aame + -aaru: velthaaru', 'For an elder or someone you respect, use the -aaru ending even for one person.'],
  'te.q.wh': ['Question words: no -aa', 'ela / eppudu / ekkadiki … -aavu? vs … -aavaa?', 'With a question word the verb keeps its ending; -aa is only for yes/no questions.'],
  'te.demo.thing': ['This, that, which', 'idhi (this) · adhi (that) · edi (which?)', 'For things. Like ila / ala / ela and ippudu / appudu / eppudu: i- here, a- there, e- question.'],
  'te.adv.ga': ['-ga: how', 'word + ga: fast ga, aakali ga', 'Turns a word into how something is done or feels. Works on English words too.'],
  'te.feel': ['How you feel', 'Naaku aakali ga undhi · Naaku chali ga undhi', 'To me it is hungry: the feeler takes -ku, and undhi ends it.'],
}

const GRID: Record<string, Construction['grid']> = {
  'te.form.progressive': 'affirmative', 'te.form.past': 'affirmative', 'te.form.future': 'affirmative',
  'te.neg.progressive': 'negative', 'te.neg.past': 'negative', 'te.neg.future': 'negative',
  'te.q.yesno': 'question', 'te.discourse.qa_shift': 'discourse', 'te.register.you': 'discourse',
  'te.pronoun.inclusive': 'referent', 'te.ref.proximal': 'referent', 'te.case.destination': 'case', 'te.case.recipient': 'case',
  'te.like': 'affirmative', 'te.want': 'affirmative', 'te.like.q': 'question', 'te.experiencer': 'case', 'te.experiencer.other': 'case',
  'te.poss': 'referent', 'te.be': 'affirmative', 'te.case.in': 'case', 'te.no.kaadhu': 'negative', 'te.q.tag': 'question',
  'te.no.choice': 'negative', 'te.verb.watch': 'affirmative', 'te.verb.eat': 'affirmative', 'te.ref.thanu': 'referent',
  'te.register.respect3': 'discourse', 'te.q.wh': 'question', 'te.demo.thing': 'referent', 'te.adv.ga': 'affirmative', 'te.feel': 'affirmative',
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
      forms: VERB_KEYS.map((v) => ({ verb: v, ...formsOf(VERBS[v][tense][p]) })),
    }
  }
  construction(`te.form.${tense}`, ids, tense === 'progressive' ? [] : ['te.form.progressive'])
}
for (const tense of ['progressive', 'past'] as const) {
  const id = `te.neg.${tense}`
  CELLS[id] = {
    id, constructionId: id, label: tense === 'progressive' ? "not · now (everyone)" : "didn't · yesterday (everyone)", tense, polarity: 'neg',
    forms: VERB_KEYS.map((v) => ({ verb: v, ...formsOf(tense === 'progressive' ? VERBS[v].negProgressive : VERBS[v].negPast) })),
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
      forms: VERB_KEYS.map((v) => ({ verb: v, ...formsOf(VERBS[v].negFuture[p]) })),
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
  'te.like.q': ['ishtamaa', 'kaavaalaa'],
  'te.experiencer': ['naaku', 'neeku', 'meeku'],
  'te.experiencer.other': ['athaniki', 'aameki', 'vaallaki'],
  'te.poss': ['naa', 'mana'],
  'te.case.in': ['lo'],
  'te.no.kaadhu': ['kaadhu'],
  'te.q.tag': ['kadha'],
  'te.no.choice': ['ledu', 'kaadhu', 'vaddhu'],
  'te.verb.watch': ['chusthunnaanu', 'chusaanu', 'chusthaanu', 'chudaledu'],
  'te.verb.eat': ['thintunnaanu', 'thinnaanu', 'thintaanu', 'thinaledu'],
  'te.ref.thanu': ['velthaadu', 'velthundi'],
  'te.register.respect3': ['velthaaru', 'chesthaaru'],
  'te.q.wh': ['ela', 'eppudu', 'ekkadiki'],
  'te.demo.thing': ['idhi', 'adhi', 'edi'],
  'te.adv.ga': ['ga'],
  'te.feel': ['aakali', 'chali', 'undhi'],
}
for (const [id, roms] of Object.entries(single)) {
  CELLS[id] = { id, constructionId: id, label: RULES[id][0], polarity: 'pos', forms: roms.map((r) => ({ verb: '', ...formsOf(r) })) }
  construction(id, [id])
}

// Two-cell constructions: like / don't like, want / don't want, be / not there.
const pair: [string, [string, string, string[]][]][] = [
  ['te.like', [['te.like.pos', 'like (ishtam)', ['ishtam']], ['te.like.neg', "don't like (ishtam ledu)", ['ledu']]]],
  ['te.want', [['te.want.pos', 'want (kaavaali)', ['kaavaali']], ['te.want.neg', "don't want (vaddhu)", ['vaddhu']]]],
  ['te.be', [['te.be.loc', 'am / is somewhere (unnaanu…)', ['unnaanu', 'unnaavu', 'unnaaru', 'unnaadu', 'undhi']], ['te.be.neg', "isn't there (lenu…)", ['lenu', 'levu', 'leru', 'ledu']]]],
]
for (const [con, cells] of pair) {
  for (const [id, label, roms] of cells) CELLS[id] = { id, constructionId: con, label, polarity: id.endsWith('neg') ? 'neg' : 'pos', forms: roms.map((r) => ({ verb: '', ...formsOf(r) })) }
  construction(con, cells.map(([id]) => id))
}

export const FORM_INDEX = Object.fromEntries([
  ...[...FORMS].map(([rom, f]) => [rom, { lexemeId: f.lexemeId, cellIds: f.cellIds, ...(f.persons.length === 1 && { person: f.persons[0] }), tense: f.tense, neg: f.neg, question: f.question }]),
  ...Object.entries(BE).map(([rom, b]) => [rom, { lexemeId: 'te.lex.be', cellIds: [b.neg ? 'te.be.neg' : 'te.be.loc'], ...(b.person.length === 1 && { person: b.person[0] }), tense: 'progressive', neg: b.neg, question: !!b.question }]),
])
