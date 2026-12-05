// The lessons that ship with the app: every content/sets/<id>/set.json (and island.json) in the
// repo, bundled at build time. Adding a lesson is a commit (see docs/CONTENT.md); Google Drive
// only keeps your progress.

import type { ContentSet, IslandManifest } from './types'
import type { ContentBundle } from './store'

const sets = import.meta.glob<ContentSet>('/content/sets/*/set.json', { eager: true, import: 'default' })
const islands = import.meta.glob<IslandManifest>('/content/sets/*/island.json', { eager: true, import: 'default' })

const dirOf = (path: string) => path.split('/').at(-2)!

export const CONTENT: ContentBundle[] = Object.entries(sets).map(([path, set]) => ({
  set,
  island: islands[path.replace(/set\.json$/, 'island.json')],
}))

export const contentDirs = () => Object.keys(sets).map(dirOf)
