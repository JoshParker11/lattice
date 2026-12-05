// Speaking quests with the conversation agent (docs/AGENT_PROTOCOL.md).
//
// The game writes a task to the sheet's "agent" tab: what to talk about, the island's words and
// sentences you've started, and what counts as passing. The agent (which can read and edit your
// sheet) holds the conversation, then writes its result into the same row. The app created the
// sheet, so it can read the agent's edits; nothing else in your Drive is needed.

import { getState, type State } from '../lib/store'
import type { AgentRequest, AgentResult, AgentTask, QuestDef } from '../lib/types'
import type { IslandModel } from './islands'

const DEFAULT_PASS = 'The learner holds a short conversation and says at least five correct sentences using this island\'s words and patterns, with help if needed.'

export function buildRequest(model: IslandModel, quest: QuestDef, s: State = getState()): AgentRequest {
  const inSet = (sets: string) => sets.split(';').some((x) => x.trim() === model.id)
  const words = Object.values(s.items)
    .filter((i) => i.kind === 'word' && !i.suspended && i.status !== 'new' && inSet(i.sets))
    .map((i) => ({ rom: i.rom, te: i.target, en: i.en, status: i.status === 'mature' ? 'known' : i.status }))
  const planted = new Set(model.trees.filter((t) => t.planted).map((t) => t.key))
  const sentences = Object.values(s.items)
    .filter((i) => i.kind === 'sentence' && !i.suspended && planted.has(`${i.firstSet}::${i.group}`))
    .slice(0, 40)
    .map((i) => ({ rom: i.rom, te: i.target, en: i.en }))
  return { version: 1, task: quest.text ?? quest.title, island: model.title, words, sentences, pass: quest.pass ?? DEFAULT_PASS }
}

/** The agent's result, if it wrote a readable one. */
export function resultOf(t: AgentTask): AgentResult | null {
  if (t.status !== 'done' || !t.result) return null
  try {
    const r = JSON.parse(t.result) as AgentResult
    return typeof r.passed === 'boolean' ? r : null
  } catch {
    return null
  }
}

/** The latest task for a quest (open, done or cancelled). */
export const taskFor = (islandId: string, questId: string, s: State = getState()) =>
  [...s.agent].reverse().find((t) => t.islandId === islandId && t.questId === questId)

/** A speaking quest the agent has passed. */
export const agentPassed = (islandId: string, questId: string, s: State = getState()) =>
  s.agent.some((t) => t.islandId === islandId && t.questId === questId && resultOf(t)?.passed)
