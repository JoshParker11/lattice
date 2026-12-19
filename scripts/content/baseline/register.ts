// Registers the baseline (Lessons 3–4) into the build: spellings into the lexicon (draft), what each
// word does into the sentence analyzer (EXT), verb forms into FORMS, headwords into LEXEMES, the new
// grammar into CELLS / CONSTRUCTIONS, and one flashcard item per new headword.

import { itemIdFor } from '../../../src/core/ids'
import type { AtlasGrid, ContentItem, ItemAnnotation, Person } from '../../../src/core/types'
import { CELLS, CONSTRUCTIONS, FORM_INDEX, LEXEMES, lexemeOfWord } from '../catalog'
import { BE, CORPORA, corpus, DATIVES, EXT, type ExtRole, FORMS, lexicon, NAMES, NOUNS, OBJECTS, PLACES, questionForm, SIMPLE, SUBJECTS, TIMES, tokensOf, WORDS2 } from '../lexicon'
import { GRAMMAR_WORDS } from './grammarWords'
import { extraForms, verbForms } from './paradigm'
import type { Frame, Pair, VerbEntry, VocabEntry } from './types'
import { EXTRA_FORMS, VERBS3 } from './verbs'
import { VOCAB } from './vocab'

const problems: string[] = []
/** Words the tutor's material or Lessons 1–2 already give the analyzer. */
const core = (t: string) =>
  !!(SUBJECTS[t] || DATIVES[t] || TIMES[t] || PLACES[t] || OBJECTS[t] || NOUNS[t] || NAMES[t] || BE[t] || SIMPLE[t] || WORDS2[t] || FORMS.has(t)) ||
  ['ki', 'lo', 'intiki', 'ledu', 'naa', 'mana', 'oka', 'okati', 'chaala', 'ga', 'undhi', 'cheyatam', 'vellatam', 'chudatam', 'thinatam'].includes(t)

function spell([rom, te]: Pair, where: string) {
  const r = tokensOf(rom)
  const t = te.replace(/[.,!?]/g, ' ').trim().split(/\s+/)
  if (r.length !== t.length) return problems.push(`${where}: "${rom}" / "${te}" don't align`)
  r.forEach((w, i) => {
    const had = lexicon.get(w)
    if (had && had.te !== t[i]) problems.push(`${where}: "${w}" is ${had.te}, not ${t[i]}`)
    else if (!had) lexicon.set(w, { te: t[i], validation: 'draft', baseline: true })
  })
}

function ext(token: string, e: { role: ExtRole; lex?: string; cells?: string[]; of?: string }) {
  if (core(token) || EXT.has(token)) return
  EXT.set(token, e)
}

