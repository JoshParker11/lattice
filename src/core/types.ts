// The data model. Four layers, kept apart:
//   1. content: study items and the curriculum (lexemes, constructions, units, input, probes),
//      shipped with the app and never changed by learning;
//   2. learner evidence: append-only observations and events, from cards, drills, input and Muse;
//   3. planning: the pinned daily packet and Muse's voice slots, derived deterministically;
//   4. activity delivery: the views and the Muse prompt, which only read the layers above.
// Mastery is never stored as a source of truth: it is recomputed from evidence (mastery.ts).

// ── Study items and flashcards (unchanged from Lattice, so IDs and history carry over) ──────

export type ItemKind = 'word' | 'sentence'
export type ItemStatus = 'new' | 'learning' | 'review' | 'mature' | 'suspended'

export interface Item {
  id: string
  kind: ItemKind
  lang: string
  /** Native script. */
  target: string
  rom: string
  en: string
  pos: string
  gloss: string
  notes: string
  hint: string
  group: string
  form: string
  source: string
  /** Study set that first introduced it. */
  setId: string
  /** tutor = from the tutor's material; draft = authored by AI from verified forms, awaiting a tutor check. */
  validation: Validation
  status: ItemStatus
  suspended: boolean
}

export type Direction = 'recognize' | 'produce'
export const DIRECTIONS: Direction[] = ['recognize', 'produce']
export type CardState = 'new' | 'learning' | 'review' | 'relearning'

export interface Card {
  id: string // `${itemId}:${direction}`
  itemId: string
  direction: Direction
  state: CardState
  due: string
  interval: number
  ease: number
  reps: number
  lapses: number
  step: number
  lastReview: string
}

export type Grade = 1 | 2 | 3 | 4
export const GRADE_LABELS: Record<Grade, string> = { 1: 'Again', 2: 'Hard', 3: 'Good', 4: 'Easy' }

export interface ReviewLog {
  id: string
  ts: string
  cardId: string
  itemId: string
  direction: Direction
  grade: Grade
  stateBefore: CardState
  intervalBefore: number
  intervalAfter: number
  ms: number
  /** srs = scheduled review; drill = practice that changed nothing; muse = spoken review credit. */
  mode: 'srs' | 'drill' | 'muse'
}

export interface DayRecord {
  date: string
  /** Shadowing reps toward the day's shadow task. */
  shadow: number
  listenSeconds: number
  /** Extra shadowing, outside the daily task: reps and seconds. Effort only; never evidence. */
  freeShadow?: number
  freeShadowSeconds?: number
  updated: string
}

export type Validation = 'tutor' | 'draft'

export type ContentItem = Pick<Item, 'id' | 'kind' | 'lang' | 'target' | 'rom' | 'en'> &
  Partial<Pick<Item, 'pos' | 'gloss' | 'notes' | 'hint' | 'group' | 'form' | 'source' | 'validation'>>

export interface ContentSet {
  set: { id: string; title: string; lang: string; date: string; notes?: string }
  items: ContentItem[]
}

// ── Curriculum content (content/curriculum/te/*.json) ───────────────────────────────────

export type Person = '1sg' | '1pl' | '2sg' | '2resp' | '3m' | '3f' | '3pl'
export type Tense = 'progressive' | 'past' | 'future'

export interface Form {
  rom: string
  te: string
  itemId?: string
}

/** A countable headword, a multiword chunk, or a grammatical morpheme (never counted as a word). */
export interface Lexeme {
  id: string
  kind: 'lexeme' | 'chunk' | 'morpheme'
  rom: string
  te: string
  gloss: string
  pos: string
  topic: string
  countable: boolean
  /** Familiar English loanword or name: usable, but not counted as Telugu vocabulary. */
  loanword?: boolean
  /** Inflected/case forms that belong to this headword (naaku → nenu). */
  forms: Form[]
  itemIds: string[]
  validation: Validation
}

/** One independently testable piece of a construction: e.g. progressive, I. */
export interface Cell {
  id: string
  constructionId: string
  label: string
  person?: Person
  tense?: Tense
  polarity: 'pos' | 'neg'
  /** The forms that realise it, per verb. */
  forms: (Form & { verb: string })[]
  note?: string
}

export type AtlasGrid = 'affirmative' | 'negative' | 'question' | 'case' | 'referent' | 'discourse'

