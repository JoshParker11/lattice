// Contrasts for interleaved practice: sets of alternatives the learner must choose between to say
// or understand something (yesterday vs now, ledu vs kaadhu vs vaddhu…). Each member is defined by
// semantic features of a sentence, never by its spelling, and lists the targets it needs (all of
// them) before it can be mixed. The scheduler turns a contrast on once two of its members have
// been taught, whichever lesson taught them, so a new lesson only needs new entries here.

import type { ContrastSpec, ProbePracticeMeta, Probe } from '../../src/core/types'
import { analyze, type Analysis } from './lexicon'
import { norm } from './probes'

const QUESTION_WORDS: Record<string, string> = {
  'te.lex.ekkadiki': 'wh', 'te.lex.ekkada': 'wh', 'te.lex.eppudu': 'wh', 'te.lex.emi': 'wh', 'te.lex.ela': 'wh', 'te.lex.edi': 'wh',
}
const VERB: Record<string, string> = { 'te.lex.go': 'go', 'te.lex.do': 'do', 'te.lex.watch': 'watch', 'te.lex.eat': 'eat' }
const NEAR: Record<string, string> = { 'te.lex.ithanu': 'near', 'te.lex.eeme': 'near', 'te.lex.veellu': 'near', 'te.lex.athanu': 'far', 'te.lex.aame': 'far', 'te.lex.vaallu': 'far' }

/** Semantic features of one Telugu line, from its analysis. Absent when the line doesn't say. */
export function featuresOf(a: Analysis): Record<string, string> {
  const c = new Set(a.cellIds)
  const l = new Set(a.lexemeIds)
  const f: Record<string, string> = {}
  const verb = a.lexemeIds.map((x) => VERB[x]).find(Boolean)
  if (verb) f.verb = verb
  if (a.tense && verb) f.tense = a.tense
  if (a.person && (verb || l.has('te.lex.be'))) f.person = a.person
  const pred = c.has('te.like.pos') || c.has('te.like.neg') || c.has('te.like.q') ? 'like' : c.has('te.want.pos') || c.has('te.want.neg') ? 'want' : c.has('te.feel') ? 'feel' : c.has('te.be.loc') || c.has('te.be.neg') ? 'be' : ''
  if (pred) f.pred = pred
  const neg = !!a.neg || c.has('te.like.neg') || c.has('te.want.neg') || c.has('te.no.kaadhu') || c.has('te.be.neg')
  if (verb || pred || c.has('te.no.kaadhu')) f.polarity = neg ? 'neg' : 'pos'
  // Which "no": only when the line uses one kind (Kaadhu, … lenu uses two, so it's left out).
  const kinds = new Set([c.has('te.no.kaadhu') && 'kaadhu', c.has('te.want.neg') && 'vaddhu', (c.has('te.be.neg') || c.has('te.like.neg') || !!a.neg) && 'ledu'].filter(Boolean))
  if (neg && kinds.size === 1) f.negkind = [...kinds][0] as string
  f.qtype = c.has('te.q.tag') ? 'tag' : a.lexemeIds.some((x) => QUESTION_WORDS[x]) ? 'wh' : c.has('te.q.yesno') || c.has('te.like.q') ? 'yesno' : 'statement'
  if (a.person === '2sg' && l.has('te.lex.nuvvu')) f.register = 'informal'
  if (a.person === '2resp' && l.has('te.lex.meeru')) f.register = 'respectful'
  if (l.has('te.lex.manamu')) f.inclusion = 'inclusive'
  else if (l.has('te.lex.memu')) f.inclusion = 'exclusive'
  const near = a.lexemeIds.map((x) => NEAR[x]).find(Boolean)
  if (near) f.near = near
  if (c.has('te.case.in')) f.place = 'at'
  else if (c.has('te.case.destination')) f.place = 'to'
  if (c.has('te.case.recipient')) f.case = 'recipient'
  else if (c.has('te.case.destination')) f.case = 'destination'
  if (c.has('te.register.respect3')) f.ref3 = 'respect'
  else if (c.has('te.ref.thanu')) f.ref3 = 'thanu'
  else if ((a.person === '3m' || a.person === '3f') && verb) f.ref3 = 'plain'
  if (l.has('te.lex.idhi')) f.demo = 'this'
  else if (l.has('te.lex.adhi')) f.demo = 'that'
  else if (l.has('te.lex.edi')) f.demo = 'which'
  if (c.has('te.feel')) f.manner = 'feel'
  else if (c.has('te.adv.ga')) f.manner = 'how'
  if (c.has('te.be.neg')) f.absence = 'absent'
  else if (c.has('te.neg.past') && verb === 'go') f.absence = 'didnt'
  return f
}

