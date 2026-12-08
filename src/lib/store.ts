// Local-first store. Everything is cached in IndexedDB (idb.ts) so the app works
// offline and instantly; the Google Sheet (sheets.ts) is the durable copy that
// you and other agents share. Call initStore() once before rendering.

import { useSyncExternalStore } from 'react'
import { idbGet, idbSet } from './idb'
import { deriveStatus, newCard, schedule } from './srs'
import {
  DIRECTIONS,
  type AgentTask,
  type Card,
  type ContentSet,
  type Grade,
  type HistoryEvent,
  type IslandManifest,
  type Item,
  type NotebookPage,
  type QuestEvent,
  type ReviewLog,
  type DayRecord,
  type StudySet,
} from './types'

export interface Settings {
  /** New word cards a day (each word has two). */
  newPerDay: number
  /** New sentence cards a day (a sentence family is 4 sentences, 8 cards). */
  newSentencesPerDay: number
  /** The daily shadow set: how many sentences, and reps of each. */
  shadowSentences: number
  shadowReps: number
  /** Quest lines shown on Today (unfinished ones, in lesson order). */
  questsOnToday: number
  /** Sentence trees you can plant per day on the island. Each tree is its sentences' cards in both directions. */
  treesPerDay: number
  /** Show romanization on the front of Telugu → English cards. */
  showRomanOnFront: boolean
  /** Island cards: show the Telugu script next to the romanization. */
  showScript: boolean
  /** Island cards: play the audio when a Telugu side is shown. */
  autoplay: boolean
  /** The connected Lattice sheet (remembered so this browser skips the Drive lookup). */
  spreadsheetId: string
  spreadsheetTitle: string
  /** The Lattice folder in Drive that holds the sheet, Audio, Sets and Game. */
  driveFolderId: string
}

export interface State {
  items: Record<string, Item>
  cards: Record<string, Card>
  pages: NotebookPage[]
  sets: Record<string, StudySet>
  log: ReviewLog[]
  history: HistoryEvent[]
  /** Game quest log, append-only (see QuestEvent). */
  quests: QuestEvent[]
  /** Island files by study set id: lesson book, quest line, species, pictures (from the repo). */
  islands: Record<string, IslandManifest>
  /** Speaking tasks for the conversation agent (sheet tab "agent"). */
  agent: AgentTask[]
  /** The compact study log by date (sheet tab "days"). */
  days: Record<string, DayRecord>
  /** Today's shadowing reps per sentence, on this device only. */
  shadowReps: { date: string; reps: Record<string, number> }
  /** Reviews not yet appended to the sheet's log tab. */
  pendingLog: ReviewLog[]
  /** Local changes not yet written to the sheet. */
  dirty: boolean
  lastSync: string
  settings: Settings
}

/** Where the first versions of the app kept everything. Read once to migrate, then left alone as a fallback. */
const LEGACY_KEY = 'lattice:v1'
const IDB_KEY = 'state'

const DEFAULT_SETTINGS: Settings = {
  newPerDay: 10,
  newSentencesPerDay: 8,
  shadowSentences: 4,
  shadowReps: 3,
  questsOnToday: 2,
  treesPerDay: 6,
  showRomanOnFront: true,
  showScript: false,
  autoplay: true,
  spreadsheetId: '',
  spreadsheetTitle: '',
  driveFolderId: '',
}

export function emptyState(): State {
  return {
    items: {},
    cards: {},
    pages: [],
    sets: {},
    log: [],
    history: [],
    quests: [],
    islands: {},
    agent: [],
    days: {},
    shadowReps: { date: '', reps: {} },
    pendingLog: [],
    dirty: false,
    lastSync: '',
    settings: DEFAULT_SETTINGS,
  }
}

/** A saved state (any version) with fields added since filled in. */
export function fromSaved(saved: Partial<State> | undefined | null): State {
  const empty = emptyState()
  if (!saved) return empty
  const items = Object.fromEntries(Object.entries(saved.items ?? {}).map(([id, i]) => [id, withDefaults(i)]))
  return { ...empty, ...saved, items, quests: saved.quests ?? [], islands: saved.islands ?? {}, agent: saved.agent ?? [], days: saved.days ?? {}, shadowReps: saved.shadowReps ?? { date: '', reps: {} }, settings: { ...DEFAULT_SETTINGS, ...saved.settings } }
}

