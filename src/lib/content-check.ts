// Checks the repo's content (content/sets/*) for mistakes an app user would only meet later:
// duplicate ids, an island file for the wrong set, unknown quest kinds… Used by
// `npm run content -- check` and by the tests, so a broken lesson never deploys.

import { itemKey } from './identity'
import { storyProblems, type StoryFile } from './reader'
import type { ContentSet, IslandManifest, QuestKind, QuestLine, SpeakingFile } from './types'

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

const CRITERIA = ['task', 'targets', 'accuracy', 'independence', 'pronunciation']
const SPEAK_KINDS = ['roleplay', 'retell', 'describe', 'interview', 'drill-talk', 'free']

/** Quest steps that speak name a template that exists, and the templates make sense. */
export function checkSpeaking(sets: { dir: string; quests?: QuestLine; speaking?: SpeakingFile }[]): string[] {
  const out: string[] = []
  for (const { dir, quests, speaking } of sets) {
    const where = `content/sets/${dir}`
    const ids = new Set<string>()
    for (const t of speaking?.tasks ?? []) {
      const at = `${where}/speaking.json: task ${t.id}`
      if (!t.id || ids.has(t.id)) out.push(`${at}: missing or duplicate id`)
      ids.add(t.id)
      if (!SPEAK_KINDS.includes(t.kind)) out.push(`${at}: unknown kind "${t.kind}"`)
      if (!t.title || !t.goal || !t.scenario || !t.flow?.length || !t.targets?.forms?.length) out.push(`${at}: needs title, goal, scenario, flow and targets.forms`)
      for (const c of t.rubric?.criteria ?? []) if (!CRITERIA.includes(c)) out.push(`${at}: unknown criterion "${c}"`)
      const n = (t.rubric?.criteria?.length ?? 0) + (t.rubric?.extra?.length ?? 0)
      if (!n) out.push(`${at}: rubric has no criteria`)
      if (!(t.rubric?.pass?.total <= n * 3)) out.push(`${at}: pass total ${t.rubric?.pass?.total} is more than the ${n * 3} possible`)
      if (t.rubric?.fairWinds && t.rubric.fairWinds.total < t.rubric.pass.total) out.push(`${at}: fairWinds is below the pass bar`)
      for (const step of t.targets?.words?.steps ?? [])
        if (!quests?.steps.some((x) => x.id === step && x.pool?.ids)) out.push(`${at}: targets.words.steps names "${step}", which is not a quest step with a pool of ids`)
      for (const part of t.parts ?? []) if (!quests?.source?.parts.some((p) => p.title === part)) out.push(`${at}: part "${part}" is not in quests.json source.parts`)
    }
    for (const st of quests?.steps ?? []) if (st.speak && !ids.has(st.speak)) out.push(`${where}/quests.json: step ${st.id} speaks "${st.speak}", which isn't in speaking.json`)
  }
  return out
}

/** Stories in content/input: each well formed, its id matching its file name, no id used twice. */
export function checkStories(files: { file: string; story: StoryFile }[]): string[] {
  const out: string[] = []
  const seen = new Set<string>()
  for (const { file, story } of files) {
    const name = file.split('/').pop()!.replace(/\.story\.json$/, '')
    for (const p of storyProblems(story)) out.push(`content/input/${name}.story.json: ${p}`)
    if (story.id !== name) out.push(`content/input/${name}.story.json: id is "${story.id}" but the file is named "${name}"`)
    if (seen.has(story.id)) out.push(`content/input: two stories with id "${story.id}"`)
    seen.add(story.id)
  }
  return out
}
