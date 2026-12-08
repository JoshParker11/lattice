// Texts for the Input tab: graded stories, transcripts and songs, word by word, with glosses and
// grammar. This file is the formats and the grammar, with no browser code.
//
// Two formats come in:
//   story/1   a story you generate (content/input/STORY_RULES.md), glossed token by token. Kept in the
//             repo (content/input/<id>.story.json) or imported privately.
//   reader/1  a transcript or song built by scripts/reader.ts from local-data/ (never in the repo).
// Both are turned into a ReaderText for the reader.

/** One dictionary entry: a word as the source uses it most. */
export interface ReaderWord {
  ro: string
  te: string
  /** English gloss; null for names. */
  en: string | null
  name?: boolean
  /** How often it occurs in the whole text. */
  n: number
}

/** One token as it appears in a sentence. */
export interface ReaderToken {
  /** The romanized surface form, with any punctuation attached. */
  t: string
  te?: string
  /** Index into ReaderText.words; absent for numbers and anything unglossed. */
  w?: number
  /** Grammar pattern ids this token shows (see PATTERNS). */
  p?: string[]
  /** What this form means here, when it differs from the dictionary entry ("he went" vs "to go"). */
  en?: string
  /** A grammar note on this form, written by whoever glossed the text. */
  g?: string
}

export interface ReaderSentence {
  ro: string
  te?: string
  en?: string
  toks: ReaderToken[]
  /** Set phrases in this sentence and what they mean. */
  phrases?: { ro: string; en: string }[]
  /** A free-text grammar note, when the import has one. */
  note?: string
}

export interface ReaderSection {
  title: string
  titleRo?: string
  summary?: string
  /** First and last sentence index, inclusive. */
  from: number
  to: number
}

export type TextKind = 'story' | 'video' | 'song'

/** A recording of the whole text, with where each sentence starts and ends (seconds). */
export interface TextAudio {
  src: string
  sentences: [number, number][]
}

export interface ReaderText {
  lattice: 'reader/1'
  /** The text's id (for the video and the song, their study set id). */
  id: string
  title: string
  kind: TextKind
  sections: ReaderSection[]
  sentences: ReaderSentence[]
  words: ReaderWord[]
  titleTe?: string
  titleEn?: string
  /** Story level, 1 (first weeks) up; see STORY_RULES.md. */
  level?: number
  summary?: string
  date?: string
  audio?: TextAudio
}

// ── Stories (story/1) ───────────────────────────────────────────────────────

/** One word of a story sentence, in order: one per space-separated word of `te` (and of `ro`). */
export interface StoryWord {
  /** What this form means here: "he went", "to the office". */
  en: string
  /** The dictionary form, romanized ("vellatam"), when this form is an inflection of it. */
  base?: string
  baseTe?: string
  baseEn?: string
  /** A short grammar note on this form: "past, he: -aadu". */
  g?: string
  /** A person's or place's name. */
  name?: boolean
}

export interface StorySentence {
  te: string
  ro: string
  en: string
  words: StoryWord[]
  /** A grammar note on the whole sentence. */
  note?: string
}

export interface StoryFile {
  lattice: 'story/1'
  id: string
  /** Romanized Telugu title. */
  title: string
  titleTe?: string
  titleEn: string
  level: number
  date: string
  summary?: string
  tags?: string[]
  /** Optional chapters: a title and the index of its first sentence. */
  sections?: { title: string; from: number }[]
  sentences: StorySentence[]
  audio?: TextAudio
}

const spaced = (s: string) => s.split(/\s+/).filter(Boolean)