export interface Construction {
  id: string
  title: string
  grid: AtlasGrid
  /** One line, shown on the rule card and to Muse. */
  rule: string
  explanation: string
  prerequisites: string[]
  cellIds: string[]
  contrasts: string[]
  validation: Validation
}

export interface ModelLine {
  id: string
  te: string
  rom: string
  en: string
  lexemeIds: string[]
  cellIds: string[]
  /** The flashcard item for it (corpus sentence, or an authored model sentence). */
  itemId: string
  validation: Validation
}

export type Skill = 'recognition' | 'production' | 'transfer' | 'interaction'
export type ProbeShape = 'translate' | 'transform' | 'answer' | 'listen' | 'meaning' | 'ask' | 'contrast'

/** A planned prompt: used by in-app drills and Muse checks. Holdouts are never shown while teaching. */
export interface Probe {
  id: string
  unitId: string
  targetIds: string[]
  skill: Skill
  shape: ProbeShape
  /** English instruction, e.g. "Tell me you're going to the office now." */
  prompt: string
  /** Telugu shown or spoken with the prompt (a sentence to transform, or a question to answer). */
  givenRom?: string
  givenTe?: string
  /** Accepted answers, romanized. For choice probes, the option texts. */
  expected: string[]
  expectedTe?: string
  options?: string[]
  answer?: number
  /** For typed answers: the verb must match exactly; required words must all appear; optional ones may. */
  check?: AnswerCheck
  /** English meaning of the expected answer (shown after answering). */
  en?: string
  novel: boolean
  tier: 'practice' | 'holdout'
  validation: Validation
}

export interface AnswerCheck {
  verb: string
  required: string[]
  optional: string[]
}

export interface DialogueLine {
  speaker: 'A' | 'B'
  te: string
  rom: string
  en: string
}

export interface InputQuestion {
  id: string
  prompt: string
  options: string[]
  answer: number
  kind: 'literal' | 'transfer'
  targetIds: string[]
}

export interface InputAsset {
  id: string
  unitId: string
  kind: 'micro' | 'cumulative' | 'recap'
  title: string
  /** English framing before the first listen. */
  context: string
  lines: DialogueLine[]
  lexemeIds: string[]
  cellIds: string[]
  questions: InputQuestion[]
  validation: Validation
  revision: number
}

export interface GateSpec {
  /** Mandatory cells: each needs its own independent success and no unresolved error. */
  cellIds: string[]
  recognition: { window: number; correct: number }
  production: { window: number; correct: number; shapes: number }
  transfer: { window: number; correct: number }
}

export interface Capability {
  id: string
  text: string
  /** Targets that must each have independent evidence of `skill`. */
  requires: string[]
  skill: Skill
}

export interface TeachCard {
  rule: string
  points: string[]
  table?: { columns: string[]; rows: { label: string; cells: string[] }[] }
  exampleIds: string[]
  contrast?: string
}

export interface Unit {
  id: string
  order: number
  code: string
  title: string
  mission: string
  goal: string
  prerequisites: string[]
  introduceLexemes: string[]
  /** Glossed and usable but not yet tested. */
  supportedLexemes: string[]
  introduceTargets: string[]
  reviewTargets: string[]
  teach: TeachCard | null
  modelIds: string[]
  /** Flashcards this unit starts (both directions each). */
  newItemIds: string[]
  /** Corpus sentences compatible with this unit (for shadowing and examples). */
  practicePool: string[]
  inputIds: string[]
  scenario: string
  gate: GateSpec | null
  probeIds: string[]
  capabilityIds: string[]
  optional: boolean
}

export interface ItemAnnotation {
  itemId: string
  lexemeIds: string[]
  cellIds: string[]
  role: 'vocab' | 'surface-form' | 'sentence' | 'chunk' | 'morpheme'
  person?: Person
  tense?: Tense
  polarity?: 'pos' | 'neg'
  speechAct?: 'statement' | 'negative' | 'question' | 'open-question'
}

export interface Curriculum {
  version: 1
  revision: string
  lang: string
  lexemes: Record<string, Lexeme>
  constructions: Record<string, Construction>
  cells: Record<string, Cell>
  units: Unit[]
  models: Record<string, ModelLine>
  probes: Record<string, Probe>
  inputs: Record<string, InputAsset>
  capabilities: Record<string, Capability>
  survivalIds: string[]
  annotations: Record<string, ItemAnnotation>
  /** Romanized word → Telugu script, every spelling verified against the tutor's sentences (or marked draft). */
  lexicon: Record<string, { te: string; validation: Validation }>
  /** Romanized surface form → the lexeme and cells it realises (for answer checking and annotation). */
  forms: Record<string, { lexemeId: string; cellIds: string[]; person?: Person; tense?: Tense; neg?: boolean; question?: boolean }>
  /** Alternatives to choose between in mixed practice (empty when the content has none). */
  contrasts: Record<string, ContrastSpec>
  /** Per practice probe: what it needs, what it asks for, and whether it names the answer's category. */
  practice: Record<string, ProbePracticeMeta>
}

