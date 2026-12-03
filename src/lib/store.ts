// Local-first store. Everything is cached in localStorage so the app works
// offline and instantly; the Google Sheet (sheets.ts) is the durable copy that
// you and other agents share.

import { useSyncExternalStore } from 'react'
import { itemKey } from './identity'
import { deriveStatus, newCard, schedule } from './srs'
import {
  DIRECTIONS,
  type Card,
  type Grade,
  type HistoryEvent,
  type Item,
  type NotebookPage,
  type ReviewLog,
  type StudySet,
} from './types'

export interface Settings {
  /** New cards introduced per day (across both directions). */
  newPerDay: number
  /** Show romanization on the front of Telugu → English cards. */
  showRomanOnFront: boolean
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
  /** Reviews not yet appended to the sheet's log tab. */
  pendingLog: ReviewLog[]
  /** Local changes not yet written to the sheet. */
  dirty: boolean
  lastSync: string
  settings: Settings
}

const KEY = 'lattice:v1'

const DEFAULT_SETTINGS: Settings = {
  newPerDay: 20,
  showRomanOnFront: true,
  spreadsheetId: '',
  spreadsheetTitle: '',
  driveFolderId: '',
}

function load(): State {
  const empty: State = {
    items: {},
    cards: {},
    pages: [],
    sets: {},
    log: [],
    history: [],
    pendingLog: [],
    dirty: false,
    lastSync: '',
    settings: DEFAULT_SETTINGS,
  }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty
    const s = JSON.parse(raw) as State
    const items = Object.fromEntries(Object.entries(s.items ?? {}).map(([id, i]) => [id, withDefaults(i)]))
    return { ...empty, ...s, items, settings: { ...DEFAULT_SETTINGS, ...s.settings } }
  } catch {
    return empty
  }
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

let state = load()
const listeners = new Set<() => void>()

function set_(next: State) {
  state = next
  localStorage.setItem(KEY, JSON.stringify(state))
  listeners.forEach((l) => l())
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

/** Replace local content with the merged result of a sheet sync. */
export function applySync(patch: Pick<State, 'items' | 'cards' | 'pages' | 'log' | 'sets' | 'history'>) {
  const items = { ...patch.items }
  const cards = { ...patch.cards }
  normalize(items, cards)
  set_({ ...state, ...patch, items, cards, pendingLog: [], dirty: false, lastSync: nowIso() })
}

export function resetLocalData() {
  set_({ ...state, items: {}, cards: {}, pages: [], sets: {}, history: [], log: [], pendingLog: [], dirty: false, lastSync: '' })
}

// ── Derived stats (the hook for the future gamified layer) ──────────────────

const dayKey = (iso: string) => {
  const d = new Date(iso)
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`
}

export function todayStats(s: State = state) {
  const today = dayKey(nowIso())
  const todays = s.log.filter((l) => dayKey(l.ts) === today)
  const newToday = new Set(todays.filter((l) => l.stateBefore === 'new').map((l) => l.cardId)).size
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
