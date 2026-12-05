// Test helpers: a small study set (2 words, one tree of 4 sentences) loaded into the store.

import { _setState, emptyState, getState, importContent, withDefaults } from '../lib/store'
import type { Card, Item, StudySet } from '../lib/types'

export const SET_ID = 'lesson-1'
export const GROUP = '1 · Go · past'

const item = (id: string, kind: Item['kind'], rom: string, extra: Partial<Item> = {}) =>
  withDefaults({ id, kind, lang: 'te', target: rom, rom, en: rom, added: '2026-12-01', ...extra })

export function loadLesson() {
  _setState(emptyState())
  const set: StudySet = { id: SET_ID, title: 'Lesson 1', lang: 'te', imported: '2026-12-01T00:00:00Z', file: 'l1.xlsx', words: 2, sentences: 4, newItems: 0, notes: '' }
  importContent(
    set,
    [
      item('w-nenu', 'word', 'nenu'),
      item('w-vellaanu', 'word', 'vellaanu'),
      ...['statement', 'negative', 'question', 'open-question'].map((form, i) => item(`s-${i}`, 'sentence', `sentence ${i}`, { group: GROUP, form })),
    ],
    [],
  )
  return getState()
}

/** Overwrites some fields of a card in the store. */
export function patchCard(id: string, patch: Partial<Card>) {
  const s = getState()
  _setState({ ...s, cards: { ...s.cards, [id]: { ...s.cards[id], ...patch } } })
}

export const DAY = 86_400_000