// ── Interleaving: contrasts and mixed practice ───────────────────────────────────────────

/** One alternative of a contrast, by meaning (features of the sentence), not spelling. */
export interface ContrastMember {
  id: string
  label: string
  when: Record<string, string>
  /** Targets that must all be taught before this member can be mixed. */
  requires: string[]
}

export interface ContrastSpec {
  id: string
  dimension: string
  /** Plain words for the choice, e.g. "yesterday, now or tomorrow". */
  label: string
  members: ContrastMember[]
  /** Shown after an answer or while studying, never before a mixed prompt. */
  explanation: string
  priority: number
  /** Features held constant in a matched pair. */
  matchOn: string[]
  validation: Validation
}

export interface ProbePracticeMeta {
  /** Every taught target the prompt, given line and Telugu options use (all required). */
  requires: string[]
  /** Glossed words the unit supplies; never treated as known. */
  supportedLexemes?: string[]
  features: Record<string, string>
  /** Contrast id → the member this prompt asks for. */
  members: Record<string, string>
  /** Per option (aligned with `options`): contrast id → member, where the option's meaning is known. */
  optionMembers?: Record<string, string>[]
  /** cued: the prompt names the change (make it negative); uncued: meaning only; contextual: a situation or question. */
  selection: 'cued' | 'uncued' | 'contextual'
  /** Normalized sentence, for exposure and novelty. */
  signature: string
}

/** How a practice round was put together, recorded on each answer. */
export type PracticeContext = 'targeted' | 'contrast' | 'mixed' | 'review'

export interface ContrastObservation {
  contrastId: string
  expectedMemberId: string
  /** Absent when the answer doesn't show which alternative was meant (ambiguous, missing, unparseable). */
  observedMemberId?: string
  result: 'correct' | 'confused' | 'unknown'
  cue: ProbePracticeMeta['selection']
}

/** The day's mixing plan, pinned on the packet (time comes out of grammar practice, never added). */
export interface InterleavePlan {
  version: 1
  policyRevision: string
  contrastIds: string[]
  focusTargetIds: string[]
  seed: string
  minutes: number
  reason: string
}

// ── Learner evidence (append-only, union-merged by id) ──────────────────────────────────

export type Modality = 'text' | 'audio' | 'speech'
export type Outcome = 'correct' | 'partial' | 'incorrect' | 'unknown'
export type Assistance = 'none' | 'repeat' | 'rephrase' | 'choice' | 'cue' | 'model'
/** muse = from earlier Muse voice sessions (no longer produced); speak = the app's speaking sessions. */
export type EvidenceSource = 'card' | 'drill' | 'muse' | 'tutor' | 'self' | 'input' | 'speak'

export const ERROR_TAGS = [
  'lexeme_recall',
  'meaning',
  'person_agreement',
  'tense_aspect',
  'stem',
  'polarity',
  'case_marker',
  'question_formation',
  'perspective_shift',
  'register',
  'word_order_meaning',
  'pronunciation_uncertain',
  'asr_uncertain',
  'out_of_scope',
  'other',
] as const
export type ErrorTag = (typeof ERROR_TAGS)[number]

export interface Evidence {
  /** Stable: `${sessionId}:${observationId}:${targetId}` for Muse, similar for app activities. */
  id: string
  sessionId: string
  promptId: string
  targetId: string
  skill: Skill
  modality: Modality
  outcome: Outcome
  assistance: Assistance
  novel: boolean
  errorTags: string[]
  confidence: 'high' | 'low'
  at: string
  source: EvidenceSource
  /** planned = a probe fixed in advance; dynamic = made up during a conversation; self = self-graded. */
  /** planned: the app graded it. recall: you graded your own recall of a planned prompt in a drill (counts toward gates). self: flashcards and speaking, self-marked (never gates). */
  trust: 'planned' | 'dynamic' | 'self' | 'recall'
  /** The first scored attempt for this (session, prompt, target, skill); later ones are practice. */
  first: boolean
  /** Prompt shape (translate, transform, answer, listen…; conversation for Muse's own prompts). */
  shape?: string
  quote?: string
  /** One per answer (session, prompt, attempt): several target rows from one answer share it. */
  attemptId?: string
  /** How the round was put together (targeted, contrast, mixed, review). */
  ctx?: PracticeContext
  /** Contrast diagnostics for the answer, on one row per attempt only. */
  diag?: ContrastObservation[]
}

