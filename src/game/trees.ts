// Sentence trees: one per cluster of sentences in a study set (the `group` column, e.g.
// "1 · Go · past" with its statement / negative / question / open question). Everything here is
// derived from Lattice cards; the only thing the game stores is each tree's peak stage, so a tree
// never shrinks (see docs/game/VERTICAL_SLICE.md, "Tree stage").

import { cardsFor, getState, introduce, type State } from '../lib/store'
import type { Card, Item } from '../lib/types'
import { getSave, notePeaks, updateSave } from './save'

const DAY = 86_400_000

export const STAGES = [
  'Mound',
  'Seed',
  'Sprout',
  'Seedling',
  'Sapling',
  'Young tree',
  'Tree',
  'Shade tree',
  'Flowering',
  'Fruiting',
  'Nesting',
  'Old tree',
  'Grand tree',
  'Elder tree',
] as const

/** Smallest card interval (days) needed for stages 3–11. Index = stage. */
const LIVE_DAYS: Record<number, number> = { 3: 1, 4: 3, 5: 7, 6: 14, 7: 21, 8: 35, 9: 60, 10: 90, 11: 150 }
const ELDER_DAYS = 300
/** A tree wilts (and a villager naps) when a card is this many days overdue. */
export const NEGLECT_DAYS = 2

export interface Tree {
  /** `${setId}::${group}`, stable across imports. */
  key: string
  setId: string
  group: string
  items: Item[]
  cards: Card[]
  planted: boolean
  /** Smallest interval across the tree's cards; cards still in learning count as 0. */
  liveDays: number
  /** Stage reached by the cards right now (0–13). */
  liveStage: number
  /** Any card overdue by NEGLECT_DAYS or more, or relearning after a lapse. */
  wilting: boolean
  /** How many of its cards are due now: the marker over the tree. */
  due: number
}

export const treeKey = (setId: string, group: string) => `${setId}::${group}`

/** Every sentence tree, in the order its sentences were added. Sentences without a group form one tree per set. */
export function buildTrees(s: State = getState(), now = Date.now(), spoken: ReadonlySet<string> = new Set()): Tree[] {
  const byKey = new Map<string, Item[]>()
  for (const item of Object.values(s.items)) {
    if (item.kind !== 'sentence' || item.suspended) continue
    const key = treeKey(item.firstSet, item.group)
    const list = byKey.get(key)
    if (list) list.push(item)
    else byKey.set(key, [item])
  }
  return [...byKey.entries()].map(([key, items]) => {
    const [setId, group] = [items[0].firstSet, items[0].group]
    const cards = items.flatMap((i) => cardsFor(i.id, s))
    return { key, setId, group, items, cards, ...cardFacts(cards, now, spoken.has(key)) }
  })
}

/** The derived facts about a tree's cards. `spoken`: its speaking quest has been passed (needed for Grand). */
export function cardFacts(cards: Card[], now: number, spoken: boolean) {
  const planted = cards.some((c) => c.state !== 'new')
  const liveDays = cards.length ? Math.min(...cards.map((c) => (c.state === 'review' || c.state === 'relearning' ? c.interval : 0))) : 0
  const due = cards.filter((c) => c.state !== 'new' && Date.parse(c.due) <= now).length
  const wilting = cards.some((c) => c.state === 'relearning' || (c.state !== 'new' && now - Date.parse(c.due) >= NEGLECT_DAYS * DAY))
  return { planted, liveDays, liveStage: liveStage(cards, liveDays, spoken), wilting, due }
}

export function liveStage(cards: Card[], liveDays: number, spoken: boolean): number {
  if (!cards.length || cards.every((c) => c.state === 'new')) return 0
  if (cards.some((c) => c.reps === 0)) return 1
  let stage = 2
  for (let st = 3; st <= 11; st++) if (liveDays >= LIVE_DAYS[st]) stage = st
  if (stage === 11 && spoken) stage = liveDays >= ELDER_DAYS ? 13 : 12
  return stage
}

/** The stage to show: the best ever reached (stored peak) or the live one, whichever is higher. */
export const shownStage = (tree: Tree, peaks: Record<string, number>) => Math.max(peaks[tree.key] ?? 0, tree.liveStage)

/** Distinct trees planted today, from the history log (planting writes "(planted: <key>)"). */
export function treesPlantedToday(s: State = getState(), now = Date.now()): number {
  const today = new Date(now).toDateString()
  const keys = new Set<string>()
  for (const h of s.history) {
    const m = h.detail.match(/\(planted: (.+)\)$/)
    if (m && new Date(h.ts).toDateString() === today) keys.add(m[1])
  }
  return keys.size
}

export type PlantResult = { ok: true } | { ok: false; reason: 'already-planted' | 'daily-limit' | 'unknown-tree' }

/** Plants a tree: its sentences' cards (both directions) start learning now. Limited to treesPerDay. */
export function plantTree(key: string, now = Date.now()): PlantResult {
  const s = getState()
  const tree = buildTrees(s, now).find((t) => t.key === key)
  if (!tree) return { ok: false, reason: 'unknown-tree' }
  if (tree.cards.every((c) => c.state !== 'new')) return { ok: false, reason: 'already-planted' }
  if (treesPlantedToday(s, now) >= s.settings.treesPerDay) return { ok: false, reason: 'daily-limit' }
  introduce(
    tree.items.map((i) => i.id),
    `planted: ${key}`,
    now,
  )
  return { ok: true }
}

/** Trees whose speaking quest was passed, from the game save's flags ("spoke:<tree key>"). */
export const spokenTrees = (flags: Record<string, string>) =>
  new Set(Object.keys(flags).filter((f) => f.startsWith('spoke:')).map((f) => f.slice('spoke:'.length)))

/** Trees with their shown stage, and the save's peaks raised to today's live stages. Call after reviews. */
export function recordPeaks(now = Date.now()) {
  const trees = buildTrees(getState(), now, spokenTrees(getSave().flags))
  updateSave((s) => notePeaks(s, Object.fromEntries(trees.map((t) => [t.key, t.liveStage]))))
  const peaks = getSave().peaks
  return trees.map((t) => ({ ...t, stage: shownStage(t, peaks) }))
}
