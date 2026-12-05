// Local-first store. Everything is cached in IndexedDB (idb.ts) so the app works
// offline and instantly; the Google Sheet (sheets.ts) is the durable copy that
// you and other agents share. Call initStore() once before rendering.

import { useSyncExternalStore } from 'react'
import { itemKey } from './identity'
import { idbGet, idbSet } from './idb'
import { deriveStatus, newCard, schedule } from './srs'
import {
  DIRECTIONS,
  type Card,
  type Grade,
  type HistoryEvent,
  type IslandManifest,
  type Item,
  type NotebookPage,
  type QuestEvent,
  type ReviewLog,
  type StudySet,
} from './types'

export interface Settings {
  /** New cards introduced per day by the classic Review page (retired with the old views in step 4). */
  newPerDay: number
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
  /** Island files by study set id: lesson book, quest line, species, pictures. */
  islands: Record<string, IslandManifest>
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
  newPerDay: 20,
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
  return { ...empty, ...saved, items, quests: saved.quests ?? [], islands: saved.islands ?? {}, settings: { ...DEFAULT_SETTINGS, ...saved.settings } }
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

const CONTENT_FIELDS = ['target', 'rom', 'en', 'pos', 'gloss', 'notes', 'forms', 'examples', 'source', 'tags', 'hint', 'group', 'form'] as const

const splitSets = (v: string) => v.split(';').map((x) => x.trim()).filter(Boolean)

export interface ImportOutcome {
  added: number
  revisited: number
}

/**
 * Brings in one study set. Items already in your library (same script text)
 * keep their id, progress and first-seen date; the set is appended to their
 * `sets` and their empty fields are filled in. Re-importing a set is a no-op
 * for history.
 */
export function importContent(set: StudySet, newItems: Item[], newPages: NotebookPage[]): ImportOutcome {
  const items = { ...state.items }
  const byKey = new Map(Object.values(items).map((i) => [itemKey(i.lang, i.kind, i.target, i.rom), i.id]))
  const history = [...state.history]
  const ts = nowIso()
  let added = 0
  let revisited = 0

  for (const incoming of newItems) {
    const key = itemKey(incoming.lang, incoming.kind, incoming.target, incoming.rom)
    const existingId = items[incoming.id] ? incoming.id : byKey.get(key)
    const prev = existingId ? items[existingId] : undefined
    if (!prev) {
      const it = { ...incoming, firstSet: set.id, sets: set.id, updated: ts }
      items[it.id] = it
      byKey.set(key, it.id)
      history.push({ ts, itemId: it.id, event: 'added', detail: '', setId: set.id, label: it.rom })
      added++
      continue
    }
    const sets = splitSets(prev.sets)
    const seenInThisSet = sets.includes(set.id)
    if (!seenInThisSet) {
      sets.push(set.id)
      history.push({ ts, itemId: prev.id, event: 'revisited', detail: '', setId: set.id, label: prev.rom })
      revisited++
    }
    // A later set only fills in blanks, so it can't clobber richer notes from
    // an earlier one. Re-importing the same set (a corrected file) updates it.
    const merged: Item = { ...prev }
    for (const k of CONTENT_FIELDS) {
      const v = incoming[k]
      if (v && (seenInThisSet || !prev[k])) merged[k] = v
    }
    merged.sets = sets.join('; ')
    merged.firstSet = prev.firstSet || set.id
    merged.added = prev.added || incoming.added
    merged.updated = ts
    items[prev.id] = merged
  }

  const cards = { ...state.cards }
  normalize(items, cards)
  const pages = new Map(state.pages.map((p) => [p.id, p]))
  for (const p of newPages) pages.set(p.id, p)
  const prevSet = state.sets[set.id]
  const sets = { ...state.sets, [set.id]: prevSet ? { ...set, imported: prevSet.imported, newItems: prevSet.newItems + added } : { ...set, newItems: added } }
  set_({ ...state, items, cards, pages: [...pages.values()], sets, history, dirty: true })
  return { added, revisited }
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

const picKey = (s: string) => s.toLowerCase().replace(/[^a-z]/g, '')

/**
 * Adds or replaces an island file. Its pictures are copied onto the set's matching words
 * (by romanization) so they sync with the items like any other field.
 */
export function saveIsland(m: IslandManifest) {
  const ts = nowIso()
  const items = { ...state.items }
  const pics = new Map(Object.entries(m.pics ?? {}).map(([rom, pic]) => [picKey(rom), pic]))
  if (pics.size)
    for (const it of Object.values(items)) {
      const pic = pics.get(picKey(it.rom))
      if (pic && it.pic !== pic && it.sets.split(';').some((x) => x.trim() === m.setId)) items[it.id] = { ...it, pic, updated: ts }
    }
  set_({ ...state, items, islands: { ...state.islands, [m.setId]: { ...m, updated: ts } }, dirty: true })
}

/** Appends to the quest log (synced to the sheet's quests tab). */
export function logQuest(islandId: string, questId: string, event: QuestEvent['event'], detail = '') {
  const entry: QuestEvent = { ts: nowIso(), islandId, questId, event, detail }
  set_({ ...state, quests: [...state.quests, entry], dirty: true })
}

/** Replace local content with the merged result of a sheet sync. */
export function applySync(patch: Pick<State, 'items' | 'cards' | 'pages' | 'log' | 'sets' | 'history' | 'quests' | 'islands'>) {
  const items = { ...patch.items }
  const cards = { ...patch.cards }
  normalize(items, cards)
  set_({ ...state, ...patch, items, cards, pendingLog: [], dirty: false, lastSync: nowIso() })
}

export function resetLocalData() {
  set_({ ...state, items: {}, cards: {}, pages: [], sets: {}, history: [], quests: [], islands: {}, log: [], pendingLog: [], dirty: false, lastSync: '' })
}

// ── Derived stats (the hook for the future gamified layer) ──────────────────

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