// ── Grammar: the new structures ──────────────────────────────────────────────────────────
type CellDef = [id: string, label: string, examples: string[], polarity?: 'pos' | 'neg']
const NEW_CONSTRUCTIONS: [id: string, title: string, grid: AtlasGrid, rule: string, explanation: string, cells: CellDef[]][] = [
  ['te.have', 'Have / don\'t have', 'affirmative', 'Naa daggara X undhi (things) · Naaku X unnaadu / undhi / unnaaru (people)', 'Things you have: naa daggara (near me) + undhi; ledu for don\'t have. People, time, a fever: naaku + undhi / unnaadu / unnaaru. Naa daggara oka car undhi · Naaku oka thammudu unnaadu.',
    [['te.have', 'have (… undhi / unnaadu)', ['undhi', 'unnaadu', 'unnaaru']], ['te.have.neg', "don't have (… ledu)", ['ledu'], 'neg']]],
  ['te.equational', 'This is …, my name is …', 'referent', 'Idhi naa X · Naa peru X', 'No verb for "is" between two nouns: Idhi naa illu (this is my house), Aame naa amma (she is my mother).', [['te.equational', 'X is Y (no verb)', ['idhi', 'peru']]]],
  ['te.case.object', 'Me, him, them (object)', 'case', 'nannu, ninnu, mimmalni, athanni, aamenu, vaallani · Ravi ni', 'The person something is done to: Nenu athanni chusaanu (I saw him). After a name, add ni.', [['te.case.object', 'object (nannu, athanni, Ravi ni)', ['nannu', 'athanni', 'ni']]]],
  ['te.poss.other', 'Your, his, their', 'referent', 'nee, mee, maa, athani, aame, vaalla + thing', 'Before the thing, like naa: nee phone, athani illu, vaalla ooru.', [['te.poss.other', 'your, his, their (nee, athani, vaalla)', ['nee', 'mee', 'athani', 'vaalla']]]],
  ['te.pp.where', 'Where: on, under, in, near', 'case', 'thing + meedha / kindha / lopala / bayata / daggara / pakkana / venaka', 'Telugu puts the word for "on, under, near" after the thing: table meedha (on the table), naa daggara (near me, with me).',
    [['te.pp.on', 'on (meedha)', ['meedha']], ['te.pp.under', 'under (kindha)', ['kindha']], ['te.pp.inside', 'inside (lopala)', ['lopala']], ['te.pp.outside', 'outside (bayata)', ['bayata']], ['te.pp.near', 'near, at (daggara)', ['daggara']], ['te.pp.beside', 'beside (pakkana)', ['pakkana']], ['te.pp.behind', 'behind (venaka)', ['venaka']]]],
  ['te.pp.who', 'With, for, about, from', 'case', 'person / thing + tho / kosam / gurinchi / nunchi', 'After the word: Ravi tho (with Ravi), mee kosam (for you), naa gurinchi (about me), office nunchi (from the office).',
    [['te.pp.with', 'with (tho)', ['tho']], ['te.pp.for', 'for (kosam)', ['kosam']], ['te.pp.about', 'about (gurinchi)', ['gurinchi']], ['te.pp.from', 'from (nunchi)', ['nunchi']]]],
  ['te.pp.when', 'Before, after, until', 'case', 'time / event + mundhu / tharvaatha / varaku', 'After the time or event: lunch tharvaatha (after lunch), aidu varaku (until five), meeting mundhu (before the meeting).',
    [['te.pp.before', 'before (mundhu)', ['mundhu']], ['te.pp.after', 'after (tharvaatha)', ['tharvaatha']], ['te.pp.until', 'until (varaku)', ['varaku']]]],
  ['te.join', 'But, also, or, because', 'discourse', 'kaani · kooda · ledha · endukante · anduke', 'Joining words: … kaani … (but), … kooda (also, after the word), … ledha … (or), endukante … (because).', [['te.join', 'joining (kaani, kooda, ledha, endukante)', ['kaani', 'kooda', 'ledha', 'endukante']]]],
  ['te.q.more', 'Who, why, how much, how many', 'question', 'evaru · enduku · entha · enni · e', 'Like ela and eppudu: the question word goes where the answer would, and the verb keeps its ending (no -aa).', [['te.q.more', 'who, why, how much, how many', ['evaru', 'enduku', 'entha', 'enni']]]],
  ['te.describe', 'It is big, it is hot', 'affirmative', 'X + ga undhi · baagundhi', 'Describe something with the word + ga undhi: Illu pedda ga undhi (the house is big). Baagundhi: it\'s nice / good.', [['te.describe', 'it is X (… ga undhi)', ['ga', 'undhi']]]],
  ['te.chain', 'Did X and then Y (-i)', 'affirmative', 'velli, chesi, vacchi, thini + the last verb', 'Only the last verb takes the person ending; the earlier ones end in -i: Nenu intiki velli thinnaanu (I went home and ate).', [['te.chain', 'and then (-i: velli, chesi)', ['velli', 'chesi']]]],
  ['te.must', 'Must, have to', 'affirmative', 'verb + -aali: vellaali, cheyyaali', 'One form for everyone: Nenu repu office ki vellaali (I have to go to the office tomorrow).', [['te.must', 'must (-aali)', ['vellaali', 'cheyyaali']]]],
  ['te.can', 'Can, can\'t', 'affirmative', '-gala- (can) · -le- (can\'t) + short endings', 'Nenu Telugu maatlaadagalanu (I can speak Telugu) · Nenu raalenu (I can\'t come). Short endings like won\'t: -nu, -vu, -ru.',
    [['te.can', 'can (-galanu)', ['cheyyagalanu']], ['te.cannot', "can't (-lenu)", ['cheyyalenu'], 'neg']]],
  ['te.wantto', 'Feel like doing', 'affirmative', 'Naaku + verb-aalani + undhi', 'Naaku cinema ki vellaalani undhi (I feel like going to a movie). Ledu: I don\'t feel like it.', [['te.wantto', 'feel like (-aalani undhi)', ['vellaalani']]]],
  ['te.may', 'May, allowed to, might (-achu)', 'affirmative', 'verb + -achu: cheyyachu, vellachu, raavachu', 'Permission or possibility, one form for everyone: Nenu drive cheyyachu (I\'m allowed to drive) · Repu vaana raavachu (it might rain tomorrow). Able to is -galanu: Nenu drive cheyyagalanu.', [['te.may', 'may / might (-achu)', ['cheyyachu', 'vellachu', 'raavachu']]]],
  ['te.plan', 'Planning to, I think I should', 'discourse', 'verb-aali + ani anukuntunnaanu', 'Nenu vellaali ani anukuntunnaanu: I\'m planning to go (I\'m thinking I should go). Must + ani + think.', [['te.plan', 'planning to (-aali ani anukuntunnaanu)', ['ani', 'anukuntunnaanu']]]],
  ['te.lets', "Let's", 'affirmative', 'verb + -dhaam: veldhaam, cheddhaam', "Suggest doing something together: Veldhaam! (let's go)", [['te.lets', "let's (-dhaam)", ['veldhaam', 'cheddhaam']]]],
  ['te.imp', 'Do it, please do, don\'t', 'affirmative', 'raa / randi · cheyyi / cheyyandi · -oddhu', 'A friend: the bare verb (raa, cheyyi). Politely or to an elder: -andi (randi, cheyyandi). Don\'t: -oddhu (velloddhu).',
    [['te.imp', 'command (raa, cheyyi)', ['raa', 'cheyyi']], ['te.imp.polite', 'please (randi, cheyyandi)', ['randi', 'cheyyandi']], ['te.imp.dont', "don't (-oddhu)", ['velloddhu'], 'neg']]],
  ['te.quote', 'Said that, think that (ani)', 'discourse', '… ani cheppaadu / annaadu / anukuntunnaanu', 'Say the words, then ani, then the verb of saying or thinking: Athanu repu vasthaanu ani cheppaadu (he said he will come tomorrow).', [['te.quote', 'said / thought that (… ani)', ['ani']]]],
  ['te.rel', 'The one who …, the thing that …', 'referent', 'chesina (that did) · chese (that does) + noun', 'Telugu puts the description before the noun: nenu chusina movie (the movie I saw), Telugu maatlaade manishi (a person who speaks Telugu).',
    [['te.rel.past', 'that did (-ina)', ['chesina', 'vellina']], ['te.rel.nonpast', 'that does (-e)', ['chese', 'velle']]]],
  ['te.cond', 'If', 'discourse', 'verb + -the: vasthe, chesthe, velthe', 'Nuvvu vasthe, manamu veldhaam (if you come, let\'s go).', [['te.cond', 'if (-the)', ['vasthe', 'chesthe']]]],
  ['te.when', 'When (it happened)', 'discourse', 'verb + -inappudu: vacchinappudu', 'Nenu intiki vacchinappudu, amma vanta chesthondi (when I came home, mom was cooking).', [['te.when', 'when (-inappudu)', ['vacchinappudu']]]],
]

