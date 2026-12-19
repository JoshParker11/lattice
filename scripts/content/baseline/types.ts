// Data shapes for the baseline lessons (Lesson 3: building sentences, Lesson 4: core words).
// Everything here is authored Telugu, not from the tutor: it is all **draft** until the tutor checks
// it (it is listed in REVIEW.md). Romanization follows the tutor's: long vowels doubled (aa, ee, oo),
// th = త, dh = ద, t = ట, d = డ, ch = చ, sh = శ / ష, ll = ళ్ళ. A pair is always [romanized, Telugu]
// with the same number of space-separated words on both sides (each word is aligned to its script).

export type Pair = [rom: string, te: string]

/** How a word is practised: which sentence frames fit it. */
export type Frame =
  | 'thing' // countable object: want / have / where is / this is
  | 'food' // eat / want / like
  | 'drink' // drink / want / like
  | 'place' // go to / be in (needs `to` and `in`)
  | 'person' // family and people: have / with / this is my …
  | 'body' // body part: "my X hurts" (needs `pred`)
  | 'adjective' // "it is X" (needs `pred`)
  | 'time' // when something happens: "I'll go to the office X"
  | 'number' // how many
  | 'question' // question word
  | 'connector' // joins clauses: but, also, because …
  | 'adverb' // how / how much: slowly, quickly, a little …
  | 'phrase' // a whole phrase said on its own (toolkit)
  | 'doverb' // "X cheyatam" compound (drive cheyatam): conjugates like cheyatam; rom/te are the whole phrase

export interface VocabEntry {
  /** te.lex.<slug> for native words, te.loan.<slug> for English loanwords, te.chunk.<slug> for phrases. Unique. */
  id: string
  /** Display form, capitalized: 'Illu', 'Bus', 'Malli kalavudaam'. */
  rom: string
  /** Telugu script, aligned word for word with rom. */
  te: string
  /** Short English gloss: 'house, home'. */
  en: string
  pos: 'noun' | 'adjective' | 'adverb' | 'pronoun' | 'question word' | 'number' | 'conjunction' | 'postposition' | 'phrase' | 'interjection'
  /** family, people, food, drink, places, home, body, clothes, work, nature, weather, transport, time, numbers, shopping, feelings, describing, toolkit, questions, joining */
  topic: string
  frame: Frame
  /** 1 = among the most useful everyday words, 2 = common, 3 = useful. */
  priority: 1 | 2 | 3
  loanword?: boolean
  /** Places: "to X" and "in / at X" (fused for native words: intiki / intlo; separate for loans: school ki / school lo). */
  to?: Pair
  in?: Pair
  /** Adjectives and body parts: the natural "it is X" / "my X hurts" predicate, e.g. ['pedda ga undhi', 'పెద్ద గా ఉంది'] or ['noppi ga undhi', 'నొప్పి గా ఉంది']. */
  pred?: Pair
  /** People: the form before -ki and postpositions when it differs (rarely needed). */
  oblique?: Pair
  /** English for frames: plural or object form when it differs ('children'). */
  enObj?: string
  /** Doverbs: English verb forms for frames. */
  enVerb?: { base: string; third: string; ing: string; past: string }
  /** People: he, she, or neither (mixed / plural / unknown). */
  gender?: 'm' | 'f' | 'n'
  /** Phrases: when you'd say it, as an instruction ("Say goodbye: see you again."). */
  situation?: string
  /** Usage note shown with the meaning: the literal sense, when it's said, what it's not for. */
  note?: string
  /** The author isn't sure of this spelling or usage: flagged first for the tutor. */
  unsure?: boolean
}

