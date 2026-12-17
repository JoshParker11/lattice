// Lesson 1 as an adaptive sequence: units 0–14, with 11, 12 and 13 split. A unit is a
// small step of new language, not a calendar day. Prerequisites are derived from what each unit's
// content actually uses (build-content.ts), so a later unit can never leak into an earlier one.

import type { Skill } from '../../src/core/types'
import type { Frame } from './frames'

export interface ExtraProbe {
  kind: 'choice' | 'produce' | 'answer' | 'transform'
  targets: string[]
  skill: Skill
  prompt: string
  /** choice: Telugu or English options (first is correct; shuffled at build). produce/answer: the expected Telugu. */
  options?: string[]
  /** A frame, or a written-out romanized line (Lesson 2). */
  expected?: Frame | string
  /** English meaning of a written-out expected line. */
  en?: string
  givenRom?: string
  /** choice with givenRom: what the Telugu line means, read or heard. */
  shape?: 'meaning' | 'listen'
  tier: 'practice' | 'holdout'
}

/** A model sentence written out (Lesson 2), instead of a frame. */
export interface Line {
  rom: string
  en: string
}

export interface UnitDef {
  code: string
  title: string
  mission: string
  goal: string
  scenario: string
  lex: string[]
  supported: string[]
  targets: string[]
  gate: string[] | null
  rule: string
  points: string[]
  contrast?: string
  models: (Frame | Line)[]
  /** Flashcards to start: corpus word romanizations, or sentence romanizations (corpus or model). */
  cards: string[]
  probeCells: string[]
  extras: ExtraProbe[]
  capabilities: { id: string; text: string; requires: string[]; skill: Skill }[]
  optional?: boolean
  /** Smaller check windows (word units): what the gate needs beyond one success per target. */
  gateWindows?: { recognition?: { window: number; correct: number }; production?: { window: number; correct: number; shapes: number }; transfer?: { window: number; correct: number } }
}

const F = (s: string, v: 'go' | 'do', tense: Frame['tense'], rest: Partial<Frame> = {}): Frame => ({ s, v, tense, ...rest })