/** Fills fields added after an item was first stored. */
export function withDefaults(i: Partial<Item> & Pick<Item, 'id'>): Item {
  return {
    kind: 'word',
    lang: 'te',
    target: '',
    rom: '',
    en: '',
    pos: '',
    gloss: '',
    notes: '',
    forms: '',
    examples: '',
    source: '',
    tags: '',
    hint: '',
    pic: '',
    group: '',
    form: '',
    added: '',
    firstSet: '',
    sets: '',
    status: 'new',
    suspended: false,
    updated: '',
    ...i,
  }
}

let state = emptyState()
const listeners = new Set<() => void>()
/** False when IndexedDB can't be used (some private-browsing modes): fall back to localStorage. */
let idbOk = true

/**
 * Loads the saved state: IndexedDB first, else the old localStorage copy (migrated into
 * IndexedDB on the spot). Also asks the browser not to evict the data under storage pressure.
 */
export async function initStore(): Promise<void> {
  let saved: Partial<State> | undefined
  try {
    saved = await idbGet<State>(IDB_KEY)
  } catch (e) {
    console.warn('IndexedDB unavailable, using localStorage:', e)
    idbOk = false
  }
  let migrated = false
  if (!saved) {
    try {
      const raw = localStorage.getItem(LEGACY_KEY)
      if (raw) {
        saved = JSON.parse(raw) as State
        migrated = idbOk
      }
    } catch {
      /* unreadable legacy copy: start empty */
    }
  }
  state = fromSaved(saved)
  if (migrated) await persistNow()
  listeners.forEach((l) => l())
  void navigator.storage?.persist?.().catch(() => undefined)
}

let persistTimer: ReturnType<typeof setTimeout> | null = null

async function persistNow() {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = null
  if (idbOk) {
    try {
      await idbSet(IDB_KEY, state)
      return
    } catch (e) {
      console.warn('IndexedDB write failed, using localStorage:', e)
      idbOk = false
    }
  }
  try {
    localStorage.setItem(LEGACY_KEY, JSON.stringify(state))
  } catch (e) {
    console.error('Could not save locally:', e)
  }
}

/** Writes are coalesced (a review session changes state many times a minute). */
function schedulePersist() {
  if (persistTimer) return
  persistTimer = setTimeout(() => void persistNow(), 250)
}

/** Writes any pending change now. Called when the page is hidden or closed. */
export function flushStore() {
  if (persistTimer) void persistNow()
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushStore)
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flushStore())
}

function set_(next: State) {
  state = next
  schedulePersist()
  listeners.forEach((l) => l())
}

/** For tests: replace the whole state. */
export function _setState(next: State) {
  state = next
}

export const getState = () => state
export const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => listeners.delete(l)
}

export function useStore<T>(selector: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state))
}

// ── Helpers ─────────────────────────────────────────────────────────────────

export const nowIso = () => new Date().toISOString()

export function cardsFor(itemId: string, s: State = state): Card[] {
  return DIRECTIONS.map((d) => s.cards[`${itemId}:${d}`]).filter(Boolean)
}

/** Make sure every item has both cards and an up-to-date status. */
function normalize(items: Record<string, Item>, cards: Record<string, Card>) {
  for (const item of Object.values(items)) {
    for (const d of DIRECTIONS) {
      const id = `${item.id}:${d}`
      if (!cards[id]) cards[id] = newCard(item.id, d)
    }
    item.status = deriveStatus(item, cardsFor(item.id, { ...state, cards }))
  }
  for (const id of Object.keys(cards)) if (!items[cards[id].itemId]) delete cards[id]
}

// ── Mutations ───────────────────────────────────────────────────────────────

export function updateSettings(patch: Partial<Settings>) {
  set_({ ...state, settings: { ...state.settings, ...patch } })
}

/** One lesson from the repo: content/sets/<id>/set.json and its optional island.json. */
export interface ContentBundle {
  set: ContentSet
  island?: IslandManifest
}

const picKey = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

/**
 * Loads the lessons that ship with the app (content/sets in the repo) into the store. Content
 * always comes from the repo; your progress (cards, log, history, suspensions) is kept and
 * attached by item id. Called at every start.
 *
 * - An item's sets are every lesson it appears in, oldest first; history gets an "added" event
 *   for its first lesson and "revisited" for each later one, once.
 * - Items no longer in any lesson are dropped, unless you already have progress on them (then
 *   they stay, so nothing you studied disappears).
 */
