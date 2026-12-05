// The archipelago, derived from Lattice: a home island, and one island per study set.
// Everything the 3D scene shows comes from here; the scene never reads the store itself.

import { isDue } from '../lib/srs'
import { getState, type State } from '../lib/store'
import { knownWords, totemTier, villagersOf } from './ranks'
import { getSave } from './save'
import { buildTrees, shownStage, spokenTrees, STAGES } from './trees'

export const HOME = 'home'

/** Tree species the island can grow (world/flora.js SPECIES). */
const SPECIES = ['mango', 'neem', 'banyan', 'tamarind', 'jackfruit', 'palm'] as const

export interface IslandTree {
  key: string
  /** e.g. "1 · Go · past" */
  group: string
  species: string
  stage: number
  stageName: string
  planted: boolean
  wilting: boolean
  due: number
  sentences: number
}

export interface IslandModel {
  id: string
  kind: 'home' | 'lesson'
  title: string
  /** World generation seed (stable per island). */
  seed: number
  /** Hex radius of the island's map. */
  radius: number
  trees: IslandTree[]
  /** Villagers awake / napping (words being learned or known). */
  awake: number
  napping: number
  /** Words not yet sorted in the Market. */
  unsorted: number
  /** Due word cards: recognize (raid) and produce (Market). */
  raidDue: number
  marketDue: number
  /** The island file has a lesson book. */
  hasBook: boolean
  /** What has been built on this island's harbour (shown in the 3D). */
  builds: { pier: boolean; lighthouse: boolean }
  /** Known words on every island (the totem), and the totem tier. */
  known: number
  tier: number
}

export interface IslandSummary {
  id: string
  title: string
  due: number
}

const hash = (s: string) => {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619)
  return h >>> 0
}

/** Species from a tree's verb: "1 · Go · past" → the "Go" part. Same verb, same species. */
export function speciesFor(group: string, chosen?: Record<string, string>) {
  const parts = group.split('·').map((p) => p.trim())
  const verb = (parts.length >= 3 ? parts[1] : parts[0] || group).toLowerCase()
  const pick = chosen?.[verb]
  if (pick && (SPECIES as readonly string[]).includes(pick)) return pick
  return SPECIES[hash(verb) % (SPECIES.length - 1)]
}

/** The islands you can sail to: home first, then every study set in the order it was imported. */
export function listIslands(s: State = getState(), now = Date.now()): IslandSummary[] {
  const sets = Object.values(s.sets).sort((a, b) => a.imported.localeCompare(b.imported))
  const dueBySet = new Map<string, number>()
  for (const c of Object.values(s.cards)) {
    const item = s.items[c.itemId]
    if (!item || item.suspended || !isDue(c, now)) continue
    for (const id of item.sets.split(';').map((x) => x.trim()).filter(Boolean)) dueBySet.set(id, (dueBySet.get(id) ?? 0) + 1)
  }
  return [{ id: HOME, title: 'Home', due: 0 }, ...sets.map((set) => ({ id: set.id, title: s.islands[set.id]?.title ?? set.title, due: dueBySet.get(set.id) ?? 0 }))]
}

export function islandModel(id: string, s: State = getState(), now = Date.now()): IslandModel {
  const known = knownWords(s)
  const flags = getSave().flags
  const builds = { pier: !!flags[`built:dock:${id}`], lighthouse: id === HOME && !!flags['built:lighthouse'] }
  const base = { id, seed: hash(id) % 100000, known, tier: totemTier(known), unsorted: 0, raidDue: 0, marketDue: 0, builds, hasBook: !!s.islands[id]?.book?.length }
  if (id === HOME) {
    // Home's villagers are everyone you know, so the port town grows with the totem.
    return { ...base, kind: 'home', title: 'Home', radius: 6, trees: [], awake: known, napping: 0 }
  }
  const set = s.sets[id]
  const save = getSave()
  const trees = buildTrees(s, now, spokenTrees(save.flags))
    .filter((t) => t.setId === id)
    .map((t) => {
      const stage = shownStage(t, save.peaks)
      return {
        key: t.key,
        group: t.group,
        species: speciesFor(t.group, s.islands[id]?.species),
        stage,
        stageName: STAGES[stage],
        planted: t.planted,
        wilting: t.wilting,
        due: t.due,
        sentences: t.items.length,
      }
    })
  const villagers = villagersOf(id, s, now)
  let raidDue = 0
  let marketDue = 0
  for (const v of villagers) {
    const rec = s.cards[`${v.item.id}:recognize`]
    const pro = s.cards[`${v.item.id}:produce`]
    if (rec && isDue(rec, now)) raidDue++
    if (pro && isDue(pro, now)) marketDue++
  }
  return {
    ...base,
    kind: 'lesson',
    title: s.islands[id]?.title ?? set?.title ?? id,
    radius: Math.min(10, 6 + Math.ceil(trees.length / 12)),
    trees,
    awake: villagers.filter((v) => v.rank !== 'Unmet' && !v.napping).length,
    napping: villagers.filter((v) => v.napping).length,
    unsorted: villagers.filter((v) => v.rank === 'Unmet').length,
    raidDue,
    marketDue,
  }
}
