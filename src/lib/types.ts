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
  /** Picture for picture → Telugu cards: an emoji for now, later a Drive image id. Blank for none. */
  pic: string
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
  /** srs = a scheduled review that moved the card; drill = free practice that changed nothing. Missing = srs. */
  mode?: 'srs' | 'drill'
}

/**
 * Game quest log, append-only (sheet tab "quests"). With history and log it is
 * enough to replay the whole journey: which islands, which quests, when.
 */
export interface QuestEvent {
  ts: string
  /** The island: a study set id, or "home". */
  islandId: string
  questId: string
  event: 'started' | 'done'
  detail: string
}

/**
 * One study day (sheet tab "days"): the compact study log. Review counts are worked out from the
 * review log; what is stored here is what the log can't tell: shadowing, today's shadow set, and
 * whether the day's required work was finished. Dates are local (YYYY-MM-DD).
 */
export interface DayRecord {
  date: string
  /** Shadowing reps done that day (all sentences together). */
  shadow: number
  /** Item ids of the day's shadow set, space-separated, so every device shadows the same ones. */
  shadowSet: string
  /** Extra new word cards taken on that day ("learn more"). */
  extraNew: number
  /** The day's required work (due reviews, new cards, the shadow set) was all done. */
  done: boolean
  updated: string
}

/** A lesson's quest line (content/sets/<id>/quests.json): a short list of steps, done in order. */
export interface QuestLine {
  title: string
  /**
   * Finish line, to move on and to move on in style. by "words" (the default): counts of words
   * anchored (7+ days both ways). by "coverage": shares (0–1) of the source's running words that
   * anchored words make up, the same measure as the letter grade.
   */
  finish: { anchored: number; fairWinds: number; by?: 'words' | 'coverage' }
  /** For a real-world source: how often each word occurs, and the source's running words in all. */
  coverage?: { total: number; weights: Record<string, number> }
  /** The video or song itself: a page with the player (url: a YouTube link) and its parts. */
  source?: { kind: 'video' | 'song'; url: string; by: string; minutes: number; parts: { title: string; sub: string; text: string }[] }
  steps: QuestStep[]
}

/** started: met · settled: 1+ day both ways · anchored: 7+ days · known: 21+ days (mature). */
export type Level = 'started' | 'settled' | 'anchored' | 'known'

