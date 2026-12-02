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
  added: string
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
