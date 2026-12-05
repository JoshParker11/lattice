// Test helpers: a small lesson (2 words, one tree of 4 sentences) loaded the way the app loads
// repo content.

import { _setState, applyContent, emptyState, getState } from '../lib/store'
import type { Card, ContentItem, IslandManifest } from '../lib/types'

export const SET_ID = 'lesson-1'
export const GROUP = '1 · Go · past'

const item = (id: string, kind: ContentItem['kind'], rom: string, extra: Partial<ContentItem> = {}): ContentItem => ({ id, kind, lang: 'te', target: rom, rom, en: rom, ...extra })

export const LESSON_ITEMS: ContentItem[] = [
  item('w-nenu', 'word', 'nenu'),
  item('w-vellaanu', 'word', 'vellaanu'),
  ...['statement', 'negative', 'question', 'open-question'].map((form, i) => item(`s-${i}`, 'sentence', `sentence ${i}`, { group: GROUP, form })),
]

export const lessonBundle = (island?: Omit<IslandManifest, 'setId'>) => ({
  set: { set: { id: SET_ID, title: 'Lesson 1', lang: 'te', date: '2026-12-01T00:00:00.000Z' }, items: LESSON_ITEMS },
  island: island && { setId: SET_ID, ...island },
})

/** Fresh state with the test lesson loaded (optionally with an island file). */
export function loadLesson(island?: Omit<IslandManifest, 'setId'>) {
  _setState(emptyState())
  applyContent([lessonBundle(island)])
  return getState()
}

/** Overwrites some fields of a card in the store. */
export function patchCard(id: string, patch: Partial<Card>) {
  const s = getState()
  _setState({ ...s, cards: { ...s.cards, [id]: { ...s.cards[id], ...patch } } })
}

export const DAY = 86_400_000