/** Problems with a story file (empty when it's fine). */
export function storyProblems(f: StoryFile): string[] {
  const out: string[] = []
  if (f.lattice !== 'story/1') out.push('lattice must be "story/1"')
  if (!/^[a-z0-9][a-z0-9-]*$/.test(f.id ?? '')) out.push('id must be lower-case letters, digits and dashes')
  for (const k of ['title', 'titleEn', 'date'] as const) if (!f[k]) out.push(`${k} is missing`)
  if (!(f.level >= 1)) out.push('level must be 1 or more')
  if (!Array.isArray(f.sentences) || !f.sentences.length) return [...out, 'there are no sentences']
  f.sentences.forEach((s, i) => {
    const n = `sentence ${i + 1}`
    if (!s.te || !s.ro || !s.en) return out.push(`${n}: te, ro and en are all needed`)
    const te = spaced(s.te).length
    const ro = spaced(s.ro).length
    if (te !== ro) out.push(`${n}: ${te} words in te but ${ro} in ro`)
    if (!Array.isArray(s.words) || s.words.length !== te) out.push(`${n}: ${te} words in te but ${s.words?.length ?? 0} glosses`)
    else s.words.forEach((w, j) => !w?.en && out.push(`${n}, word ${j + 1}: no en`))
  })
  for (const sec of f.sections ?? []) if (!(sec.from >= 0 && sec.from < f.sentences.length)) out.push(`section "${sec.title}" starts outside the story`)
  if (f.audio && f.audio.sentences.length !== f.sentences.length) out.push('audio needs one [start, end] per sentence')
  return out
}

/** A story file as a ReaderText: one dictionary entry per base form. */
export function storyToReader(f: StoryFile): ReaderText {
  const words: ReaderWord[] = []
  const byKey = new Map<string, number>()
  const sentences: ReaderSentence[] = f.sentences.map((s) => {
    const te = spaced(s.te)
    const ro = spaced(s.ro)
    const toks = ro.map((t, i): ReaderToken => {
      const w = s.words[i]
      const tok: ReaderToken = { t, te: te[i] }
      const p = patternsOf(t)
      if (p.length) tok.p = p
      if (!w || !/\p{L}/u.test(t)) return tok
      const ro0 = (w.base ?? bare(t)).toLowerCase()
      const key = w.baseTe ?? (w.base ? ro0 : bare(te[i]))
      let wi = byKey.get(key)
      if (wi === undefined) {
        wi = words.push({ ro: w.base ?? (w.name ? bare(t) : bare(t).toLowerCase()), te: w.baseTe ?? (w.base ? '' : bare(te[i])), en: w.name ? null : (w.baseEn ?? w.en), n: 0, ...(w.name ? { name: true } : {}) }) - 1
        byKey.set(key, wi)
      }
      words[wi].n++
      tok.w = wi
      if (w.name ? w.en && w.en !== bare(t) : w.en !== words[wi].en) tok.en = w.en
      if (w.g) tok.g = w.g
      return tok
    })
    return { ro: s.ro, te: s.te, en: s.en, toks, ...(s.note ? { note: s.note } : {}) }
  })
  const secs = f.sections?.length ? [...f.sections].sort((a, b) => a.from - b.from) : [{ title: '', from: 0 }]
  return {
    lattice: 'reader/1',
    id: f.id,
    title: f.title,
    kind: 'story',
    titleTe: f.titleTe,
    titleEn: f.titleEn,
    level: f.level,
    summary: f.summary,
    date: f.date,
    audio: f.audio,
    sections: secs.map((sec, i) => ({ title: sec.title, from: sec.from, to: (secs[i + 1]?.from ?? f.sentences.length) - 1 })),
    sentences,
    words,
  }
}

// ── Grammar patterns ────────────────────────────────────────────────────────
// Detected on romanized tokens (heuristic, like dungeon/tools/ingest). The explanations are ours.

export interface Pattern {
  id: string
  name: string
  explain: string
  re?: RegExp
  words?: string[]
}