export function applyContent(bundles: ContentBundle[]) {
  const ordered = [...bundles].sort((a, b) => a.set.set.date.localeCompare(b.set.set.date))
  const items: Record<string, Item> = {}
  const setsOf = new Map<string, string[]>()
  for (const { set, island } of ordered) {
    const pics = new Map(Object.entries(island?.pics ?? {}).map(([rom, pic]) => [picKey(rom), pic]))
    for (const c of set.items) {
      ;(setsOf.get(c.id) ?? setsOf.set(c.id, []).get(c.id)!).push(set.set.id)
      if (items[c.id]) continue
      const prev = state.items[c.id]
      items[c.id] = withDefaults({
        ...c,
        pic: c.pic || pics.get(picKey(c.rom)) || '',
        added: c.added || set.set.date.slice(0, 10),
        firstSet: set.set.id,
        status: prev?.status ?? 'new',
        suspended: prev?.suspended ?? false,
        updated: prev?.updated ?? '',
      })
    }
  }
  for (const [id, sets] of setsOf) items[id].sets = sets.join('; ')
  // Items with progress but no lesson any more stay, so nothing you studied disappears.
  for (const it of Object.values(state.items)) {
    if (items[it.id]) continue
    if (cardsFor(it.id).some((c) => c.state !== 'new')) items[it.id] = it
  }

  const history = [...state.history]
  const had = new Set(history.filter((h) => h.event !== 'status').map((h) => `${h.itemId}|${h.setId}`))
  const added = new Set(history.filter((h) => h.event === 'added').map((h) => h.itemId))
  let fresh = 0
  for (const { set } of ordered)
    for (const c of set.items) {
      if (had.has(`${c.id}|${set.set.id}`)) continue
      had.add(`${c.id}|${set.set.id}`)
      const first = !added.has(c.id)
      added.add(c.id)
      history.push({ ts: set.set.date, itemId: c.id, event: first ? 'added' : 'revisited', detail: '', setId: set.set.id, label: c.rom })
      fresh++
    }
  history.sort((a, b) => a.ts.localeCompare(b.ts))

  const sets: Record<string, StudySet> = {}
  for (const { set } of ordered) {
    const words = set.items.filter((i) => i.kind === 'word').length
    sets[set.set.id] = {
      id: set.set.id,
      title: set.set.title,
      lang: set.set.lang,
      imported: set.set.date,
      file: set.set.file ?? '',
      words,
      sentences: set.items.length - words,
      newItems: set.items.filter((i) => items[i.id]?.firstSet === set.set.id).length,
      notes: set.set.notes ?? '',
    }
  }
  const islands = Object.fromEntries(ordered.filter((b) => b.island).map((b) => [b.set.set.id, b.island!]))
  const pages = ordered.flatMap((b) => b.set.pages ?? [])

  const cards = { ...state.cards }
  const before = Object.keys(cards).length
  normalize(items, cards)
  set_({ ...state, items, cards, sets, islands, pages, history, dirty: state.dirty || fresh > 0 || Object.keys(cards).length !== before })
}

/** History rows for every item whose status changed between two snapshots. */
function statusEvents(before: Record<string, Item>, after: Record<string, Item>, ids: string[]): HistoryEvent[] {
  const ts = nowIso()
  return ids
    .filter((id) => before[id] && after[id] && before[id].status !== after[id].status)
    .map((id) => ({
      ts,
      itemId: id,
      event: 'status' as const,
      detail: `${before[id].status} → ${after[id].status}`,
      setId: '',
      label: after[id].rom,
    }))
}

export function setSuspended(itemId: string, suspended: boolean) {
  const items = { ...state.items, [itemId]: { ...state.items[itemId], suspended, updated: nowIso() } }
  const cards = { ...state.cards }
  normalize(items, cards)
  const history = [...state.history, ...statusEvents(state.items, items, [itemId])]
  set_({ ...state, items, cards, history, dirty: true })
}

