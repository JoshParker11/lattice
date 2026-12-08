// The lessons that ship with the app: every content/sets/<id>/set.json (and island.json) in the
// repo, bundled at build time. Adding a lesson is a commit (see docs/CONTENT.md); Google Drive
// only keeps your progress.

import type { ContentSet, IslandManifest, QuestLine } from './types'
import type { ContentBundle } from './store'

const sets = import.meta.glob<ContentSet>('/content/sets/*/set.json', { eager: true, import: 'default' })
const islands = import.meta.glob<IslandManifest>('/content/sets/*/island.json', { eager: true, import: 'default' })
const questFiles = import.meta.glob<QuestLine>('/content/sets/*/quests.json', { eager: true, import: 'default' })

const dirOf = (path: string) => path.split('/').at(-2)!

export const CONTENT: ContentBundle[] = Object.entries(sets).map(([path, set]) => ({
  set,
  island: islands[path.replace(/set\.json$/, 'island.json')],
}))

export const contentDirs = () => Object.keys(sets).map(dirOf)

/** Quest lines by study set id (content/sets/<id>/quests.json). */
export const QUESTLINES: Record<string, QuestLine> = Object.fromEntries(
  Object.entries(questFiles).map(([path, line]) => [sets[path.replace(/quests\.json$/, 'set.json')]?.set.id ?? dirOf(path), line]),
)