const m = (id: string, label: string, when: Record<string, string>, requires: string[]) => ({ id, label, when, requires })

export const CONTRASTS: ContrastSpec[] = [
  {
    id: 'te.contrast.time', dimension: 'tense_aspect', label: 'yesterday, now or tomorrow', priority: 3, matchOn: ['verb', 'person'], validation: 'draft',
    explanation: 'Now: -unn- (velthunnaanu). Yesterday: the past stem (vellaanu, chesaanu). Tomorrow or habit: -th- (velthaanu).',
    members: [
      m('progressive', 'now', { tense: 'progressive', polarity: 'pos' }, ['te.form.progressive.1sg']),
      m('past', 'yesterday', { tense: 'past', polarity: 'pos' }, ['te.form.past.1sg']),
      m('future', 'tomorrow / habit', { tense: 'future', polarity: 'pos' }, ['te.form.future.1sg']),
    ],
  },
  {
    id: 'te.contrast.person', dimension: 'agreement', label: 'who is doing it', priority: 2, matchOn: ['tense', 'verb'], validation: 'draft',
    explanation: 'The ending says who: -aanu I, -aavu you, -aaru you (respectful) or they, -aadu he, -undi / -ondi she, -aamu we.',
    members: [
      m('1sg', 'I', { person: '1sg', polarity: 'pos' }, ['te.form.progressive.1sg']),
      m('2sg', 'you (informal)', { person: '2sg', polarity: 'pos' }, ['te.form.progressive.2sg']),
      m('2resp', 'you (respectful)', { person: '2resp', polarity: 'pos' }, ['te.form.progressive.2resp']),
      m('3m', 'he', { person: '3m', polarity: 'pos' }, ['te.form.progressive.3m']),
      m('3f', 'she', { person: '3f', polarity: 'pos' }, ['te.form.progressive.3f']),
      m('1pl', 'we', { person: '1pl', polarity: 'pos' }, ['te.form.progressive.1pl']),
      m('3pl', 'they', { person: '3pl', polarity: 'pos' }, ['te.form.progressive.3pl']),
    ],
  },
  {
    id: 'te.contrast.you.register', dimension: 'register', label: 'a friend or an elder', priority: 2, matchOn: ['tense', 'verb'], validation: 'draft',
    explanation: 'Nuvvu … -aavu for a friend; Meeru … -aaru for an elder or someone you respect.',
    members: [m('informal', 'friend: nuvvu', { register: 'informal' }, ['te.form.progressive.2sg']), m('respectful', 'elder: meeru', { register: 'respectful' }, ['te.form.progressive.2resp'])],
  },
  {
    id: 'te.contrast.question.intent', dimension: 'question', label: 'saying or asking', priority: 1, matchOn: ['tense', 'person', 'verb'], validation: 'draft',
    explanation: 'A yes/no question adds -aa to the verb (velthunnaavaa?); a statement doesn\'t.',
    members: [m('statement', 'telling', { qtype: 'statement' }, []), m('yesno', 'asking yes/no', { qtype: 'yesno' }, ['te.q.yesno'])],
  },
  {
    id: 'te.contrast.we.inclusion', dimension: 'reference', label: 'we with or without you', priority: 1, matchOn: ['tense', 'verb'], validation: 'draft',
    explanation: 'Manamu includes the listener; Memu doesn\'t. The verb ending is the same.',
    members: [m('inclusive', 'we, you and me', { inclusion: 'inclusive' }, ['te.pronoun.inclusive']), m('exclusive', 'we, not you', { inclusion: 'exclusive' }, ['te.form.progressive.1pl'])],
  },
  {
    id: 'te.contrast.progressive.polarity', dimension: 'polarity', label: 'doing it now or not', priority: 2, matchOn: ['verb'], validation: 'draft',
    explanation: 'Not now: -tledu for everyone (vellatledu), instead of the person ending.',
    members: [m('pos', 'is doing', { tense: 'progressive', polarity: 'pos' }, ['te.form.progressive.1sg']), m('neg', "isn't doing", { tense: 'progressive', polarity: 'neg' }, ['te.neg.progressive'])],
  },
  {
    id: 'te.contrast.past.polarity', dimension: 'polarity', label: 'did it or didn\'t', priority: 2, matchOn: ['verb'], validation: 'draft',
    explanation: "Didn't: -ledu for everyone (vellaledu), instead of the person ending.",
    members: [m('pos', 'did', { tense: 'past', polarity: 'pos' }, ['te.form.past.1sg']), m('neg', "didn't", { tense: 'past', polarity: 'neg' }, ['te.neg.past'])],
  },
  {
    id: 'te.contrast.future.polarity', dimension: 'polarity', label: 'will or won\'t', priority: 2, matchOn: ['verb', 'person'], validation: 'draft',
    explanation: "Won't keeps the person ending on a short stem: vellanu (I won't go) vs velthaanu (I will go).",
    members: [m('pos', 'will', { tense: 'future', polarity: 'pos' }, ['te.form.future.1sg']), m('neg', "won't", { tense: 'future', polarity: 'neg' }, ['te.neg.future.1sg'])],
  },
  {
    id: 'te.contrast.recipient.destination', dimension: 'case', label: 'to a place or to a person', priority: 1, matchOn: ['tense'], validation: 'draft',
    explanation: '-ki after a place is where you go (office ki); -ku / -ki on a person is who it\'s for (naaku, athaniki).',
    members: [m('destination', 'to a place', { case: 'destination' }, ['te.case.destination']), m('recipient', 'for a person', { case: 'recipient' }, ['te.case.recipient'])],
  },
  {
    id: 'te.contrast.proximal', dimension: 'reference', label: 'this person or that person', priority: 1, matchOn: ['tense', 'verb'], validation: 'draft',
    explanation: 'i- is near (ithanu, eeme, veellu); a- is over there (athanu, aame, vaallu).',
    members: [m('near', 'this one', { near: 'near' }, ['te.ref.proximal']), m('far', 'that one', { near: 'far' }, ['te.form.progressive.3m'])],
  },
  {
    id: 'te.contrast.preference.desire', dimension: 'predicate', label: 'like or want', priority: 2, matchOn: [], validation: 'draft',
    explanation: 'Ishtam is like, kaavaali is want. Not liking adds ledu (ishtam ledu); not wanting is its own word, vaddhu.',
    members: [
      m('like', 'like', { pred: 'like', polarity: 'pos' }, ['te.like.pos']),
      m('dislike', "don't like", { pred: 'like', polarity: 'neg' }, ['te.like.neg']),
      m('want', 'want', { pred: 'want', polarity: 'pos' }, ['te.want.pos']),
      m('notwant', "don't want", { pred: 'want', polarity: 'neg' }, ['te.want.neg']),
    ],
  },
  {
    id: 'te.contrast.place.direction', dimension: 'case', label: 'at a place or going to it', priority: 2, matchOn: [], validation: 'draft',
    explanation: '-lo is in or at (office lo unnaanu); -ki is to (office ki velthunnaanu).',
    members: [m('at', 'at', { place: 'at' }, ['te.case.in']), m('to', 'going to', { place: 'to' }, ['te.case.destination'])],
  },
  {
    id: 'te.contrast.absence.event', dimension: 'polarity', label: "isn't there or didn't go", priority: 2, matchOn: [], validation: 'draft',
    explanation: "Lenu / ledu with -lo: isn't there (Delhi lo lenu). Vellaledu with -ki: didn't go (Delhi ki vellaledu).",
    members: [m('absent', "isn't there", { absence: 'absent' }, ['te.be.neg']), m('didnt', "didn't go", { absence: 'didnt' }, ['te.neg.past'])],
  },
  {
    id: 'te.contrast.negation.choice', dimension: 'polarity', label: 'which no', priority: 2, matchOn: [], validation: 'draft',
    explanation: "Ledu: isn't there, doesn't happen. Kaadhu: that's not so. Vaddhu: don't want.",
    members: [m('ledu', 'ledu', { negkind: 'ledu' }, ['te.be.neg']), m('kaadhu', 'kaadhu', { negkind: 'kaadhu' }, ['te.no.kaadhu']), m('vaddhu', 'vaddhu', { negkind: 'vaddhu' }, ['te.want.neg'])],
  },
  {
    id: 'te.contrast.lexical.verb', dimension: 'lexical', label: 'which verb', priority: 1, matchOn: ['tense', 'person'], validation: 'draft',
    explanation: 'Same endings, different verbs: vell- (go), ches- (do), chus- (watch), thin- (eat).',
    members: [
      m('go', 'go', { verb: 'go' }, ['te.lex.go']), m('do', 'do', { verb: 'do' }, ['te.lex.do']),
      m('watch', 'watch', { verb: 'watch' }, ['te.verb.watch']), m('eat', 'eat', { verb: 'eat' }, ['te.verb.eat']),
    ],
  },
  {
    id: 'te.contrast.respect.third', dimension: 'register', label: 'he or she, plain or respectful', priority: 1, matchOn: ['tense', 'verb'], validation: 'draft',
    explanation: 'Thanu takes the he- or she-ending; for a respected he or she, use -aaru (Aame velthaaru).',
    members: [m('plain', 'plain', { ref3: 'plain' }, ['te.form.progressive.3m']), m('thanu', 'thanu', { ref3: 'thanu' }, ['te.ref.thanu']), m('respect', 'respectful', { ref3: 'respect' }, ['te.register.respect3'])],
  },
  {
    id: 'te.contrast.question.wh', dimension: 'question', label: 'which kind of question', priority: 2, matchOn: [], validation: 'draft',
    explanation: 'Yes/no adds -aa; with a question word (ela, eppudu, ekkadiki) the verb keeps its ending; …kadha? checks a fact.',
    members: [m('yesno', 'yes/no', { qtype: 'yesno' }, ['te.q.yesno']), m('wh', 'question word', { qtype: 'wh' }, ['te.q.wh']), m('tag', 'kadha?', { qtype: 'tag' }, ['te.q.tag'])],
  },
  {
    id: 'te.contrast.demonstratives', dimension: 'reference', label: 'this, that or which', priority: 1, matchOn: [], validation: 'draft',
    explanation: 'Idhi is this, adhi is that, edi is which.',
    members: [m('this', 'this', { demo: 'this' }, ['te.demo.thing']), m('that', 'that', { demo: 'that' }, ['te.demo.thing']), m('which', 'which', { demo: 'which' }, ['te.demo.thing'])],
  },
  {
    id: 'te.contrast.feeling.action', dimension: 'predicate', label: 'how you feel or how it\'s done', priority: 1, matchOn: [], validation: 'draft',
    explanation: 'Naaku aakali ga undhi: how you feel (the "to me" shape). Fast ga velthunnaadu: how it\'s done.',
    members: [m('feel', 'feeling', { manner: 'feel' }, ['te.feel']), m('how', 'how', { manner: 'how' }, ['te.adv.ga'])],
  },
]

