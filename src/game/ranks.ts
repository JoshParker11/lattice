// Villagers: every word in a study set is a villager on its island, ranked by how long you have
// shown you can remember it (the shorter interval of its two cards). Known = Lattice "mature"
// (both cards at 21+ days), which marking a word Known reaches at once.

import { MATURE_DAYS } from '../lib/srs'
import { cardsFor, getState, type State } from '../lib/store'
import type { Item } from '../lib/types'
import { NEGLECT_DAYS } from './trees'

const DAY = 86_400_000

export const RANKS = ['Unmet', 'Newcomer', 'Settled', 'Worker', 'Known'] as const
export type Rank = (typeof RANKS)[number]

export interface Villager {
  item: Item
  rank: Rank
  /** A card is overdue by NEGLECT_DAYS or more: the villager sleeps until you review it. */
  napping: boolean
}

export function villager(item: Item, s: State = getState(), now = Date.now()): Villager {
  const cards = cardsFor(item.id, s)
  const napping = cards.some((c) => c.state !== 'new' && now - Date.parse(c.due) >= NEGLECT_DAYS * DAY)
  if (!cards.length || cards.every((c) => c.state === 'new')) return { item, rank: 'Unmet', napping: false }
  const min = Math.min(...cards.map((c) => (c.state === 'review' || c.state === 'relearning' ? c.interval : 0)))
  const rank: Rank = cards.every((c) => c.state === 'review' && c.interval >= MATURE_DAYS) ? 'Known' : min >= 7 ? 'Worker' : min >= 1 ? 'Settled' : 'Newcomer'
  return { item, rank, napping }
}

/** Villagers of one island (study set), words only. */
export function villagersOf(setId: string, s: State = getState(), now = Date.now()): Villager[] {
  return Object.values(s.items)
    .filter((i) => i.kind === 'word' && !i.suspended && i.sets.split(';').some((x) => x.trim() === setId))
    .map((i) => villager(i, s, now))
}

/** The totem's number: Known words across every island. */
export const knownWords = (s: State = getState()) =>
  Object.values(s.items).filter((i) => i.kind === 'word' && !i.suspended && i.status === 'mature').length

/** Totem tiers (Known words). Front-loaded so the first ones come in the first days. */
export const TOTEM_TIERS = [25, 50, 100, 250, 500, 1000, 2000, 4000, 7000, 10000] as const
export const totemTier = (known: number) => TOTEM_TIERS.filter((t) => known >= t).length
