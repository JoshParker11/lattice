// Word cards as reps: the due-card queue (shared with Review) and cards dressed as practice
// questions, so new and due words come up inside practice rounds.

import { heldBack } from '../core/curriculum'
import { CURRICULUM } from '../core/content'
import { isFlashcardItem } from '../core/packet'
import { isDue, orderQueue } from '../core/srs'
import type { Probe } from '../core/types'
import { getState, today } from '../state/store'

export type Dir = 'both' | 'recognize' | 'produce'

/** Due cards, shuffled, with a word's two sides kept apart (see orderQueue). */
export function dueQueue(dir: Dir, only?: Set<string>): string[] {
  const s = getState()
  const now = Date.now()
  const held = heldBack(CURRICULUM, Object.values(s.packets), s.explore)
  const ids = Object.values(s.cards)
    .filter((c) => isDue(c, now) && !s.items[c.itemId]?.suspended && !held(c.itemId) && isFlashcardItem(CURRICULUM, s, c.itemId) && (dir === 'both' || c.direction === dir) && (!only || only.has(c.itemId)))
    .map((c) => c.id)
  return orderQueue(ids, `${today(now)}|${dir}|${only ? 'new' : 'all'}`)
}

export const CARD_PREFIX = 'card:'

/** A practice question for a word card: English → say it, or Telugu → what it means. */
export interface CardProbe extends Probe {
  card: { id: string; direction: 'recognize' | 'produce' }
}

export function cardProbe(cardId: string): CardProbe | undefined {
  const s = getState()
  const c = s.cards[cardId]
  const it = c && s.items[c.itemId]
  if (!c || !it) return undefined
  const recognize = c.direction === 'recognize'
  return {
    id: `${CARD_PREFIX}${cardId}`, unitId: '', targetIds: [], skill: recognize ? 'recognition' : 'production', shape: 'meaning',
    prompt: recognize ? 'What does it mean?' : `Say it in Telugu: “${it.en}”`,
    ...(recognize && { givenRom: it.rom, givenTe: it.target }),
    expected: [it.rom], expectedTe: it.target, en: it.en, novel: false, tier: 'practice', validation: it.validation,
    card: { id: cardId, direction: c.direction },
  }
}

export const isCard = (p: Probe | undefined): p is CardProbe => !!p && 'card' in p

/** Any queue id back to its question: a curriculum prompt or a word card. */
export const probeOf = (id: string): Probe | undefined => (id.startsWith(CARD_PREFIX) ? cardProbe(id.slice(CARD_PREFIX.length)) : CURRICULUM.probes[id])

/** Word cards spread through a round: one after every `every` questions, the rest at the end. */
export function withCards(probes: Probe[], cards: Probe[], every = 2): Probe[] {
  const out: Probe[] = []
  const rest = [...cards]
  probes.forEach((p, k) => {
    out.push(p)
    if ((k + 1) % every === 0 && rest.length) out.push(rest.shift()!)
  })
  return [...out, ...rest]
}