export const UNITS: UnitDef[] = [
  {
    code: 'u00', title: 'Orientation', mission: 'Get set up: how Telugu verbs work, and the phrases that keep a conversation going',
    goal: 'Know the notation, the two-way cards, and four survival phrases', scenario: 'Getting started: a friendly hello, how sessions work, and practising the survival phrases.',
    lex: [], supported: ['te.chunk.malli_cheppandi', 'te.chunk.nemmadiga', 'te.chunk.ardham_kaaledu', 'te.chunk.ante_enti'], targets: [], gate: null,
    rule: 'The verb ending tells you who. Long vowels are written double, and length changes meaning.',
    points: [
      'Telugu verbs carry the person: the ending says who is doing it, so the subject is often dropped. While learning, we keep it in.',
      'Long vowels are written double: aa, ee, oo. Vellaanu (I went) and Vellanu (I won\'t go) differ only in vowel length.',
      'th and dh are soft sounds made with the tongue on the teeth, not the English "th" in "think". Trust the audio and your tutor over the spelling.',
      'Every card goes both ways: Telugu → English (recognize) and English → Telugu (say it out loud).',
      'English is always allowed when you are stuck. These four phrases keep a Telugu conversation going.',
    ],
    models: [], cards: [], probeCells: [], extras: [], capabilities: [],
  },
  {
    code: 'u01', title: 'I am going, I am doing', mission: 'Say where you are going and what you are doing, and ask back',
    goal: 'Hear and use -naanu (I) and -naaru (you, respectful) with go and do',
    scenario: 'Two people are leaving work and asking where each other is going and what they are doing.',
    lex: ['te.lex.nenu', 'te.lex.meeru', 'te.lex.go', 'te.lex.do', 'te.lex.intiki', 'te.lex.ekkadiki'],
    supported: ['te.lex.ippudu', 'te.lex.emi', 'te.chunk.vanta'],
    targets: ['te.form.progressive.1sg', 'te.form.progressive.2resp', 'te.case.destination', 'te.discourse.qa_shift'],
    gate: ['te.form.progressive.1sg', 'te.form.progressive.2resp'],
    rule: '-naanu means I, -naaru means you (respectful). velthunna- is going, chesthunna- is doing.',
    points: [
      'Nenu intiki velthunnaanu: I am going home.',
      'Meeru ekkadiki velthunnaaru? Where are you going? Meeru is respectful (and also "you all").',
      'The question word sits just before the verb: Meeru ekkadiki velthunnaaru?',
      'When someone asks you with Meeru, answer with Nenu, and the ending changes too: -naaru → -naanu.',
    ],
    contrast: '-naanu (I) vs -naaru (you)',
    models: [F('nenu', 'go', 'progressive', { p: 'intiki' }), F('meeru', 'go', 'progressive', { p: 'ekkadiki' }), F('nenu', 'do', 'progressive', { o: 'vanta' })],
    cards: ['Nenu', 'Meeru', 'Vellatam', 'Cheyatam', 'Intiki', 'Ekkadiki', 'Nenu intiki velthunnaanu.', 'Meeru ekkadiki velthunnaaru?', 'Meeru ippudu emi chesthunnaaru?'],
    probeCells: ['te.form.progressive.1sg', 'te.form.progressive.2resp'],
    extras: [
      { kind: 'answer', targets: ['te.discourse.qa_shift', 'te.form.progressive.1sg'], skill: 'interaction', prompt: 'Answer the question: you are going to the office.', givenRom: 'Meeru ekkadiki velthunnaaru?', expected: F('nenu', 'go', 'progressive', { p: 'office' }), tier: 'practice' },
      { kind: 'answer', targets: ['te.discourse.qa_shift', 'te.form.progressive.1sg'], skill: 'interaction', prompt: 'Answer the question: you are cooking.', givenRom: 'Meeru emi chesthunnaaru?', expected: F('nenu', 'do', 'progressive', { o: 'vanta' }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.form.progressive.2resp', 'te.lex.ekkadiki'], skill: 'interaction', prompt: 'Ask me (respectfully) where I am going.', expected: F('meeru', 'go', 'progressive', { p: 'ekkadiki' }), tier: 'holdout' },
    ],
    capabilities: [
      { id: 'cap.say-going', text: 'I can say where I am going', requires: ['te.form.progressive.1sg'], skill: 'production' },
      { id: 'cap.ask-where', text: 'I can ask where someone is going', requires: ['te.form.progressive.2resp', 'te.lex.ekkadiki'], skill: 'production' },
    ],
  },
  {
    code: 'u02', title: 'Informal you, and yes/no', mission: 'Talk to a friend and an elder, and ask yes/no questions',
    goal: 'Use Nuvvu with -naavu, add -aa for yes/no, and choose informal or respectful you',
    scenario: 'Two parallel conversations: a friend (informal Nuvvu) and an elder neighbour (respectful Meeru).',
    lex: ['te.lex.nuvvu', 'te.lex.avunu', 'te.lex.ippudu', 'te.lex.emi'], supported: [],
    targets: ['te.form.progressive.2sg', 'te.q.yesno', 'te.register.you'],
    gate: ['te.form.progressive.2sg', 'te.q.yesno'],
    rule: 'Nuvvu (informal you) takes -naavu. Add -aa to the verb to make a yes/no question.',
    points: [
      'Use Nuvvu with friends and younger people; Meeru with elders and anyone you address politely.',
      'Velthunnaavu → Velthunnaavaa? (Are you going?) The last vowel becomes -aa.',
      'Answer Avunu (yes) and repeat the verb with your own ending: Avunu, nenu velthunnaanu.',
    ],
    contrast: 'Nuvvu -naavu vs Meeru -naaru',
    models: [F('nuvvu', 'go', 'progressive', { t: 'ippudu', p: 'intiki', q: true }), F('nuvvu', 'do', 'progressive', { o: 'emi' })],
    cards: ['Nuvvu', 'Avunu', 'Ippudu', 'Emi', 'Nuvvu ippudu intiki velthunnaavaa?', 'Nuvvu ippudu ekkadiki velthunnaavu?', 'Nuvvu emi chesthunnaavu?'],
    probeCells: ['te.form.progressive.2sg'],
    extras: [
      { kind: 'produce', targets: ['te.q.yesno', 'te.form.progressive.2sg'], skill: 'production', prompt: 'Ask a friend if they are going home now.', expected: F('nuvvu', 'go', 'progressive', { t: 'ippudu', p: 'intiki', q: true }), tier: 'practice' },
      { kind: 'produce', targets: ['te.q.yesno', 'te.form.progressive.2resp'], skill: 'transfer', prompt: 'Ask your elder neighbour if they are going to the park.', expected: F('meeru', 'go', 'progressive', { p: 'park', q: true }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.q.yesno', 'te.form.progressive.2sg'], skill: 'transfer', prompt: 'Ask a friend if they are cooking.', expected: F('nuvvu', 'do', 'progressive', { o: 'vanta', q: true }), tier: 'holdout' },
      { kind: 'choice', targets: ['te.register.you'], skill: 'recognition', prompt: 'You are asking your grandmother where she is going. Which fits?', options: ['Meeru ekkadiki velthunnaaru?', 'Nuvvu ekkadiki velthunnaavu?'], tier: 'practice' },
      { kind: 'choice', targets: ['te.register.you'], skill: 'recognition', prompt: 'You are asking your little cousin what he is doing. Which fits?', options: ['Nuvvu emi chesthunnaavu?', 'Meeru emi chesthunnaaru?'], tier: 'holdout' },
      { kind: 'choice', targets: ['te.q.yesno'], skill: 'recognition', prompt: 'Which one is a yes/no question?', options: ['Nuvvu intiki velthunnaavaa?', 'Nuvvu intiki velthunnaavu.', 'Nuvvu ekkadiki velthunnaavu?'], tier: 'practice' },
    ],
    capabilities: [
      { id: 'cap.register', text: 'I can choose informal or respectful "you"', requires: ['te.register.you'], skill: 'recognition' },
      { id: 'cap.yesno', text: 'I can ask a yes/no question', requires: ['te.q.yesno'], skill: 'production' },
    ],
  },
  {
    code: 'u03', title: 'He and she', mission: 'Say what he and she are doing right now',
    goal: 'Distinguish -naadu (he) and -ondi (she) with go and do',
    scenario: 'At a family gathering, describing what two relatives are doing right now.',
    lex: ['te.lex.athanu', 'te.lex.aame', 'te.chunk.vanta', 'te.chunk.phone'], supported: [],
    targets: ['te.form.progressive.3m', 'te.form.progressive.3f'],
    gate: ['te.form.progressive.3m', 'te.form.progressive.3f'],
    rule: 'He: -naadu (velthunnaadu). She: -ondi (velthondi, chesthondi).',
    points: [
      'Athanu velthunnaadu: he is going. Aame velthondi: she is going.',
      'The she-form is shorter: velth-ondi, chesth-ondi.',
      'Vanta cheyatam = to cook; phone cheyatam = to make a call. The do-verb carries the person.',
    ],
    contrast: '-naadu (he) vs -ondi (she)',
    models: [F('athanu', 'go', 'progressive', { t: 'ippudu', p: 'office' }), F('aame', 'do', 'progressive', { o: 'vanta' })],
    cards: ['Athanu', 'Aame', 'Vanta cheyatam', 'Phone cheyatam', 'Aame ippudu park ki velthondi.', 'Aame ippudu ekkadiki velthondi?', 'Athanu ippudu office ki velthunnaadu.'],
    probeCells: ['te.form.progressive.3m', 'te.form.progressive.3f'],
    extras: [],
    capabilities: [{ id: 'cap.describe-others', text: 'I can say what he or she is doing', requires: ['te.form.progressive.3m', 'te.form.progressive.3f'], skill: 'production' }],
  },
  {
    code: 'u04', title: 'We and they', mission: 'Talk about what we and they are doing, with or without the listener',
    goal: 'Use -naamu (we) and -naaru (they); choose Memu or Manamu',
    scenario: 'Family plans happening right now: who is going where, together or not.',
    lex: ['te.lex.memu', 'te.lex.manamu', 'te.lex.vaallu'], supported: [],
    targets: ['te.form.progressive.1pl', 'te.form.progressive.3pl', 'te.pronoun.inclusive'],
    gate: ['te.form.progressive.1pl', 'te.form.progressive.3pl'],
    rule: 'We: -naamu (for Memu and Manamu). They: -naaru, the same ending as respectful you.',
    points: [
      'Memu = we, not including you. Manamu = we, you and me.',
      'Vaallu velthunnaaru = they are going. Same ending as Meeru; the pronoun or the situation tells you which.',
    ],
    contrast: 'Memu (not you) vs Manamu (you and me)',
    models: [F('memu', 'go', 'progressive', { p: 'intiki' }), F('vaallu', 'go', 'progressive', { t: 'ippudu', p: 'park' })],
    cards: ['Memu', 'Manamu', 'Vaallu', 'Manamu ippudu emi chesthunnaamu?', 'Memu intiki velthunnaamu.', 'Vaallu ippudu park ki velthunnaaru.'],
    probeCells: ['te.form.progressive.1pl', 'te.form.progressive.3pl'],
    extras: [
      { kind: 'choice', targets: ['te.pronoun.inclusive'], skill: 'recognition', prompt: 'You and the person you are talking to are going to the park together. "We are going to the park" =', options: ['Manamu park ki velthunnaamu.', 'Memu park ki velthunnaamu.'], tier: 'practice' },
      { kind: 'choice', targets: ['te.pronoun.inclusive'], skill: 'recognition', prompt: 'You tell a colleague your family is going home (the colleague is not coming). "We are going home" =', options: ['Memu intiki velthunnaamu.', 'Manamu intiki velthunnaamu.'], tier: 'holdout' },
    ],
    capabilities: [{ id: 'cap.we-they', text: 'I can say what we and they are doing', requires: ['te.form.progressive.1pl', 'te.form.progressive.3pl'], skill: 'production' }],
  },
  {
    code: 'u05', title: 'Not happening', mission: 'Say what isn\'t happening, and correct a wrong guess',
    goal: 'Use vellatledu / cheyatledu for every person; contrast yes and no answers',
    scenario: 'Correcting someone\'s wrong guesses about who is doing what right now.',
    lex: ['te.lex.ledu'], supported: [], targets: ['te.neg.progressive'], gate: ['te.neg.progressive'],
    rule: 'Not happening now: vellatledu / cheyatledu, one form for every person.',
    points: [
      'Ledu = no, or isn\'t.',
      'Nenu vellatledu, Aame vellatledu, Vaallu vellatledu: the person is only in the pronoun.',
      'Correct a wrong guess: Ledu, … + the right statement.',
    ],
    contrast: 'velthunnaanu (am going) vs vellatledu (not going)',
    models: [F('nenu', 'go', 'progressive', { p: 'office', neg: true })],
    cards: ['Ledu', 'Nuvvu ippudu intiki vellatledu.', 'Aame ippudu park ki vellatledu.', 'Nenu office ki vellatledu.'],
    probeCells: ['te.neg.progressive'], extras: [],
    capabilities: [{ id: 'cap.not-now', text: 'I can say something isn\'t happening', requires: ['te.neg.progressive'], skill: 'production' }],
  },
  {
    code: 'u06', title: 'Yesterday: I and you', mission: 'Say where you went and what you did yesterday, and ask back',
    goal: 'Use the past stems vell- and ches- with I and you; contrast now and yesterday',
    scenario: 'A harbour log for yesterday: where you went and what you did, compared with now.',
    lex: ['te.lex.ninna'], supported: ['te.lex.eppudu'],
    targets: ['te.form.past.1sg', 'te.form.past.2resp', 'te.form.past.2sg'],
    gate: ['te.form.past.1sg', 'te.form.past.2resp', 'te.form.past.2sg'],
    rule: 'Past: vell- and ches- + the endings you know: -aanu, -aaru, -aavu.',
    points: [
      'The past has its own stem: vell- (went) vs velth- (going); ches- (did) vs chesth- (doing).',
      'Ninna = yesterday.',
      'The person endings are the ones you know, without -unn-: vellaanu, vellaaru, vellaavu.',
    ],
    contrast: 'velthunnaanu (am going) vs vellaanu (went)',
    models: [F('nenu', 'go', 'past', { t: 'ninna', p: 'office' })],
    cards: ['Ninna', 'Nenu ninna gym ki vellaanu.', 'Nuvvu ninna ekkadiki vellaavu?', 'Nuvvu ninna emi chesaavu?', 'Meeru ninna ekkadiki vellaaru?'],
    probeCells: ['te.form.past.1sg', 'te.form.past.2resp', 'te.form.past.2sg'], extras: [],
    capabilities: [{ id: 'cap.yesterday-me', text: 'I can say what I did yesterday', requires: ['te.form.past.1sg'], skill: 'production' }],
  },
  {
    code: 'u07', title: 'Yesterday: everyone else', mission: 'Report who went where and who did what yesterday',
    goal: 'Past he (-aadu), she (-indi), we (-aamu), they (-aaru)',
    scenario: 'A family activity report: who went where and who did what yesterday.',
    lex: [], supported: [],
    targets: ['te.form.past.3m', 'te.form.past.3f', 'te.form.past.1pl', 'te.form.past.3pl'],
    gate: ['te.form.past.3m', 'te.form.past.3f', 'te.form.past.1pl', 'te.form.past.3pl'],
    rule: 'Past he: -aadu. She: -indi. We: -aamu. They: -aaru.',
    points: ['Vellaadu (he went) vs Vellindi (she went).', 'Chesaadu (he did) vs Chesindi (she did).', 'Vellaamu = we went; Vellaaru = they went (and you went, respectful).'],
    contrast: 'vellaadu (he went) vs vellindi (she went)',
    models: [F('aame', 'do', 'past', { t: 'ninna', o: 'vanta' })],
    cards: ['Athanu ninna office ki vellaadu.', 'Memu ninna park ki vellaamu.', 'Vaallu ninna intiki vellaaru.', 'Aame ninna vanta chesindi.'],
    probeCells: ['te.form.past.3m', 'te.form.past.3f', 'te.form.past.1pl', 'te.form.past.3pl'], extras: [],
    capabilities: [{ id: 'cap.yesterday-others', text: 'I can tell what others did yesterday', requires: ['te.form.past.3m', 'te.form.past.3f'], skill: 'production' }],
  },
  {
    code: 'u08', title: 'Didn\'t happen', mission: 'Fix a mistaken story about yesterday',
    goal: 'Use vellaledu / cheyaledu; tell them apart from vellatledu / cheyatledu',
    scenario: 'Fixing a mistaken log of yesterday: what did and didn\'t happen.',
    lex: [], supported: [], targets: ['te.neg.past'], gate: ['te.neg.past'],
    rule: 'Didn\'t: vellaledu / cheyaledu, one form for everyone.',
    points: ['Compare: vellatledu (isn\'t going, now) vs vellaledu (didn\'t go, yesterday).', 'Answer a wrong guess: Ledu, … vellaledu.'],
    contrast: 'vellatledu (not now) vs vellaledu (didn\'t)',
    models: [F('aame', 'do', 'past', { t: 'ninna', o: 'vanta', neg: true })],
    cards: ['Nenu ninna gym ki vellaledu.', 'Athanu ninna office ki vellaledu.', 'Aame ninna vanta cheyaledu.'],
    probeCells: ['te.neg.past'], extras: [],
    capabilities: [{ id: 'cap.didnt', text: 'I can say what didn\'t happen', requires: ['te.neg.past'], skill: 'production' }],
  },
  {
    code: 'u09', title: 'Tomorrow and habits: I and you', mission: 'Ask and answer plans for tomorrow',
    goal: 'Future/habitual velth-aanu, chesth-aanu with I and you; contrast past, now and future',
    scenario: 'Planning tomorrow: your plans and theirs, and what you usually do.',
    lex: ['te.lex.repu', 'te.lex.eppudu'], supported: [],
    targets: ['te.form.future.1sg', 'te.form.future.2sg', 'te.form.future.2resp'],
    gate: ['te.form.future.1sg', 'te.form.future.2sg', 'te.form.future.2resp'],
    rule: 'Future or habit: velth- / chesth- + -aanu, -aavu, -aaru (no -unn-).',
    points: ['Velthaanu = I\'ll go, or I go (as a habit); context decides.', 'Repu = tomorrow; Eppudu = when?', 'Compare: velthunnaanu (am going) / vellaanu (went) / velthaanu (will go).'],
    contrast: 'velthunnaanu / vellaanu / velthaanu',
    models: [F('nenu', 'go', 'future', { t: 'repu', p: 'park' })],
    cards: ['Repu', 'Eppudu', 'Meeru repu ekkadiki velthaaru?', 'Meeru repu emi chesthaaru?', 'Nenu repu park ki velthaanu.'],
    probeCells: ['te.form.future.1sg', 'te.form.future.2sg', 'te.form.future.2resp'], extras: [],
    capabilities: [{ id: 'cap.plans', text: 'I can talk about my plans for tomorrow', requires: ['te.form.future.1sg'], skill: 'production' }],
  },
  {
    code: 'u10', title: 'Others\' plans', mission: 'Organize tomorrow\'s family outing',
    goal: 'Future he (-aadu), she (-undi), we (-aamu), they (-aaru)',
    scenario: 'Organizing tomorrow\'s family outing: who will go where and do what.',
    lex: [], supported: [],
    targets: ['te.form.future.3m', 'te.form.future.3f', 'te.form.future.1pl', 'te.form.future.3pl'],
    gate: ['te.form.future.3m', 'te.form.future.3f', 'te.form.future.1pl', 'te.form.future.3pl'],
    rule: 'Future he: -aadu. She: -undi. We: -aamu. They: -aaru.',
    points: ['Velthaadu (he\'ll go) vs Velthundi (she\'ll go).', 'Chesthaadu vs Chesthundi.'],
    contrast: 'velthaadu (he will) vs velthundi (she will)',
    models: [F('vaallu', 'go', 'future', { t: 'repu', p: 'intiki' })],
    cards: ['Manamu repu park ki velthaamu.', 'Athanu repu emi chesthaadu?', 'Aame repu emi chesthundi?', 'Vaallu repu intiki velthaaru.'],
    probeCells: ['te.form.future.3m', 'te.form.future.3f', 'te.form.future.1pl', 'te.form.future.3pl'], extras: [],
    capabilities: [{ id: 'cap.others-plans', text: 'I can say what others will do tomorrow', requires: ['te.form.future.3m', 'te.form.future.3f'], skill: 'production' }],
  },
  {
    code: 'u11a', title: 'Won\'t: I and you', mission: 'Turn down a plan',
    goal: 'vellanu / cheyanu (I won\'t), vellavu, vellaru; hear the short vowel',
    scenario: 'Declining invitations politely.',
    lex: [], supported: [],
    targets: ['te.neg.future.1sg', 'te.neg.future.2sg', 'te.neg.future.2resp'],
    gate: ['te.neg.future.1sg', 'te.neg.future.2resp'],
    rule: 'Won\'t: vell-anu (I), vell-avu (you, informal), vell-aru (you, respectful): short vowels.',
    points: ['Vellaanu (long aa) = I went. Vellanu (short a) = I won\'t go.', 'Cheyanu = I won\'t do; cheyaru = you won\'t do (respectful).'],
    contrast: 'vellaanu (went) vs vellanu (won\'t go)',
    models: [F('nenu', 'go', 'future', { t: 'repu', p: 'gym', neg: true })],
    cards: ['Meeru repu office ki vellaru.', 'Nenu repu gym ki vellanu.'],
    probeCells: ['te.neg.future.1sg', 'te.neg.future.2sg', 'te.neg.future.2resp'], extras: [],
    capabilities: [{ id: 'cap.decline', text: 'I can turn down a plan', requires: ['te.neg.future.1sg'], skill: 'production' }],
  },
  {
    code: 'u11b', title: 'Won\'t: everyone else', mission: 'Say who won\'t go or do what when plans change',
    goal: 'velladu (he), velladhu (she), vellamu (we), vellaru (they)',
    scenario: 'Plans changing: who won\'t go or do what tomorrow.',
    lex: [], supported: [],
    targets: ['te.neg.future.3m', 'te.neg.future.3f', 'te.neg.future.1pl', 'te.neg.future.3pl'],
    gate: ['te.neg.future.3m', 'te.neg.future.3f', 'te.neg.future.1pl'],
    rule: 'Won\'t for others: velladu (he), velladhu (she), vellamu (we), vellaru (they).',
    points: ['Velladu (he won\'t go) vs Velladhu (she won\'t go): listen for the d / dh.', 'Cheyadu / Cheyadhu, Cheyamu, Cheyaru.'],
    contrast: 'velladu (he) vs velladhu (she)',
    models: [F('athanu', 'go', 'future', { t: 'repu', p: 'office', neg: true }), F('aame', 'do', 'future', { t: 'repu', o: 'vanta', neg: true })],
    cards: ['Manamu repu park ki vellamu.', 'Athanu repu office ki velladu.', 'Aame repu vanta cheyadhu.'],
    probeCells: ['te.neg.future.3m', 'te.neg.future.3f', 'te.neg.future.1pl', 'te.neg.future.3pl'], extras: [],
    capabilities: [],
  },
  {
    code: 'u12a', title: 'To me, to you', mission: 'Say who you are calling, helping or messaging',
    goal: 'Naaku, Neeku, Meeku with help, phone and message; recipient vs destination',
    scenario: 'Who are you calling, helping or messaging, and when?',
    lex: ['te.chunk.help', 'te.chunk.message'], supported: [], targets: ['te.case.recipient'], gate: ['te.case.recipient'],
    rule: '-ku / -ki marks the person you help, call or message: naaku (to me), neeku, meeku (to you).',
    points: ['Destination: intiki, office ki (to a place). Recipient: naaku help chesaavu (you helped me).', 'Help, phone and message take the person with -ku / -ki.'],
    contrast: 'office ki (a place) vs meeku (a person)',
    models: [],
    cards: ['Naaku', 'Neeku', 'Meeku', 'Help cheyatam', 'Message cheyatam', 'Nuvvu ninna naaku help chesaavu.', 'Nenu repu meeku message chesthaanu.', 'Meeru repu naaku message chesthaaraa?'],
    probeCells: [],
    extras: [
      { kind: 'produce', targets: ['te.case.recipient'], skill: 'production', prompt: 'Say: I will call you (respectful) tomorrow.', expected: F('nenu', 'do', 'future', { t: 'repu', r: 'meeku', o: 'phone' }), tier: 'practice' },
      { kind: 'produce', targets: ['te.case.recipient'], skill: 'production', prompt: 'Say: you (informal) helped me yesterday.', expected: F('nuvvu', 'do', 'past', { t: 'ninna', r: 'naaku', o: 'help' }), tier: 'practice' },
      { kind: 'produce', targets: ['te.case.recipient'], skill: 'transfer', prompt: 'New sentence: I am messaging you (informal) now.', expected: F('nenu', 'do', 'progressive', { t: 'ippudu', r: 'neeku', o: 'message' }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.case.recipient'], skill: 'transfer', prompt: 'New sentence: you (respectful) called me yesterday.', expected: F('meeru', 'do', 'past', { t: 'ninna', r: 'naaku', o: 'phone' }), tier: 'holdout' },
      { kind: 'choice', targets: ['te.case.recipient', 'te.case.destination'], skill: 'recognition', prompt: 'Which one is about a person, not a place?', options: ['Nenu meeku phone chesthaanu.', 'Nenu office ki velthaanu.'], tier: 'practice' },
    ],
    capabilities: [{ id: 'cap.recipient', text: 'I can say who I am calling or helping', requires: ['te.case.recipient'], skill: 'production' }],
  },
  {
    code: 'u12b', title: 'To us', mission: 'Say who helped or cooked for us, including the listener or not',
    goal: 'Maaku (us, not you) vs Manaku (us, you and me)',
    scenario: 'Who helped or cooked for "us", and does "us" include the listener?',
    lex: [], supported: [], targets: [], gate: ['te.case.recipient', 'te.pronoun.inclusive'],
    rule: 'Maaku = to us (not you). Manaku = to us (you and me).',
    points: ['The same split as Memu / Manamu, with -ku.'],
    contrast: 'maaku vs manaku',
    models: [F('athanu', 'do', 'past', { t: 'ninna', r: 'maaku', o: 'help' }), F('aame', 'do', 'progressive', { r: 'manaku', o: 'vanta' })],
    cards: ['Maaku', 'Manaku', 'Athanu ninna maaku help chesaadu.', 'Aame manaku vanta chesthondi.'],
    probeCells: [],
    extras: [
      { kind: 'choice', targets: ['te.pronoun.inclusive', 'te.case.recipient'], skill: 'recognition', prompt: 'He helped you and the person you are talking to. "He helped us" =', options: ['Athanu manaku help chesaadu.', 'Athanu maaku help chesaadu.'], tier: 'practice' },
      { kind: 'produce', targets: ['te.case.recipient', 'te.pronoun.inclusive'], skill: 'transfer', prompt: 'New sentence: she will cook for us (not including the listener) tomorrow.', expected: F('aame', 'do', 'future', { t: 'repu', r: 'maaku', o: 'vanta' }), tier: 'holdout' },
    ],
    capabilities: [],
  },
  {
    code: 'u13a', title: 'This man, that man', mission: 'Point out this man, that man, and someone you both know',
    goal: 'Ithanu vs Athanu; Ithaniki, Athaniki; Thanu (semi-formal) and Thanaki',
    scenario: 'Pointing at people in a photo: this man, that man, and a friend you both know.',
    lex: ['te.lex.ithanu', 'te.lex.thanu'], supported: [], targets: ['te.ref.proximal'], gate: ['te.ref.proximal'],
    rule: 'Ithanu = this man (here), Athanu = that man. Thanu = he/she, someone you both know.',
    points: ['Datives: ithaniki, athaniki, thanaki.', 'A variant Thinu / Thinaki is not taught until your tutor confirms it.'],
    contrast: 'ithanu (this) vs athanu (that)',
    models: [],
    cards: ['Ithanu', 'Ithaniki', 'Athaniki', 'Thanu', 'Thanaki', 'Ithanu ippudu office ki velthunnaadu.', 'Manamu ippudu athaniki help chesthunnaamu.', 'Thanu repu Dallas ki velthundi.'],
    probeCells: [],
    extras: [
      { kind: 'choice', targets: ['te.ref.proximal'], skill: 'recognition', prompt: 'Pointing at the man standing right next to you: "He is going home" =', options: ['Ithanu intiki velthunnaadu.', 'Athanu intiki velthunnaadu.'], tier: 'practice' },
      { kind: 'produce', targets: ['te.ref.proximal', 'te.case.recipient'], skill: 'transfer', prompt: 'New sentence: I will call this man tomorrow.', expected: F('nenu', 'do', 'future', { t: 'repu', r: 'ithaniki', o: 'phone' }), tier: 'holdout' },
    ],
    capabilities: [{ id: 'cap.refer', text: 'I can point out this person and that person', requires: ['te.ref.proximal'], skill: 'recognition' }],
  },
  {
    code: 'u13b', title: 'This woman, that woman', mission: 'Say who is doing what: this woman or that woman',
    goal: 'Eeme vs Aame; Eemeki, Aameki', scenario: 'This woman and that woman: who is doing what.',
    lex: ['te.lex.eeme'], supported: [], targets: [], gate: ['te.ref.proximal'],
    rule: 'Eeme = this woman, Aame = that woman. Eemeki, Aameki.', points: [], contrast: 'eeme vs aame',
    models: [],
    cards: ['Eeme', 'Aameki', 'Eemeki', 'Eeme repu gym ki velthundi.', 'Athanu repu aameki phone chesthaadu.', 'Meeru ippudu eemeki help chesthunnaaru.'],
    probeCells: [],
    extras: [
      { kind: 'choice', targets: ['te.ref.proximal'], skill: 'recognition', prompt: 'The woman across the room is cooking. Which fits?', options: ['Aame vanta chesthondi.', 'Eeme vanta chesthondi.'], tier: 'practice' },
      { kind: 'produce', targets: ['te.ref.proximal', 'te.case.recipient'], skill: 'transfer', prompt: 'New sentence: I am helping this woman now.', expected: F('nenu', 'do', 'progressive', { t: 'ippudu', r: 'eemeki', o: 'help' }), tier: 'holdout' },
    ],
    capabilities: [],
  },
  {
    code: 'u13c', title: 'These people, those people', mission: 'Talk about groups: these people and those people',
    goal: 'Veellu vs Vaallu; Veellaki, Vaallaki', scenario: 'Groups of people: these people here and those people over there.',
    lex: ['te.lex.veellu'], supported: [], targets: [], gate: ['te.ref.proximal'],
    rule: 'Veellu = these people, Vaallu = those people. Veellaki, Vaallaki.', points: [], contrast: 'veellu vs vaallu',
    models: [],
    cards: ['Veellu', 'Veellaki', 'Vaallaki', 'Veellu ippudu intiki velthunnaaru.', 'Memu ippudu veellaki vanta chesthunnaamu.', 'Eeme ippudu vaallaki phone chesthondi.'],
    probeCells: [],
    extras: [
      { kind: 'choice', targets: ['te.ref.proximal'], skill: 'recognition', prompt: 'The group right here is going home. Which fits?', options: ['Veellu intiki velthunnaaru.', 'Vaallu intiki velthunnaaru.'], tier: 'practice' },
      { kind: 'produce', targets: ['te.ref.proximal', 'te.case.recipient'], skill: 'transfer', prompt: 'New sentence: we (not you) will cook for these people tomorrow.', expected: F('memu', 'do', 'future', { t: 'repu', r: 'veellaki', o: 'vanta' }), tier: 'holdout' },
    ],
    capabilities: [],
  },
  {
    code: 'u14', title: 'Put it together', mission: 'Hold a short conversation across yesterday, now and tomorrow',
    goal: 'No new language: delayed checks and cumulative contrasts',
    scenario: 'A cumulative chat: retell yesterday, describe now, plan tomorrow, decline something, and call or help someone. The learner asks questions too.',
    lex: [], supported: [], targets: [],
    gate: ['te.form.progressive.1sg', 'te.form.past.3f', 'te.form.future.2resp', 'te.neg.past', 'te.neg.future.1sg', 'te.case.recipient'],
    rule: 'Nothing new: mix the times, the people and the negatives.', points: ['Everything from Lesson 1, in fresh combinations.'],
    models: [], cards: [], probeCells: [],
    extras: [
      { kind: 'produce', targets: ['te.form.past.3f'], skill: 'transfer', prompt: 'New sentence: she made a call yesterday.', expected: F('aame', 'do', 'past', { t: 'ninna', o: 'phone' }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.form.future.2resp', 'te.q.yesno'], skill: 'transfer', prompt: 'Ask your elder neighbour if they will go home tomorrow.', expected: F('meeru', 'go', 'future', { t: 'repu', p: 'intiki', q: true }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.neg.past'], skill: 'transfer', prompt: 'New sentence: they didn\'t go to the park yesterday.', expected: F('vaallu', 'go', 'past', { t: 'ninna', p: 'park', neg: true }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.neg.future.1sg'], skill: 'transfer', prompt: 'New sentence: I won\'t cook tomorrow.', expected: F('nenu', 'do', 'future', { t: 'repu', o: 'vanta', neg: true }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.case.recipient'], skill: 'transfer', prompt: 'New sentence: he is helping her now.', expected: F('athanu', 'do', 'progressive', { t: 'ippudu', r: 'aameki', o: 'help' }), tier: 'holdout' },
      { kind: 'produce', targets: ['te.form.progressive.1sg'], skill: 'transfer', prompt: 'New sentence: I am going to the gym now.', expected: F('nenu', 'go', 'progressive', { t: 'ippudu', p: 'gym' }), tier: 'holdout' },
    ],
    capabilities: [{ id: 'cap.integrate', text: 'I can talk about yesterday, now and tomorrow in one conversation', requires: ['te.form.past.1sg', 'te.form.progressive.1sg', 'te.form.future.1sg'], skill: 'transfer' }],
  },
]