const formOf = (rom: string) => ({ rom: rom.charAt(0).toUpperCase() + rom.slice(1), te: lexicon.get(rom)?.te ?? '' })
function registerGrammar() {
  for (const [id, title, grid, rule, explanation, cells] of NEW_CONSTRUCTIONS) {
    for (const [cid, label, ex, polarity] of cells)
      CELLS[cid] = { id: cid, constructionId: id, label, polarity: polarity ?? 'pos', forms: ex.filter((r) => lexicon.has(r)).map((r) => ({ verb: '', ...formOf(r) })) }
    CONSTRUCTIONS[id] = { id, title, grid, rule, explanation, prerequisites: [], cellIds: cells.map((c) => c[0]), contrasts: [], validation: 'draft' }
  }
}

// ── Headwords and their cards ────────────────────────────────────────────────────────────
export const BASELINE_WORD_ITEMS: { item: ContentItem; annotation: ItemAnnotation }[] = []
/** The tutor's own items: a baseline word the tutor also gave keeps the tutor's card, not a draft one. */
const TUTOR_ITEMS = new Set(corpus.items.map((i) => i.id))
function headword(id: string, kind: 'lexeme' | 'chunk', rom: string, te: string, gloss: string, pos: string, topic: string, loanword = false, notes = '') {
  const itemId = itemIdFor('te', 'word', te, rom)
  const tutor = TUTOR_ITEMS.has(itemId)
  LEXEMES[id] = { id, kind, rom, te, gloss, pos, topic, countable: !loanword, ...(loanword && { loanword: true }), forms: [], itemIds: [itemId], validation: tutor ? 'tutor' : 'draft' }
  if (tutor) return
  BASELINE_WORD_ITEMS.push({
    item: { id: itemId, kind: 'word', lang: 'te', target: te, rom, en: gloss, pos, group: topic, notes, source: 'Baseline words (draft)', validation: 'draft' } as ContentItem,
    annotation: { itemId, lexemeIds: [id], cellIds: [], role: kind === 'chunk' ? 'chunk' : 'vocab' },
  })
}