export type LearningEventType =
  | 'introduced'
  | 'unit-started'
  | 'repair-opened'
  | 'tutor-flag'
  | 'override'
  | 'listened'
  /** A speaking session finished (detail: JSON with its units and marks). */
  | 'spoke'
  | 'milestone'
  | 'correction'

export interface LearningEvent {
  id: string
  at: string
  type: LearningEventType
  targetId?: string
  unitId?: string
  detail?: string
  source: EvidenceSource | 'app'
  sessionId?: string
}

export interface ImportReceipt {
  sessionId: string
  digest: string
  importedAt: string
  evidenceIds: string[]
  stale: boolean
  problems: string[]
}

export interface SpokenCredit {
  /** `${cardId}@${cardRevision}`: one credit per due revision, ever. */
  key: string
  cardId: string
  cardRevision: string
  sessionId: string
  observationId: string
  grade: Grade
  status: 'pending' | 'applied' | 'declined' | 'skipped'
  reason: string
  at: string
}

// ── Planning ────────────────────────────────────────────────────────────────────────────

export interface Allocation {
  review: number
  grammar: number
  fresh: number
  input: number
  muse: number
  wrap: number
}

/** The day's pinned teaching scope. Work status is derived separately (workState in packet.ts). */
export interface Packet {
  version: 1
  packetId: string
  localDate: string
  revision: number
  primaryUnitId: string
  unitIds: string[]
  contentRevision: string
  budgetMinutes: number
  mode: 'full' | 'reduced' | 'maintenance'
  allocation: Allocation
  newItemIds: string[]
  teachTargetIds: string[]
  reviewTargetIds: string[]
  repairTargetIds: string[]
  dueCardIds: string[]
  inputIds: string[]
  /** 2–4 sentences to shadow today, from today's and earlier units (each is shown on its unit's Learn page). */
  shadowIds: string[]
  /** Everything Muse may teach today, across all slots. */
  teachingAuthorized: string[]
  reasons: string[]
  /**
   * A unit opened early today because the day's unit passed with time to spare (same-day
   * extension). Its IDs are also in the lists above; its work is optional and never makes the
   * day's own work look unfinished. Skipped, it simply becomes the next day's unit.
   */
  bonus?: { unitIds: string[]; teachTargetIds: string[]; newItemIds: string[]; inputIds: string[]; reason: string }
  /** Mixed practice planned for the day (absent on older plans and when mixing is off). */
  interleave?: InterleavePlan
  createdAt: string
  status: 'active' | 'superseded'
}

// ── Muse v3 voice sessions ──────────────────────────────────────────────────────────────

export type SessionKind = 'daily-guided' | 'flexible' | 'maintenance'
export type Band = 'B0' | 'B1' | 'B2' | 'B3' | 'B4'
export type Phase = 'warmup' | 'review' | 'repair' | 'teach' | 'input' | 'conversation' | 'check' | 'wrap'
export const PHASES: Phase[] = ['warmup', 'review', 'repair', 'teach', 'input', 'conversation', 'check', 'wrap']
export type VoiceMode = 'continue' | 'quick-review' | 'grammar-lab' | 'teach' | 'listening' | 'guided' | 'free-talk' | 'check'

export interface SessionTarget {
  id: string
  role: 'review' | 'teach' | 'repair' | 'supported'
  kind: 'lexeme' | 'chunk' | 'cell'
  rom: string
  te: string
  meaning: string
  models: string[]
}

export interface SessionProbe {
  id: string
  /** The curriculum probe this comes from. */
  ref: string
  targetKeys: string[]
  skill: Skill
  prompt: string
  givenRom?: string
  givenTe?: string
  expected: string[]
  novel: boolean
  phase: Phase
  shape: ProbeShape
}

export interface DueReviewProbe {
  objectiveId: string
  cardId: string
  cardRevision: string
  dueAt: string
  direction: Direction
  probeId: string
  prompt: string
  expected: string[]
  /** Headwords (word cards) or cells (sentence cards) this review is evidence for. */
  targetIds: string[]
}