export const PATTERNS: Pattern[] = [
  {
    id: 'past-they',
    name: 'Past tense, they did: -aaru',
    re: /[^v]aaru$/,
    explain: 'A verb ending in -aaru is past tense with "they" (people) as the subject, or one person spoken of with respect. vachchaaru = they came.',
  },
  {
    id: 'past-he',
    name: 'Past tense, he did: -aadu',
    re: /aadu$/,
    explain: 'A verb ending in -aadu is past tense with "he" as the subject. chesaadu = he did.',
  },
  {
    id: 'past-it',
    name: 'Past tense, it / she did: -indi',
    re: /[^a]indi$/,
    explain: 'A verb ending in -indi is past tense with "it" or "she" as the subject: anything singular that isn\'t a man. jarigindi = it happened.',
  },
  {
    id: 'past-things',
    name: 'Past tense, things did: -aayi',
    re: /aayi$/,
    explain: 'A verb ending in -aayi is past tense with several things (not people) as the subject. maaraayi = they (things) changed.',
  },
  {
    id: 'rel-past',
    name: 'Describing with a past verb: -ina',
    re: /[^aeo]ina$/,
    explain: 'Telugu has no "which / who". A verb ending in -ina goes before a noun to describe it: chesina pani = the work (that was) done.',
  },
  {
    id: 'loc',
    name: 'In / into / on: -lo, -loki, meeda',
    re: /(lo|loni|lone|loki|meeda|pai)$/,
    explain: 'Place words come after the noun, often stuck to it: -lo = in, -loki = into, -loni = (the one) in, meeda / pai = on, upon.',
  },
  {
    id: 'from-to',
    name: 'From … to: nundi … varaku',
    re: /(nundi|nunde|varaku|daakaa)$/,
    explain: 'nundi = from, varaku / daakaa = up to, until. Both come after the noun: ikkada nundi akkada varaku = from here to there.',
  },
  {
    id: 'time',
    name: 'Before, after, ago',
    words: ['poorvam', 'tarvaata', 'kritam', 'mundu', 'samayaaniki', 'kaalamlo'],
    explain: 'Time words come after what they measure from: veyyi samvatsaraala kritam = a thousand years ago, daani tarvaata = after that, mundu = before.',
  },
  {
    id: 'quote',
    name: 'Quoting and naming: ani / ane',
    words: ['ani', 'ane'],
    explain: 'ani closes a quote or a thought ("…," that): vastaanu ani cheppaadu = he said that he\'d come. ane names something before a noun: Telugu ane bhaasha = the language called Telugu.',
  },
  {
    id: 'adverb',
    name: 'How or as what: -gaa',
    re: /gaa$/,
    explain: '-gaa turns a word into "how" or "as what": vegamgaa = quickly, raajugaa = as king.',
  },
  {
    id: 'if',
    name: 'If / when: -te',
    re: /(ite|ste|ndite|pite)$/,
    explain: 'A verb ending in -te (-ite, -ste) means "if" or "when": vaste = if (someone) comes. ayite on its own = "if so", or "as for…".',
  },
  {
    id: 'without',
    name: 'Without doing: -kundaa',
    re: /kundaa$/,
    explain: '-kundaa on a verb means "without doing it": cheppakundaa = without saying.',
  },
  {
    id: 'link',
    name: 'Story links',
    words: ['kaani', 'kaanee', 'anduke', 'ayite', 'sariggaa', 'ikkade', 'aapai', 'ika'],
    explain: 'Words that join the story together: kaani = but, anduke = that\'s why, ayite = however / as for, aapai = after that, ika = from now on, sariggaa ikkade = right here.',
  },
  {
    id: 'cause',
    name: 'For, because of: kosam, valla',
    words: ['kosam', 'valla'],
    explain: 'After a noun, kosam = for (the sake of) and valla = because of, through: daani valla = because of that.',
  },
]

export const PATTERN_BY_ID: Record<string, Pattern> = Object.fromEntries(PATTERNS.map((p) => [p.id, p]))

/** The patterns one romanized token shows. */
export function patternsOf(token: string): string[] {
  const t = token.toLowerCase().replace(/[^a-z]/g, '')
  if (!t) return []
  return PATTERNS.filter((P) => (P.re ? P.re.test(t) : P.words!.includes(t))).map((P) => P.id)
}

