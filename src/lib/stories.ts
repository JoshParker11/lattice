// The prompt for writing a new graded story: STORY_RULES.md, the level and topic, and your word
// lists (known, learning, in the lessons but not started), so the story stays comprehensible.

import RULES from '/content/input/STORY_RULES.md?raw'
import type { State } from './store'
import type { Item } from './types'

export { RULES as STORY_RULES }

export interface StoryAsk {
  level: number
  /** What it's about, in your words; blank = the writer picks an everyday scene. */
  topic: string
  /** Words you'd like it to bring in (romanized or Telugu), counted as its new words. */
  include: string
  /** Ids already in your library, so the new one gets a fresh id. */
  existing: string[]
  date: string
}

/** A level to start from, by how many words you know. */
export function suggestLevel(known: number): number {
  return known < 150 ? 1 : known < 400 ? 2 : known < 1000 ? 3 : 4
}

const line = (it: Item) => `${it.target} | ${it.rom} | ${it.en}`

export function wordLists(s: State) {
  const words = Object.values(s.items).filter((it) => it.lang === 'te' && it.kind === 'word' && it.status !== 'suspended')
  const byAdded = (a: Item, b: Item) => a.added.localeCompare(b.added) || a.rom.localeCompare(b.rom)
  return {
    known: words.filter((it) => it.status === 'review' || it.status === 'mature').sort(byAdded),
    learning: words.filter((it) => it.status === 'learning').sort(byAdded),
    notStarted: words.filter((it) => it.status === 'new').sort(byAdded),
  }
}

export function storyPrompt(s: State, ask: StoryAsk): string {
  const { known, learning, notStarted } = wordLists(s)
  const list = (xs: Item[]) => (xs.length ? xs.map(line).join('\n') : '(none yet)')
  return `Write one graded Telugu story for my Lattice app, following the rules below. Reply with the story's JSON only.

## This story

- Level: ${ask.level}
- Topic: ${ask.topic.trim() || 'your choice: an everyday scene with a little plot and some dialogue'}
${ask.include.trim() ? `- Bring in these words (they count as its new words; use each at least 3 times): ${ask.include.trim()}\n` : ''}- Date: ${ask.date}
- Ids already taken: ${ask.existing.join(', ') || '(none)'}

## My words

Each line: Telugu | romanized | meaning. Known and learning words are "familiar"; everything else is new.

### Known (${known.length})
${list(known)}

### Learning (${learning.length})
${list(learning)}

### In my lessons, not started yet (${notStarted.length}): prefer these when you need a new word
${list(notStarted)}

---

${RULES}`
}