const ROLE: Record<Frame, ExtRole> = {
  thing: 'thing', food: 'thing', drink: 'thing', place: 'place', person: 'person', body: 'thing', adjective: 'adjective', time: 'time',
  number: 'number', question: 'question', connector: 'connector', adverb: 'adverb', phrase: 'phrase', doverb: 'doverb',
}
const CELL_OF_FRAME: Partial<Record<Frame, string[]>> = { connector: ['te.join'], question: ['te.q.more'] }
const PRONOUN_OF_DATIVE = new Set(Object.keys(DATIVES))

function registerWord(v: VocabEntry) {
  spell([v.rom, v.te], v.id)
  for (const k of ['to', 'in', 'pred', 'oblique'] as const) if (v[k]) spell(v[k]!, `${v.id}.${k}`)
  const kind = v.id.startsWith('te.chunk.') ? 'chunk' : 'lexeme'
  headword(v.id, kind, v.rom, v.te, v.en, v.pos, v.topic, !!v.loanword, v.note ?? '')
  const toks = tokensOf(v.rom)
  const experiencer = toks.length > 1 && PRONOUN_OF_DATIVE.has(toks[0])
  for (const t of toks) ext(t, { role: experiencer ? 'experiencer' : ROLE[v.frame], lex: v.id, cells: CELL_OF_FRAME[v.frame] })
  for (const [k, cell, role] of [['to', 'te.case.destination', 'place-to'], ['in', 'te.case.in', 'place-in']] as const) {
    const p = v[k]
    if (!p) continue
    const pt = tokensOf(p[0])
    if (pt.length === 1) ext(pt[0], { role, lex: v.id, cells: [cell] })
  }
  if (v.pred) for (const t of tokensOf(v.pred[0])) ext(t, { role: v.frame === 'adjective' ? 'adjective' : 'thing', lex: v.id })
}