/** Every pattern in a sentence, each with the tokens that show it, in pattern-list order. */
export function sentencePatterns(s: ReaderSentence): { pattern: Pattern; tokens: string[] }[] {
  return PATTERNS.flatMap((pattern) => {
    const tokens = s.toks.filter((t) => t.p?.includes(pattern.id)).map((t) => bare(t.t))
    return tokens.length ? [{ pattern, tokens }] : []
  })
}

/** A token without its punctuation. */
export const bare = (t: string) => t.replace(/^[^\p{L}\p{M}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, '')

// ── Checking an import ──────────────────────────────────────────────────────

/**
 * Reads an imported or pasted text: a story (story/1) or a reader file (reader/1). Anything around
 * the JSON (a code fence, a sentence before it) is ignored. Throws a readable error.
 */
export function parseText(text: string): ReaderText {
  const a = text.indexOf('{')
  const b = text.lastIndexOf('}')
  let data: (ReaderText & { setId?: string }) | StoryFile
  try {
    data = JSON.parse(a >= 0 && b > a ? text.slice(a, b + 1) : text)
  } catch {
    throw new Error("That isn't JSON. Use a .story.json file, a .reader.json file from scripts/reader.ts, or paste the story's JSON.")
  }
  if (data?.lattice === 'story/1') {
    const problems = storyProblems(data)
    if (problems.length) throw new Error(`That story has problems: ${problems.slice(0, 5).join('; ')}${problems.length > 5 ? ` (and ${problems.length - 5} more)` : ''}.`)
    return storyToReader(data)
  }
  if (data?.lattice !== 'reader/1') throw new Error('That isn\'t a Lattice text (it needs "lattice": "story/1" or "reader/1").')
  const r = data as ReaderText & { setId?: string }
  if (!r.id && r.setId) r.id = r.setId
  delete r.setId
  if (!r.id || !Array.isArray(r.sentences) || !Array.isArray(r.words) || !Array.isArray(r.sections))
    throw new Error('That reader file is missing its id, sentences, words or sections.')
  for (const [i, s] of r.sentences.entries()) {
    if (!Array.isArray(s.toks)) throw new Error(`Sentence ${i + 1} has no words.`)
    for (const t of s.toks) if (t.w !== undefined && !r.words[t.w]) throw new Error(`Sentence ${i + 1} points at a word that isn't in the list.`)
  }
  return r
}

// ── How much of a text you know ─────────────────────────────────────────────

export type WordStatus = 'known' | 'learning' | 'new'

export interface Coverage {
  /** Running words, not counting names and numbers. */
  tokens: number
  known: number
  learning: number
  /** Distinct dictionary entries you haven't started. */
  newWords: number
}

/** How much of a text is familiar, given each word's status (looked up by its Telugu, then its romanization). */
export function coverage(text: ReaderText, statusOf: (te: string, ro: string) => WordStatus): Coverage {
  const c: Coverage = { tokens: 0, known: 0, learning: 0, newWords: 0 }
  const unseen = new Set<number>()
  for (const s of text.sentences)
    for (const t of s.toks) {
      if (t.w === undefined) continue
      const w = text.words[t.w]
      if (w.name) continue
      c.tokens++
      const st = tokenStatus(t, w, statusOf)
      if (st === 'known') c.known++
      else if (st === 'learning') c.learning++
      else unseen.add(t.w)
    }
  c.newWords = unseen.size
  return c
}

/** A token's status: its own form first (you may know \"vellaanu\" before \"vellatam\"), then its dictionary form. */
export function tokenStatus(t: ReaderToken, w: ReaderWord | undefined, statusOf: (te: string, ro: string) => WordStatus): WordStatus {
  const own = statusOf(bare(t.te ?? ''), bare(t.t))
  if (own !== 'new' || !w) return own
  return statusOf(w.te, w.ro)
}