/** Members a line realizes, one per contrast it falls under. */
export function membersOf(f: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const c of CONTRASTS) {
    const hit = c.members.find((x) => Object.entries(x.when).every(([k, v]) => f[k] === v))
    if (hit) out[c.id] = hit.id
  }
  return out
}

const tryAnalyze = (rom: string): Analysis | null => {
  try {
    return analyze(rom)
  } catch {
    return null
  }
}

/**
 * Practice metadata for one probe: everything the prompt, given line and Telugu options use (all of
 * it must be taught before it is shown in mixed practice), the meaning it asks for, and whether
 * the prompt names the answer's category (cued) or leaves the choice to the learner.
 */
export function practiceMetaFor(p: Probe, optionRoms: string[] | undefined, ignorable: (id: string) => boolean, supported: (id: string) => boolean): ProbePracticeMeta {
  const teluguOptions = p.options?.map(tryAnalyze)
  const optionsAreTelugu = !!teluguOptions?.length && teluguOptions.every(Boolean)
  const main = p.options ? (optionsAreTelugu ? p.options[p.answer ?? 0] : p.givenRom) : p.expected[0]
  const lines = [p.givenRom, ...(p.options ? (optionsAreTelugu ? p.options : []) : [p.expected[0]])].filter((x): x is string => !!x)
  const deps = new Set<string>()
  for (const l of lines) {
    // A bare headword (Vellatam) isn't a sentence: its target id below covers it.
    const a = tryAnalyze(l)
    if (!a) continue
    for (const t of [...a.lexemeIds, ...a.cellIds]) if (!ignorable(t)) deps.add(t)
  }
  // The prompt's own targets are part of what it needs.
  for (const t of p.targetIds) if (!ignorable(t)) deps.add(t)
  const mainA = main ? tryAnalyze(main) : null
  const features = mainA ? featuresOf(mainA) : {}
  const members = mainA ? membersOf(features) : {}
  const roms = optionsAreTelugu ? p.options! : optionRoms
  const optionMembers = p.options && roms && roms.length === p.options.length ? roms.map((r) => {
    const a = tryAnalyze(r)
    return a ? membersOf(featuresOf(a)) : {}
  }) : undefined
  const selection: ProbePracticeMeta['selection'] =
    p.shape === 'transform' ? 'cued' : p.shape === 'answer' || p.shape === 'ask' || (p.options && optionsAreTelugu && !p.givenRom) ? 'contextual' : 'uncued'
  const requires = [...deps].filter((t) => !supported(t)).sort()
  const supportedLexemes = [...deps].filter(supported).sort()
  return {
    requires, ...(supportedLexemes.length && { supportedLexemes }), features, members, ...(optionMembers && { optionMembers }), selection,
    signature: norm(main ?? p.prompt),
  }
}
