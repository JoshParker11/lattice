// Core data model. Every type here maps 1:1 onto a tab in the Google Sheet
// (see sheets.ts), so another agent can read and write the same records.

export type ItemKind = 'word' | 'sentence'

/** Derived from the item's cards; written to the sheet so agents can read it. */
export type ItemStatus = 'new' | 'learning' | 'review' | 'mature' | 'suspended'

export interface Item {
  id: string
  kind: ItemKind
  /** BCP-47 code of the language being learned, e.g. "te" for Telugu. */
  lang: string
  /** The word or sentence in its native script. */
  target: string
  /** Romanization. */
  rom: string
  /** English meaning / translation. */
  en: string
  pos: string
  /** Word-by-word gloss (sentences). */
  gloss: string
  /** Grammar notes (sentences) or definition (words). */
  notes: string
  /** Inflected forms seen (words) or words used, with dictionary form (sentences). */
  forms: string
  /** Example sentences (words). */
  examples: string
  /** Where it came from, e.g. "Telugu verbs › Verb timeline". */
  source: string
  tags: string
  /** Disambiguating hint shown with the English, e.g. "you – informal". */
  hint: string
  /** Grouping within its set, e.g. "Verb: go · past" or "3 · Go · past". */
  group: string
  /** Sentence form: statement | negative | question | open-question (blank for words). */
  form: string
  /** Date (YYYY-MM-DD) you first met this item. Never changes after the first import. */
  added: string
  /** Id of the study set that first introduced it. */
  firstSet: string
  /** Every study set it has appeared in, oldest first, separated by "; ". */
  sets: string
  status: ItemStatus
  /** Set true (by you or an agent) to drop the item from reviews. */
  suspended: boolean
  updated: string
}

/** recognize = target language → English; produce = English → target language. */
export type Direction = 'recognize' | 'produce'
export const DIRECTIONS: Direction[] = ['recognize', 'produce']

export type CardState = 'new' | 'learning' | 'review' | 'relearning'

export interface Card {
  id: string // `${itemId}:${direction}`
  itemId: string
  direction: Direction
  state: CardState
  /** ISO timestamp the card is next due. */
  due: string
  /** Current interval in days (0 while in learning steps). */
  interval: number
  ease: number
  reps: number
  lapses: number
  /** Index into the learning steps while learning / relearning. */
  step: number
  lastReview: string
}

/** One imported batch of material (a lesson's study set, a notebook export…). */
export interface StudySet {
  /** Stable slug of the title, so re-importing the same set updates it instead of duplicating it. */
  id: string
  title: string
  lang: string
  /** ISO time it was first imported. */
  imported: string
  /** Original file name. */
  file: string
  words: number
  sentences: number
  /** How many of its items were new to you (the rest you had already met in earlier sets). */
  newItems: number
  notes: string
}

/**
 * The learning path, append-only: when each item was added, when it came back
 * in a later set, and every status change (new → learning → review → mature).
 */
export interface HistoryEvent {
  ts: string
  itemId: string
  /** added | revisited | status */
  event: 'added' | 'revisited' | 'status'
  /** For status events "learning → review"; otherwise blank. */
  detail: string
  setId: string
  /** Romanization at the time, so the history reads on its own. */
  label: string
}

export type Grade = 1 | 2 | 3 | 4
export const GRADE_LABELS: Record<Grade, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' }

export interface ReviewLog {
  ts: string
  cardId: string
  itemId: string
  direction: Direction
  grade: Grade
  stateBefore: CardState
  intervalBefore: number
  intervalAfter: number
  ms: number
}

// ── Notebook pages (verb seed trees, grids, sets, conversations) ─────────────

export interface Phrase {
  te: string
  rom: string
  en?: string
  note?: string
}

export interface TaggedLine extends Phrase {
  /** 1 statement · 1N negative · 2 yes/no question · 2N negative question · 3 open question · UE useful expression · A/B speakers */
  tag: string
  seed?: string
}

export interface TreeColumn {
  heading: string
  options: Phrase[]
}

export interface SeedTree {
  verbSeed: string
  columns: TreeColumn[]
  lines: TaggedLine[]
  open?: { who: string; question: string; line: TaggedLine }
}

export interface Grid {
  heading: string
  columns: string[]
  rows: { who: Phrase; cells: TaggedLine[] }[]
}

export interface LineSet {
  heading: string
  rows: TaggedLine[]
}

export interface NotebookPage {
  id: string
  lang: string
  title: string
  notebook: string
  added: string
  seed?: string
  trees: SeedTree[]
  grids: Grid[]
  sets: LineSet[]
  conversations: LineSet[]
}