const PRINCIPAL = (v: VerbEntry) => {
  const f = verbForms(v)
  const pick = (kind: string, p: Person) => f.find((x) => x.kind === kind && x.persons.includes(p))?.rom
  return `${pick('past', '1sg')} (I ${v.en.past}) · ${pick('future', '1sg')} (I'll ${v.en.base}) · ${pick("won't", '1sg')} (I won't) · ${v.participle[0]} (having ${v.en.pp})`
}

function registerVerb(v: VerbEntry) {
  spell([v.rom, v.te], v.id)
  headword(v.id, 'lexeme', v.rom, v.te, `to ${v.en.base}`, 'verb', v.topic, false, PRINCIPAL(v))
  for (const f of verbForms(v)) {
    // A form that is already a Lesson 1–2 word (kaadhu = "no") stays that word.
    if (core(f.rom) && !FORMS.has(f.rom)) continue
    spell([f.rom, f.te], `${v.id} ${f.kind}`)
    if (f.tense && ['now', 'past', 'future', "won't", 'not now', "didn't"].includes(f.kind)) {
      if (FORMS.has(f.rom)) {
        problems.push(`${v.id}: form ${f.rom} already belongs to ${FORMS.get(f.rom)!.lexemeId}`)
        continue
      }
      FORMS.set(f.rom, { lexemeId: v.id, cellIds: f.cellIds, persons: f.persons, tense: f.tense, neg: f.neg, question: false })
      if (!f.neg && /[ui]$/.test(f.rom)) {
        const q = questionForm(f.rom)
        if (!FORMS.has(q)) FORMS.set(q, { lexemeId: v.id, cellIds: f.cellIds, persons: f.persons, tense: f.tense, neg: false, question: true })
      }
    } else ext(f.rom, { role: f.kind === 'wantTo' ? 'want-to' : 'verb-form', lex: v.id, cells: f.cellIds })
  }
  for (const [rom, te] of v.objects) spell([rom, te], `${v.id} object`)
}

const EXISTING_VERB: Record<string, string> = { go: 'te.lex.go', do: 'te.lex.do', watch: 'te.lex.watch', eat: 'te.lex.eat', be: 'te.lex.be' }
function registerExtraForms() {
  for (const [k, x] of Object.entries(EXTRA_FORMS))
    for (const f of extraForms(x)) {
      // Thinu waits for the tutor (see contentCheck): "eat!" is left out until then.
      if (f.rom === 'thinu') continue
      spell([f.rom, f.te], `${k} ${f.kind}`)
      ext(f.rom, { role: f.kind === 'wantTo' ? 'want-to' : 'verb-form', lex: EXISTING_VERB[k], cells: f.cellIds })
    }
  // Be: "will be / live" (untaanu …) and "there are (things)" (unnaayi).
  const BE_FUTURE: [string, string, Person][] = [['untaanu', 'ఉంటాను', '1sg'], ['untaamu', 'ఉంటాము', '1pl'], ['untaavu', 'ఉంటావు', '2sg'], ['untaaru', 'ఉంటారు', '2resp'], ['untaadu', 'ఉంటాడు', '3m'], ['untundi', 'ఉంటుంది', '3f']]
  for (const [rom, te, p] of BE_FUTURE) {
    spell([rom, te], 'be future')
    const persons: Person[] = p === '2resp' ? ['2resp', '3pl'] : [p]
    FORMS.set(rom, { lexemeId: 'te.lex.be', cellIds: persons.map((q) => `te.form.future.${q}`), persons, tense: 'future', neg: false, question: false })
  }
  spell(['untaayi', 'ఉంటాయి'], 'be: things will be')
  FORMS.set('untaayi', { lexemeId: 'te.lex.be', cellIds: ['te.form.future.3pl'], persons: ['3pl'], tense: 'future', neg: false, question: false })
  spell(['unnaayi', 'ఉన్నాయి'], 'be: things are')
  BE.unnaayi = { person: ['3pl'], neg: false }
  BE[questionForm('unnaayi')] = { person: ['3pl'], neg: false, question: true }
}