export interface VerbEntry {
  /** te.lex.<slug>: 'te.lex.come'. */
  id: string
  /** The dictionary form (verbal noun) the tutor uses: 'Raavatam'. */
  rom: string
  te: string
  en: { base: string; third: string; ing: string; past: string; pp: string }
  topic: string
  priority: 1 | 2 | 3
  /** Stems: each takes the endings below (rom + Telugu with the inherent -a). */
  past: Pair // + aanu / aamu / aavu / aaru / aadu  ('vacch', 'వచ్చ')
  future: Pair // + aanu … ; she: + undi            ('vasth', 'వస్త')
  progressive: Pair // + aanu …                       ('vasthunn', 'వస్తున్న')
  negative: Pair // + nu / mu / vu / ru / du / dhu   ('raa', 'రా'), ('cheya', 'చేయ')
  /** Full forms where the pattern breaks. she · past (default past + indi), she · now (default future + ondi), she · future (default future + undi). */
  past3f?: Pair
  progressive3f?: Pair
  future3f?: Pair
  negNow: Pair // not now, everyone: ('raavatledu', 'రావట్లేదు')
  negPast: Pair // didn't, everyone: ('raaledu', 'రాలేదు')
  participle: Pair // having done, then …: ('vacchi', 'వచ్చి')
  must: Pair // ('raavaali', 'రావాలి')
  imperative: Pair // informal command: ('raa', 'రా')
  polite: Pair // polite command / request: ('randi', 'రండి')
  dont: Pair // don't (command): ('raavoddu', 'రావొద్దు')
  letUs: Pair // let's: ('raadaam' …) e.g. ('cheddaam', 'చేద్దాం')
  can: Pair // + nu / mu / vu / ru / du / dhu: ('raagala', 'రాగల')
  cannot: Pair // + nu / mu / vu / ru / du / dhu: ('raale', 'రాలే')
  relPast: Pair // that did / that came: ('vacchina', 'వచ్చిన')
  relNonPast: Pair // that does / that comes: ('vacche', 'వచ్చే')
  conditional: Pair // if: ('vasthe', 'వస్తే')
  when: Pair // when (it happened): ('vacchinappudu', 'వచ్చినప్పుడు')
  wantTo: Pair // feel like doing, used as "Naaku … X undhi": ('raavaalani', 'రావాలని')
  /** May / allowed to / might (-achu): ('cheyyachu', 'చెయ్యచ్చు'). Only where it's well established. */
  may?: Pair
  /** Objects for practice frames (aligned pairs + English), e.g. [['oka phone', 'ఒక ఫోన్', 'a phone']]. Empty for verbs that take none. */
  objects: [rom: string, te: string, en: string][]
  /** A place frame fits (go / come / reach): practice says "to X". */
  motion?: boolean
  /** The author isn't sure of a form: flagged first for the tutor. */
  unsure?: boolean
}

/** Forms of the four Lesson 1–2 verbs (go, do, watch, eat) and be that the new structures need. */
export type ExtraForms = Pick<VerbEntry, 'participle' | 'must' | 'imperative' | 'polite' | 'dont' | 'letUs' | 'can' | 'cannot' | 'relPast' | 'relNonPast' | 'conditional' | 'when' | 'wantTo' | 'may'>

/** Grammar words the new structures are built from. `role` tells the sentence analyzer what each one does. */
export interface GrammarWord {
  rom: string // lowercase token, one word
  te: string
  en: string
  role:
    | 'postposition' // meeda, kinda, lopala, bayata, daggara, pakkana, tho, kosam, gurinchi, nunchi, mundu, tharvaatha, varaku
    | 'object' // nannu, ninnu, mimmalni, athanni, aamenu, vaallani, mammalni, manalni, ithanni, eemenu, veellani
    | 'possessive' // nee, mee, maa, athani, vaalla, ithani, veella, thana (naa / mana already exist)
    | 'quote' // ani
    | 'case' // ni (object marker after a name / noun)
  /** For pronoun forms: which pronoun (nenu, nuvvu, meeru, athanu, aame, vaallu, memu, manamu, ithanu, eeme, veellu, thanu). */
  of?: string
  /** Headword id when it differs from te.lex.<rom>. */
  id?: string
  /** For postpositions: te.pp.<slug> grammar cell. */
  cell?: string
}
