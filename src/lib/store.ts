// Local-first store. Everything is cached in localStorage so the app works
// offline and instantly; the Google Sheet (sheets.ts) is the durable copy that
// you and other agents share.

import { useSyncExternalStore } from 'react'
import { deriveStatus, newCard, schedule } from './srs'
import { DIRECTIONS, type Card, type Grade, type Item, type NotebookPage, type ReviewLog } from './types'

export interface Settings {
  /** New cards introduced per day (across both directions). */
  newPerDay: number
  /** Show romanization on the front of Telugu → English cards. */
  showRomanOnFront: boolean
  /** The connected Lattice sheet (remembered so this browser skips the Drive lookup). */
  spreadsheetId: string
  spreadsheetTitle: string
}

export interface State {
  items: Record<string, Item>
  cards: Record<string, Card>
  pages: NotebookPage[]
  log: ReviewLog[]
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
}

function load(): State {
  const empty: State = {
    items: {},
    cards: {},
    pages: [],
    log: [],
    pendingLog: [],
    dirty: false,
    lastSync: '',
    settings: DEFAULT_SETTINGS,
  }
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return empty
    const s = JSON.parse(raw) as State
    return { ...empty, ...s, settings: { ...DEFAULT_SETTINGS, ...s.settings } }
  } catch {
    return empty
  }
}

let state = load()
const listeners = new Set<() => void>()

function set(next: State) {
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
  set({ ...state, settings: { ...state.settings, ...patch } })
}

/** Add or update items (keeps SRS progress) and notebook pages. */
export function importContent(newItems: Item[], newPages: NotebookPage[]) {
  const items = { ...state.items }
  for (const it of newItems) {
    const prev = items[it.id]
    items[it.id] = prev ? { ...prev, ...it, suspended: prev.suspended, added: prev.added || it.added } : it
  }
  const cards = { ...state.cards }
  normalize(items, cards)
  const pages = new Map(state.pages.map((p) => [p.id, p]))
  for (const p of newPages) pages.set(p.id, p)
  set({ ...state, items, cards, pages: [...pages.values()], dirty: true })
}

export function setSuspended(itemId: string, suspended: boolean) {
  const items = { ...state.items, [itemId]: { ...state.items[itemId], suspended, updated: nowIso() } }
  const cards = { ...state.cards }
  normalize(items, cards)
  set({ ...state, items, cards, dirty: true })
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
  set({
    ...state,
    items,
    cards,
    log: [...state.log, entry],
    pendingLog: [...state.pendingLog, entry],
    dirty: true,
  })
  return after
}

/** Replace local content with the merged result of a sheet sync. */
export function applySync(patch: Pick<State, 'items' | 'cards' | 'pages' | 'log'>) {
  const items = { ...patch.items }
  const cards = { ...patch.cards }
  normalize(items, cards)
  set({ ...state, ...patch, items, cards, pendingLog: [], dirty: false, lastSync: nowIso() })
}

export function resetLocalData() {
  set({ ...state, items: {}, cards: {}, pages: [], log: [], pendingLog: [], dirty: false, lastSync: '' })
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