export function answerCard(cardId: string, grade: Grade, ms: number): Card {
  const before = state.cards[cardId]
  const after = schedule(before, grade)
  const cards = { ...state.cards, [cardId]: after }
  const item = state.items[before.itemId]
  const items = {
    ...state.items,
    [item.id]: { ...item, status: deriveStatus(item, cardsFor(item.id, { ...state, cards })) },
  }
  const entry: ReviewLog = {
    ts: after.lastReview,
    cardId,
    itemId: before.itemId,
    direction: before.direction,
    grade,
    stateBefore: before.state,
    intervalBefore: before.interval,
    intervalAfter: after.interval,
    ms,
  }
  set_({
    ...state,
    items,
    cards,
    log: [...state.log, entry],
    history: [...state.history, ...statusEvents(state.items, items, [item.id])],
    pendingLog: [...state.pendingLog, entry],
    dirty: true,
  })
  return after
}

/**
 * Free practice (Market drills): logged with mode "drill" so the journey shows it, but the card
 * and its schedule are left exactly as they were.
 */
export function logDrill(cardId: string, grade: Grade, ms: number) {
  const card = state.cards[cardId]
  if (!card) return
  const entry: ReviewLog = {
    ts: nowIso(),
    cardId,
    itemId: card.itemId,
    direction: card.direction,
    grade,
    stateBefore: card.state,
    intervalBefore: card.interval,
    intervalAfter: card.interval,
    ms,
    mode: 'drill',
  }
  set_({ ...state, log: [...state.log, entry], pendingLog: [...state.pendingLog, entry], dirty: true })
}

/** Interval (days) a word gets when you mark it Known: past the 21-day mature line, back for a check in about a month. */
export const KNOWN_INTERVAL_DAYS = 30

/**
 * "I already know this": both cards jump to a ~30-day review interval, so the item counts as
 * Known (mature) at once and comes back for a real review in about a month. A failed review then
 * lapses it as usual. Never shortens a card that is already further out.
 */
export function markKnown(itemIds: string[], now = Date.now()) {
  const cards = { ...state.cards }
  const iso = new Date(now).toISOString()
  for (const id of itemIds) {
    if (!state.items[id]) continue
    for (const d of DIRECTIONS) {
      const c = cards[`${id}:${d}`] ?? newCard(id, d)
      if (c.state === 'review' && c.interval >= KNOWN_INTERVAL_DAYS) continue
      const interval = KNOWN_INTERVAL_DAYS + Math.round((Math.random() * 2 - 1) * 1.5)
      cards[c.id] = { ...c, state: 'review', step: 0, interval, due: new Date(now + interval * 86_400_000).toISOString(), lastReview: iso }
    }
  }
  commitCards(cards, itemIds, 'marked known')
}

/**
 * Starts learning items that are still new: their cards enter the learning steps, due now.
 * This is the only way new cards come in on the island: sorting a word as "Learn" in the
 * Market, or planting a sentence tree. `reason` is kept in history, e.g. "sorted: learn" or
 * "planted: <tree key>".
 */
export function introduce(itemIds: string[], reason: string, now = Date.now()) {
  const cards = { ...state.cards }
  const iso = new Date(now).toISOString()
  for (const id of itemIds) {
    if (!state.items[id]) continue
    for (const d of DIRECTIONS) {
      const c = cards[`${id}:${d}`] ?? newCard(id, d)
      if (c.state !== 'new') continue
      // lastReview marks the change so a sync keeps it (newest last_review wins).
      cards[c.id] = { ...c, state: 'learning', step: 0, due: iso, lastReview: iso }
    }
  }
  commitCards(cards, itemIds, reason)
}

/** Recomputes the statuses of `itemIds` from `cards` and records their status changes with `reason`. */
function commitCards(cards: Record<string, Card>, itemIds: string[], reason: string) {
  const items = { ...state.items }
  const ts = nowIso()
  for (const id of itemIds) {
    const item = items[id]
    if (item) items[id] = { ...item, status: deriveStatus(item, cardsFor(id, { ...state, cards })), updated: ts }
  }
  const events = statusEvents(state.items, items, itemIds).map((e) => ({ ...e, detail: `${e.detail} (${reason})` }))
  set_({ ...state, items, cards, history: [...state.history, ...events], dirty: true })
}

/** Adds a speaking task for the conversation agent (it picks it up from the sheet). */
export function addAgentTask(islandId: string, questId: string, request: unknown): AgentTask {
  const ts = nowIso()
  const task: AgentTask = { id: `t${Date.now().toString(36)}`, created: ts, islandId, questId, status: 'open', request: JSON.stringify(request), result: '', updated: ts }
  set_({ ...state, agent: [...state.agent, task], dirty: true })
  return task
}

