// Checks the repo's content (content/sets/*) for mistakes an app user would only meet later:
// duplicate ids, an island file for the wrong set, unknown quest kinds… Used by
// `npm run content -- check` and by the tests, so a broken lesson never deploys.

import { itemKey } from './identity'
import type { ContentSet, IslandManifest, QuestKind } from './types'

const QUEST_KINDS: QuestKind[] = ['book', 'sort', 'produce', 'raid', 'plant', 'grow', 'timber', 'build', 'puzzle', 'speak']
const SPECIES = ['mango', 'neem', 'banyan', 'tamarind', 'jackfruit', 'palm']
const PAGE_KINDS = ['title', 'text', 'morpheme', 'table', 'branches', 'try']

export function checkContent(sets: { dir: string; set: ContentSet; island?: IslandManifest }[]): string[] {
  const out: string[] = []
  const seen = new Map<string, string>() // id → itemKey, across sets
  for (const { dir, set, island } of sets) {
    const where = `content/sets/${dir}`
    if (set.set?.id !== dir) out.push(`${where}/set.json: set.id is "${set.set?.id}", the folder is "${dir}"`)
    if (!set.set?.title || !set.set?.date) out.push(`${where}/set.json: set needs a title and a date`)
    const ids = new Set<string>()
    for (const it of set.items ?? []) {
      if (!it.id || !it.kind || !it.lang || !(it.target || it.rom) || !it.en) out.push(`${where}: item ${it.id || it.rom} needs id, kind, lang, target or rom, and en`)
      if (ids.has(it.id)) out.push(`${where}: duplicate id ${it.id}`)
      ids.add(it.id)
      const key = itemKey(it.lang, it.kind, it.target, it.rom)
      const prev = seen.get(it.id)
      if (prev && prev !== key) out.push(`${where}: id ${it.id} is a different item in another set`)
      seen.set(it.id, key)
    }
    if (!island) continue
    if (island.setId !== dir) out.push(`${where}/island.json: setId is "${island.setId}", the folder is "${dir}"`)
    for (const [verb, sp] of Object.entries(island.species ?? {})) if (!SPECIES.includes(sp)) out.push(`${where}/island.json: species "${sp}" for ${verb} is not one of ${SPECIES.join(', ')}`)
    for (const p of island.book ?? []) if (!PAGE_KINDS.includes(p.kind)) out.push(`${where}/island.json: unknown book page kind "${p.kind}"`)
    const qids = new Set<string>()
    for (const q of island.quests ?? []) {
      if (!QUEST_KINDS.includes(q.kind)) out.push(`${where}/island.json: quest ${q.id} has unknown kind "${q.kind}"`)
      if (qids.has(q.id)) out.push(`${where}/island.json: duplicate quest id ${q.id}`)
      qids.add(q.id)
      if (q.kind === 'puzzle') for (const r of q.puzzle?.rounds ?? []) if (r.answer < 0 || r.answer >= r.options.length) out.push(`${where}/island.json: quest ${q.id} has an answer outside its options`)
    }
  }
  return out
}
