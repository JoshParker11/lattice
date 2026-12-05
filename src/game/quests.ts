// Quests: each island's quest line (from its island file, or the default line), how far along
// each quest is, and the quest log. Progress is measured from Lattice data and the game save;
// only one-off actions (reading the book, clearing a raid, a puzzle, a speaking session, a
// building) are stored, as flags in the save.
//
// Flags (game save): book:<set> · raid:<set> · built:dock:<set> · built:lighthouse
//   puzzle:<set>:<quest> · spoke:<set>:<quest> · quest:<set>:<quest> (completion logged)
//   started:<set>:<quest> (start logged)

import { getState, logQuest, type State } from '../lib/store'
import type { QuestDef } from '../lib/types'
import type { IslandModel } from './islands'
import { agentPassed } from './agent'
import { villagersOf } from './ranks'
import { getSave, setFlag, updateSave, type GameSave } from './save'
import { STAGES } from './trees'

export const DOCK_COST = 60
export const LIGHTHOUSE_COST = 40

/** The quest line for islands without an island file (or whose file has no quests). */
export function defaultQuests(hasBook: boolean): QuestDef[] {
  return [
    ...(hasBook ? [{ id: 'read-book', kind: 'book' as const, title: 'Read the lesson book', text: "Open the teacher's house and read the lesson to the end." }] : []),
    { id: 'sort', kind: 'sort', title: 'Open the market', text: 'Sort every new word: the ones you know, and the ones to learn.' },
    { id: 'say-words', kind: 'produce', title: 'Say each word', text: 'Say every word you chose to learn in Telugu, from English, once.' },
    { id: 'first-raid', kind: 'raid', title: 'Repel the first raid', text: 'Clear the shore once.' },
    { id: 'plant', kind: 'plant', title: 'Plant the grove', text: 'Plant every sentence tree.' },
    { id: 'timber', kind: 'timber', title: 'Gather timber', text: 'Shadow at the lumber camp.', n: DOCK_COST },
    { id: 'dock', kind: 'build', title: 'Repair the dock', text: 'Spend timber on the harbour.', build: 'dock', cost: DOCK_COST },
    { id: 'grow', kind: 'grow', title: 'Grow the grove', text: 'Every tree at Sapling or higher.', n: 4 },
    { id: 'speak', kind: 'speak', title: 'Speak with your tutor', text: 'Use what you learned here in a real conversation.' },
  ]
}

export function questsFor(setId: string, s: State = getState()): QuestDef[] {
  const m = s.islands[setId]
  return m?.quests?.length ? m.quests : defaultQuests(!!m?.book?.length)
}

export interface QuestStatus {
  def: QuestDef
  done: boolean
  have: number
  need: number
  /** e.g. "12 of 93 words sorted" */
  label: string
}

const earned = (save: GameSave) => Object.values(save.ledger).reduce((n, e) => (e.amount > 0 ? n + e.amount : n), 0)

export function questStatus(def: QuestDef, setId: string, model: IslandModel, s: State = getState(), save: GameSave = getSave()): QuestStatus {
  const flag = (f: string) => !!save.flags[f]
  const one = (done: boolean, label: string): QuestStatus => ({ def, done, have: done ? 1 : 0, need: 1, label })
  const count = (have: number, need: number, what: string): QuestStatus => ({ def, done: need > 0 && have >= need, have: Math.min(have, need), need, label: `${Math.min(have, need)} of ${need} ${what}` })
  switch (def.kind) {
    case 'book':
      return one(flag(`book:${setId}`), flag(`book:${setId}`) ? 'read' : 'not read yet')
    case 'sort': {
      const vs = villagersOf(setId, s)
      return count(vs.filter((v) => v.rank !== 'Unmet').length, vs.length, 'words sorted')
    }
    case 'produce': {
      // Words sorted as "Learn" on this island, each said correctly (Good or Easy) from English once.
      const ids = new Set(villagersOf(setId, s).map((v) => v.item.id))
      const learn = new Set(s.history.filter((h) => ids.has(h.itemId) && h.detail.endsWith('(sorted: learn)')).map((h) => h.itemId))
      const said = new Set(s.log.filter((l) => l.direction === 'produce' && l.grade >= 3 && learn.has(l.itemId)).map((l) => l.itemId))
      return count(said.size, learn.size, 'learn words said')
    }
    case 'raid':
      return one(flag(`raid:${setId}`), flag(`raid:${setId}`) ? 'the shore was cleared' : 'clear the shore once')
    case 'plant':
      return count(model.trees.filter((t) => t.planted).length, model.trees.length, 'trees planted')
    case 'grow': {
      const n = def.n ?? 4
      return { ...count(model.trees.filter((t) => t.stage >= n).length, model.trees.length, `trees at ${STAGES[n]}`) }
    }
    case 'timber':
      return count(earned(save), def.n ?? DOCK_COST, 'timber gathered')
    case 'build':
      return one(flag(`built:${def.build ?? 'dock'}:${setId}`), flag(`built:${def.build ?? 'dock'}:${setId}`) ? 'built' : `${def.cost ?? DOCK_COST} timber`)
    case 'puzzle':
      return one(flag(`puzzle:${setId}:${def.id}`), flag(`puzzle:${setId}:${def.id}`) ? 'solved' : 'not solved yet')
    case 'speak': {
      const byAgent = agentPassed(setId, def.id, s)
      const done = flag(`spoke:${setId}:${def.id}`) || byAgent
      return one(done, done ? (byAgent ? 'passed with your speaking partner' : 'done') : 'after your next conversation')
    }
  }
}

export function islandQuests(setId: string, model: IslandModel, s: State = getState(), save: GameSave = getSave()): QuestStatus[] {
  return questsFor(setId, s).map((q) => questStatus(q, setId, model, s, save))
}

/** Every quest done: the route onward opens. */
export const onwardOpen = (statuses: QuestStatus[]) => statuses.length > 0 && statuses.every((q) => q.done)

/**
 * Writes the quest log: "started" the first time a quest is seen, "done" the first time it's
 * complete. Returns the quests completed just now (for a toast).
 */
export function recordQuests(setId: string, statuses: QuestStatus[], treeKeys: string[] = []): QuestDef[] {
  const save = getSave()
  const fresh: QuestDef[] = []
  const flags: string[] = []
  for (const q of statuses) {
    const started = `started:${setId}:${q.def.id}`
    const done = `quest:${setId}:${q.def.id}`
    if (!save.flags[started]) {
      flags.push(started)
      logQuest(setId, q.def.id, 'started', q.def.title)
    }
    if (q.done && !save.flags[done]) {
      flags.push(done)
      logQuest(setId, q.def.id, 'done', q.def.title)
      fresh.push(q.def)
      // A speaking quest passed (by the agent, or self-reported) counts toward every tree's Grand stage.
      if (q.def.kind === 'speak') flags.push(...treeKeys.map((k) => `spoke:${k}`))
    }
  }
  if (flags.length) updateSave((s) => flags.reduce((acc, f) => setFlag(acc, f), s))
  return fresh
}

/** Marks a one-off quest action (book read, raid cleared, puzzle solved, spoke with tutor). */
export const markFlag = (flag: string) => updateSave((s) => setFlag(s, flag))