/** Adds or replaces a speaking task by id (v2, src/lib/speaking.ts). */
export function putAgentTask(task: AgentTask) {
  const has = state.agent.some((t) => t.id === task.id)
  set_({ ...state, agent: has ? state.agent.map((t) => (t.id === task.id ? task : t)) : [...state.agent, task], dirty: true })
}

export function cancelAgentTask(id: string) {
  const ts = nowIso()
  set_({ ...state, agent: state.agent.map((t) => (t.id === id && t.status === 'open' ? { ...t, status: 'cancelled', updated: ts } : t)), dirty: true })
}

/** Appends to the quest log (synced to the sheet's quests tab). */
export function logQuest(islandId: string, questId: string, event: QuestEvent['event'], detail = '') {
  const entry: QuestEvent = { ts: nowIso(), islandId, questId, event, detail }
  set_({ ...state, quests: [...state.quests, entry], dirty: true })
}

/**
 * Takes in the merged result of a sheet sync: your progress only. Content comes from the repo
 * (applyContent); the only per-item thing the sheet carries back is suspension.
 */
export function applySync(patch: Pick<State, 'cards' | 'log' | 'history' | 'quests' | 'agent'> & { days?: Record<string, DayRecord> } & { suspended: Record<string, { suspended: boolean; updated: string }> }) {
  const items = { ...state.items }
  for (const [id, r] of Object.entries(patch.suspended)) {
    const it = items[id]
    if (it && r.updated > it.updated && it.suspended !== r.suspended) items[id] = { ...it, suspended: r.suspended, updated: r.updated }
  }
  const cards = { ...patch.cards }
  normalize(items, cards)
  set_({ ...state, items, cards, log: patch.log, history: patch.history, quests: patch.quests, agent: patch.agent, days: patch.days ?? state.days, pendingLog: [], dirty: false, lastSync: nowIso() })
}

/** Forgets this device's progress (the sheet keeps its copy). Lessons are reloaded from the repo by the caller. */
export function resetLocalData() {
  set_({ ...state, items: {}, cards: {}, pages: [], sets: {}, history: [], quests: [], islands: {}, agent: [], days: {}, shadowReps: { date: '', reps: {} }, log: [], pendingLog: [], dirty: false, lastSync: '' })
}

// ── Days: shadowing and the compact study log ──────────────────────────────

/** Local date key, YYYY-MM-DD. */
export function dateKey(t: number | string = Date.now()) {
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

const blankDay = (date: string): DayRecord => ({ date, shadow: 0, shadowSet: '', extraNew: 0, done: false, updated: '' })

/** Changes one day's record (created if missing). */
export function updateDay(date: string, patch: (d: DayRecord) => Partial<DayRecord>) {
  const d = state.days[date] ?? blankDay(date)
  set_({ ...state, days: { ...state.days, [date]: { ...d, ...patch(d), updated: nowIso() } }, dirty: true })
}

/** One shadowing rep of a sentence, today. */
export function addShadowRep(itemId: string, now = Date.now()) {
  const date = dateKey(now)
  const reps = state.shadowReps.date === date ? { ...state.shadowReps.reps } : {}
  reps[itemId] = (reps[itemId] ?? 0) + 1
  const d = state.days[date] ?? blankDay(date)
  set_({ ...state, shadowReps: { date, reps }, days: { ...state.days, [date]: { ...d, shadow: d.shadow + 1, updated: nowIso() } }, dirty: true })
}

// ── Derived stats ───────────────────────────────────────────────────────────

const dayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function todayStats(s: State = state) {
  const today = dayKey(nowIso())
  const todays = s.log.filter((l) => dayKey(l.ts) === today)
  const newToday = new Set(todays.filter((l) => l.stateBefore === 'new' && l.mode !== 'drill').map((l) => l.cardId)).size
  // Streak: consecutive days (ending today or yesterday) with at least one review.
  const days = new Set(s.log.map((l) => dayKey(l.ts)))
  let streak = 0
  const d = new Date()
  if (!days.has(dayKey(d.toISOString()))) d.setDate(d.getDate() - 1)
  while (days.has(dayKey(d.toISOString()))) {
    streak += 1
    d.setDate(d.getDate() - 1)
  }
  return { reviewsToday: todays.length, newToday, streak }
}