function registerGrammarWords() {
  for (const g of GRAMMAR_WORDS) {
    spell([g.rom, g.te], `grammar ${g.rom}`)
    if (g.role === 'postposition' || g.role === 'quote') {
      const id = g.id ?? `te.lex.${g.rom}`
      headword(id, 'lexeme', g.rom.charAt(0).toUpperCase() + g.rom.slice(1), g.te, g.en, g.role === 'quote' ? 'particle' : 'postposition', 'grammar')
      ext(g.rom, { role: g.role, lex: id, cells: g.role === 'quote' ? ['te.quote'] : [g.cell!] })
    } else if (g.role === 'object') ext(g.rom, { role: 'object', of: g.of, cells: ['te.case.object'] })
    else if (g.role === 'possessive') ext(g.rom, { role: 'possessive', of: g.of, cells: ['te.poss.other'] })
    else ext(g.rom, { role: 'case', cells: ['te.case.object'] })
  }
}

/** A few more names for practice sentences (loanwords: never counted as vocabulary). */
const MORE_NAMES: Pair[] = [['sita', 'సీత'], ['kiran', 'కిరణ్'], ['anil', 'అనిల్'], ['lakshmi', 'లక్ష్మి'], ['ramu', 'రాము']]
function registerNames() {
  for (const [rom, te] of MORE_NAMES) {
    spell([rom, te], 'name')
    const id = `te.loan.${rom}`
    NAMES[rom] = id
    LEXEMES[id] = { id, kind: 'lexeme', rom: rom.charAt(0).toUpperCase() + rom.slice(1), te, gloss: `${rom.charAt(0).toUpperCase() + rom.slice(1)} (a name)`, pos: 'name', topic: 'people', countable: false, loanword: true, forms: [], itemIds: [], validation: 'draft' }
  }
}

registerNames()
for (const g of GRAMMAR_WORDS) spell([g.rom, g.te], `grammar ${g.rom}`)
registerGrammarWords()
// Single words first, so a word inside a phrase (ooru in "Meedi e ooru?") keeps its own headword.
const multi = (v: VocabEntry) => v.frame === 'phrase' || v.frame === 'doverb'
for (const v of VOCAB.filter((x) => !multi(x))) registerWord(v)
for (const v of VERBS3) registerVerb(v)
for (const v of VOCAB.filter(multi)) registerWord(v)
registerExtraForms()
registerGrammar()
// The tutor's Lesson 3 words join their headwords (catalog.ts left them for now).
for (const w of CORPORA[2].set.items.filter((i) => i.kind === 'word')) {
  const id = lexemeOfWord(w.rom, w.group ?? '')
  if (!id) {
    problems.push(`Lesson 3 word "${w.rom}" has no headword`)
    continue
  }
  if (!LEXEMES[id].itemIds.includes(w.id)) LEXEMES[id].itemIds.push(w.id)
  if (!LEXEMES[id].forms.some((f) => f.itemId === w.id)) LEXEMES[id].forms.push({ rom: w.rom, te: w.target, itemId: w.id })
}
for (const [rom, f] of FORMS)
  if (!FORM_INDEX[rom]) FORM_INDEX[rom] = { lexemeId: f.lexemeId, cellIds: f.cellIds, ...(f.persons.length === 1 && { person: f.persons[0] }), tense: f.tense, neg: f.neg, question: f.question }
for (const [rom, b] of Object.entries(BE))
  if (!FORM_INDEX[rom]) FORM_INDEX[rom] = { lexemeId: 'te.lex.be', cellIds: [b.neg ? 'te.be.neg' : 'te.be.loc'], ...(b.person.length === 1 && { person: b.person[0] }), tense: 'progressive', neg: b.neg, question: !!b.question }
if (problems.length) throw new Error(`Baseline data:\n${problems.join('\n')}`)

export const VOCAB_BY_ID = new Map(VOCAB.map((v) => [v.id, v]))
export const VERB_BY_ID = new Map(VERBS3.map((v) => [v.id, v]))
export { EXTRA_FORMS, GRAMMAR_WORDS, VERBS3, VOCAB }