export interface QuestStep {
  id: string
  title: string
  text: string
  /** Ticked by hand (read the lesson, talk to your tutor). */
  manual?: boolean
  /** Opens a page, e.g. "lesson/<setId>". */
  link?: string
  /** Auto-checked: this share of the pool at this level. */
  pool?: { kind: ItemKind; groups?: string; ids?: string[] }
  /** A speaking task (content/sets/<id>/speaking.json); done when an attempt passes. */
  speak?: string
  level?: Level
  share?: number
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

/**
 * A speaking task for the conversation agent (sheet tab "agent", docs/AGENT_PROTOCOL.md).
 * The game writes the request; the agent writes the result and sets status to done.
 */
export interface AgentTask {
  id: string
  created: string
  islandId: string
  questId: string
  status: 'open' | 'done' | 'cancelled'
  /** JSON: AgentRequest */
  request: string
  /** JSON: AgentResult, written by the agent (v1). For v2 tasks, the app's copy of response.json. */
  result: string
  updated: string
  /** v2 (docs/SPEAKING.md): the attempt's Drive folder and files, by id. */
  folder?: string
  promptFile?: string
  responseFile?: string
}

export interface AgentRequest {
  version: 1
  /** What to do in the conversation, in plain words. */
  task: string
  island: string
  /** Words to use: romanized, Telugu, English, and how well they're known. */
  words: { rom: string; te: string; en: string; status: string }[]
  /** Sentences from planted trees, as models of the patterns to practise. */
  sentences: { rom: string; te: string; en: string }[]
  /** What counts as passing. */
  pass: string
}

export interface AgentResult {
  passed: boolean
  /** A sentence or two about how it went. */
  summary: string
  /** Romanized words and patterns used well, and ones that were missed or wrong. */
  used?: string[]
  missed?: string[]
  mistakes?: { said: string; better: string; note?: string }[]
  /** When the conversation happened (ISO). */
  at?: string
}

// ── Speaking tasks v2 (docs/SPEAKING.md) ─────────────────────────────────────

export type SpeakKind = 'roleplay' | 'retell' | 'describe' | 'interview' | 'drill-talk' | 'free'
export type Criterion = 'task' | 'targets' | 'accuracy' | 'independence' | 'pronunciation'
export type Stage = 1 | 2 | 3

/** One speaking task in content/sets/<id>/speaking.json. No learner data. */
export interface SpeakTemplate {
  id: string
  title: string
  kind: SpeakKind
  /** Target length in minutes. */
  minutes: number
  /** One line, shown to the learner and the agent. */
  goal: string
  /** The agent's role and the situation. */
  scenario: string
  /** Ordered beats of the conversation. */
  flow: string[]
  targets: {
    /** Words by group regex, by ids, or the pools of quest steps in the same set. */
    words?: { groups?: string; ids?: string[]; steps?: string[] }
    sentences?: { groups?: string; ids?: string[]; max?: number }
    /** What to listen for, in plain words. */
    forms: string[]
    /** Only words at least this far along (default: started). */
    minLevel?: 'started' | 'settled'
  }
  /** Overrides the learner's stage for the language mix. */
  mix?: Stage
  /** For retell/describe: the source parts this task covers (titles from quests.json). */
  parts?: string[]
  rubric: {
    criteria: Criterion[]
    extra?: { id: string; name: string; levels: [string, string, string, string] }[]
    pass: { total: number; min?: Record<string, number> }
    fairWinds?: { total: number }
  }
  agentNotes?: string[]
}

export interface SpeakingFile {
  tasks: SpeakTemplate[]
}

/** response.json: created empty by the app, filled in by the agent. */
export interface SpeakResponse {
  lattice: 'speaking-response/2'
  task: string
  attempt: number
  at: string | null
  minutes: number | null
  finished: boolean | null
  scores: Record<string, { score: number | null; evidence: string }>
  words: {
    used: string[]
    unprompted: string[]
    missed: string[]
    taught: { te: string; rom: string; en: string }[]
  }
  mistakes: { said: string; better: string; note?: string; key?: string }[]
  hints: number | null
  summary: string
  nextTime: string
  agentPassed: boolean | null
}

// ── Content in the repo (content/sets/<id>/, docs/CONTENT.md) ──────────────
// Lessons live in the repository, versioned; Google Drive keeps only your progress.

/** The fields of an item that are content (the rest is your progress, derived or kept in Drive). */
export type ContentItem = Pick<Item, 'id' | 'kind' | 'lang' | 'target' | 'rom' | 'en'> &
  Partial<Pick<Item, 'pos' | 'gloss' | 'notes' | 'forms' | 'examples' | 'source' | 'tags' | 'hint' | 'pic' | 'group' | 'form' | 'added'>>

/** content/sets/<id>/set.json */
export interface ContentSet {
  set: { id: string; title: string; lang: string; /** ISO date of the lesson: orders the islands. */ date: string; file?: string; notes?: string }
  items: ContentItem[]
  pages?: NotebookPage[]
}

// ── Island files (docs/ISLAND_FORMAT.md) ─────────────────────────────────────
// Optional extras for a study set's island: its lesson book, its quest line, tree species and
// pictures. Written by you or an agent from the lesson notes; kept in the sheet's islands tab.

/** Colour role of a piece of a word in the lesson book: what / when / who / not. */
export type Morph = 'stem' | 'tense' | 'person' | 'neg'

/** Build a word from tiles, in order (the lesson book's "try it" page). */
export interface BuildPuzzle {
  tiles: [string, Morph][]
  answer: string[]
  /** The finished word, shown when it's right. */
  result: string
  /** Telugu script of the result, for audio. */
  te?: string
  /** Shown when the order is wrong. */
  wrong?: string
}

/** Pick the right form, a few rounds (the signpost quests). */
export interface ChoicePuzzle {
  rounds: { prompt: string; options: string[]; answer: number; explain?: string }[]
}

interface PageBase {
  kicker?: string
  title: string
  /** A tip in the tutor's hand at the bottom of the page. */
  tip?: string
}

export type BookPage =
  | (PageBase & { kind: 'title'; intro: string; learn?: string[] })
  | (PageBase & { kind: 'text'; paragraphs: string[] })
  | (PageBase & { kind: 'morpheme'; text?: string; examples: { parts: [string, Morph, string][]; te?: string; en: string }[]; note?: string })
  | (PageBase & {
      kind: 'table'
      text?: string
      columns: string[]
      /** A cell is plain text, or [stem, marker, ending] coloured by role. */
      rows: { label: string; sub?: string; cells: (string | [string, string, string])[] }[]
      highlight?: number[]
    })
  | (PageBase & { kind: 'branches'; text?: string; branches: { rom: string; te?: string; meaning: string; how: string }[] })
  | (PageBase & { kind: 'try'; text?: string; puzzle: BuildPuzzle })

export type QuestKind = 'book' | 'sort' | 'produce' | 'raid' | 'plant' | 'grow' | 'timber' | 'build' | 'puzzle' | 'speak'

export interface QuestDef {
  /** Stable id within the island, e.g. "read-book". */
  id: string
  kind: QuestKind
  title: string
  text?: string
  /** grow: the tree stage every tree must reach · timber: how much to gather. */
  n?: number
  /** build: what is built (dock) and its timber cost. */
  build?: 'dock'
  cost?: number
  puzzle?: ChoicePuzzle
  /** speak: what counts as passing, for the conversation agent (docs/AGENT_PROTOCOL.md). */
  pass?: string
}

export interface IslandManifest {
  setId: string
  title?: string
  theme?: string
  /** Tree species by verb (the middle part of the group, lower case), e.g. { "go": "mango" }. */
  species?: Record<string, string>
  /** Pictures for picture → Telugu cards, by romanization, e.g. { "gudi": "🛕" }. */
  pics?: Record<string, string>
  book?: BookPage[]
  quests?: QuestDef[]
  updated?: string
}