export interface SessionRequest {
  lattice: 'speaking-request/3'
  sessionId: string
  packetId: string
  attempt: number
  sequence: number
  studyDate: string
  createdAt: string
  rulesVersion: 3
  contentRevision: string
  kind: SessionKind
  budget: { minutes: number; maxTurns: number; band: Band }
  mission: string
  scenario: string
  language: { target: 'te-IN'; register: string; respectfulDefault: boolean }
  targets: Record<string, SessionTarget>
  allowed: {
    words: { key: string; rom: string; te: string; meaning: string }[]
    survival: { rom: string; te: string; meaning: string }[]
    loanwords: string[]
    grammar: string[]
  }
  phases: Phase[]
  /** What to teach, frozen with the contract (null when teaching isn't allowed in this slot). */
  teaching: { rule: string; points: string[]; examples: { te: string; rom: string; en: string }[] } | null
  probes: SessionProbe[]
  input: { id: string; title: string; context: string; lines: { speaker: string; rom: string; te: string; en: string }[] } | null
  priorWeaknesses: { targetKey: string; note: string; quote?: string }[]
  assessment: { rubric: string[]; milestone: boolean }
  automation: {
    version: 1
    slotSequence: number
    snapshotRevision: string
    allowedModes: VoiceMode[]
    teachingAllowed: boolean
    dueReviews: DueReviewProbe[]
    authorizedTeachTargetIds: string[]
    priorSlots: { sessionId: string; responsePath: string }[]
  }
}

export interface Observation {
  id: string
  turn: number | null
  probeId: string
  targetKey: string
  skill: Skill
  modality: Modality
  outcome: Outcome
  assistance: Assistance
  novel: boolean
  confidence: 'high' | 'low'
  prompt: string
  quote: string
  expected: string
  errorTags: string[]
}

export interface RubricScore {
  score: number | null
  evidence: string
}

export interface SessionResponse {
  lattice: 'speaking-response/3'
  sessionId: string
  packetId: string
  attempt: number
  contractHash: string
  rulesVersion: 3
  status: 'empty' | 'final'
  completion: 'complete' | 'partial' | 'interrupted' | null
  endedAt: string | null
  minutes: number | null
  phasesCompleted: Phase[]
  observations: Observation[]
  introducedKeys: string[]
  candidateWords: { rom: string; te: string; en: string }[]
  untestedKeys: string[]
  rubric: Record<'task' | 'targets' | 'accuracy' | 'independence', RubricScore>
  summary: string
  nextTime: string
  issues: string[]
  automation: { modeUsed: VoiceMode | null; objectiveIdsAttempted: string[]; teachTargetIds: string[]; priorSessionIdsRead: string[] }
}

export type SlotStatus = 'preparing' | 'ready' | 'received' | 'needs_attention' | 'imported' | 'cancelled' | 'stale'

export interface VoiceSlot {
  sessionId: string
  packetId: string
  sequence: number
  kind: SessionKind
  studyDate: string
  createdAt: string
  folder: string
  promptPath: string
  responsePath: string
  status: SlotStatus
  contractHash: string
  request: SessionRequest
  published: { prompt: boolean; response: boolean }
  problems: string[]
  lastChecked: string
  importedAt: string
  /** Muse's result, once read (kept for continuity and the Speak page). */
  response: SessionResponse | null
  updated: string
}

export interface DiscoveryManifest {
  lattice: 'voice-discovery/1'
  revision: number
  packetId: string
  studyDate: string
  timeZone: string
  publishedAt: string
  snapshotRevision: string
  rules: string
  slots: {
    sessionId: string
    sequence: number
    kind: SessionKind
    studyDate: string
    promptPath: string
    responsePath: string
    status: SlotStatus
    teachingAllowed: boolean
  }[]
}

// ── Learner state (what the store persists and syncs) ───────────────────────────────────

export interface LearnerState {
  items: Record<string, Item>
  cards: Record<string, Card>
  log: ReviewLog[]
  days: Record<string, DayRecord>
  evidence: Record<string, Evidence>
  events: Record<string, LearningEvent>
  packets: Record<string, Packet>
  slots: Record<string, VoiceSlot>
  receipts: Record<string, ImportReceipt>
  credits: Record<string, SpokenCredit>
  /** Cards started outside the plan ("explore"): never required, never counted as plan work. */
  explore: string[]
}
