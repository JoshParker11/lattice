// The lessons that ship with the app: every content/sets/<id>/set.json (and island.json) in the
// repo, bundled at build time. Adding a lesson is a commit (see docs/CONTENT.md); Google Drive
// only keeps your progress.

import type { ContentSet, IslandManifest, QuestLine, SpeakingFile, SpeakTemplate } from './types'
import type { ContentBundle } from './store'

const sets = import.meta.glob<ContentSet>('/content/sets/*/set.json', { eager: true, import: 'default' })
const islands = import.meta.glob<IslandManifest>('/content/sets/*/island.json', { eager: true, import: 'default' })
const speakFiles = import.meta.glob<SpeakingFile>('/content/sets/*/speaking.json', { eager: true, import: 'default' })
const questFiles = import.meta.glob<QuestLine>('/content/sets/*/quests.json', { eager: true, import: 'default' })

const dirOf = (path: string) => path.split('/').at(-2)!

export const CONTENT: ContentBundle[] = Object.entries(sets).map(([path, set]) => ({
  set,
  island: islands[path.replace(/set\.json$/, 'island.json')],
}))

export const contentDirs = () => Object.keys(sets).map(dirOf)

/** Quest lines by study set id (content/sets/<id>/quests.json), in lesson date order. */
export const QUESTLINES: Record<string, QuestLine> = Object.fromEntries(
  Object.entries(questFiles)
    .map(([path, line]) => ({ set: sets[path.replace(/quests\.json$/, 'set.json')]?.set, path, line }))
    .sort((a, b) => (a.set?.date ?? '').localeCompare(b.set?.date ?? ''))
    .map(({ set, path, line }) => [set?.id ?? dirOf(path), line]),
)

/** Speaking task templates by study set id, then task id (content/sets/<id>/speaking.json). */
export const SPEAKING: Record<string, Record<string, SpeakTemplate>> = Object.fromEntries(
  Object.entries(speakFiles).map(([path, f]) => [
    sets[path.replace(/speaking\.json$/, 'set.json')]?.set?.id ?? dirOf(path),
    Object.fromEntries((f.tasks ?? []).map((t) => [t.id, t])),
  ]),
)

export const speakTemplate = (setId: string, taskId: string): SpeakTemplate | undefined => SPEAKING[setId]?.[taskId]

export { default as RULES_MD } from '/content/speaking/RULES.md?raw'
