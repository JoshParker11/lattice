// Speaking tasks, version 2 (docs/SPEAKING.md).
//
// Three layers: the general rules (content/speaking/RULES.md), a task template per task
// (content/sets/<id>/speaking.json) and, per attempt, a prompt.md the app writes from the
// template and your current state, plus a response.json the agent fills in. The agent scores
// each criterion 0–3 with evidence; this module decides pass or fail from the template's bar.
//
// Everything here is pure except the few store actions at the end.

import { knownWords } from './daily'
import { levelOf, reached, lessonItems } from './questline'
import { getState, logQuest, nowIso, putAgentTask, type State } from './store'
import type { AgentTask, Criterion, Item, QuestLine, SpeakResponse, SpeakTemplate, Stage } from './types'

export const CRITERIA: Record<Criterion, string> = {
  task: 'Did the task',
  targets: 'Used the target words',
  accuracy: 'Accuracy of the target forms',
  independence: 'Needed little help',
  pronunciation: 'Pronunciation',
}

export const STAGES: Record<Stage, string> = { 1: 'Lifeline', 2: 'Mostly Telugu', 3: 'Telugu only' }

export const stageOf = (known: number): Stage => (known >= 400 ? 3 : known >= 150 ? 2 : 1)

const MAX_WORDS = 50

/** What a v2 task's request column holds: where it came from, the prompt, and the word keys. */
export interface SpeakRequest {
  version: 2
  setId: string
  stepId: string
  task: string
  attempt: number
  title: string
  /** key (w1, s1…) → item id */
  keys: Record<string, string>
  prompt: string
}

export function requestOf(t: AgentTask): SpeakRequest | null {
  try {
    const r = JSON.parse(t.request) as SpeakRequest
    return r?.version === 2 ? r : null
  } catch {
    return null
  }
}

// ── Picking the words ───────────────────────────────────────────────────────

const LEVEL_ORDER = { known: 0, anchored: 1, settled: 2, started: 3, new: 4 } as const

function matches(i: Item, sel: { groups?: string; ids?: string[] } | undefined, pool?: Set<string>) {
  if (pool) return pool.has(i.id)
  if (!sel) return true
  if (sel.ids) return sel.ids.includes(i.id)
  return new RegExp(sel.groups ?? '').test(i.group)
}

/** The step pools a template can borrow ("steps": ["<quest step id>", …]). */
function stepPool(line: QuestLine | undefined, stepIds: string[] | undefined) {
  if (!stepIds?.length) return undefined
  return new Set(stepIds.flatMap((id) => line?.steps.find((x) => x.id === id)?.pool?.ids ?? []))
}

/**
 * The template's words you've started (or reached minLevel). Over the cap, it takes from every
 * group in turn (best-known first within a group), so no kind of word is crowded out. Listed by
 * group, in lesson order.
 */
export function taskWords(s: State, setId: string, t: SpeakTemplate, line?: QuestLine): Item[] {
  const min = t.targets.minLevel ?? 'started'
  const sel = t.targets.words
  const pool = stepPool(line, sel?.steps)
  const all = lessonItems(s, setId)
    .filter((i) => i.kind === 'word' && matches(i, sel, pool))
    .map((i, n) => ({ i, n, l: levelOf(s, i) }))
    .filter(({ l }) => l !== 'new' && reached(l, min))
  const groups = new Map<string, typeof all>()
  for (const x of all) groups.set(x.i.group, [...(groups.get(x.i.group) ?? []), x])
  const queues = [...groups.values()].map((g) => [...g].sort((a, b) => LEVEL_ORDER[a.l] - LEVEL_ORDER[b.l] || a.n - b.n))
  const picked = new Set<string>()
  for (let round = 0; picked.size < Math.min(MAX_WORDS, all.length); round++)
    for (const q of queues) if (q[round] && picked.size < MAX_WORDS) picked.add(q[round].i.id)
  return all.filter((x) => picked.has(x.i.id)).map((x) => x.i)
}

/** Every word the template could use, started or not (for "practise these first"). */
export function taskWordPool(s: State, setId: string, t: SpeakTemplate, line?: QuestLine): Item[] {
  const sel = t.targets.words
  const pool = stepPool(line, sel?.steps)
  return lessonItems(s, setId).filter((i) => i.kind === 'word' && matches(i, sel, pool))
}

export function taskSentences(s: State, setId: string, t: SpeakTemplate): Item[] {
  const sel = t.targets.sentences
  if (!sel) return []
  return lessonItems(s, setId)
    .filter((i) => i.kind === 'sentence' && matches(i, sel) && levelOf(s, i) !== 'new')
    .slice(0, sel.max ?? 12)
}

// ── History: earlier attempts, one line ─────────────────────────────────────

export function attemptsFor(s: State, setId: string, taskId: string): AgentTask[] {
  return s.agent.filter((t) => {
    const r = requestOf(t)
    return r && r.setId === setId && r.task === taskId
  })
}

export function responseOf(t: AgentTask): SpeakResponse | null {
  if (!t.result) return null
  try {
    const r = JSON.parse(t.result) as SpeakResponse
    return r?.lattice === 'speaking-response/2' ? r : null
  } catch {
    return null
  }
}

/** One line about the last scored attempt (this task's, else any), for the next prompt. */
export function historyLine(s: State, setId: string, taskId: string): string {
  const scored = s.agent
    .filter((t) => t.status === 'done' && requestOf(t) && responseOf(t))
    .sort((a, b) => a.updated.localeCompare(b.updated))
  const mine = scored.filter((t) => requestOf(t)!.setId === setId && requestOf(t)!.task === taskId)
  const last = mine.at(-1) ?? scored.at(-1)
  if (!last) return 'First speaking task.'
  const req = requestOf(last)!
  const res = responseOf(last)!
  const which = mine.length ? `Attempt ${req.attempt} at this task` : `Last task ("${req.title}")`
  const tip = res.nextTime ? ` Tip given: ${res.nextTime}` : ''
  return `${which}: ${res.summary || 'no summary'}${tip}`
}

// ── The prompt ──────────────────────────────────────────────────────────────

const cell = (x: string) => x.replace(/\|/g, '/').replace(/\n/g, ' ')
const STATUS: Record<string, string> = { known: 'known', anchored: 'solid', settled: 'reviewing', started: 'learning' }

export interface BuiltPrompt {
  markdown: string
  keys: Record<string, string>
}

export function buildPrompt(
  s: State,
  setId: string,
  t: SpeakTemplate,
  o: { attempt: number; created: string; line?: QuestLine; rulesVersion?: number },
): BuiltPrompt {
  const words = taskWords(s, setId, t, o.line)
  const sentences = taskSentences(s, setId, t)
  const known = knownWords(s)
  const stage = t.mix ?? stageOf(known)
  const keys: Record<string, string> = {}
  const wordRows = words.map((i, n) => {
    keys[`w${n + 1}`] = i.id
    return `| w${n + 1} | ${cell(i.target)} | ${cell(i.rom)} | ${cell(i.en)} | ${STATUS[levelOf(s, i)] ?? 'learning'} |`
  })
  const sentRows = sentences.map((i, n) => {
    keys[`s${n + 1}`] = i.id
    return `| s${n + 1} | ${cell(i.rom)} | ${cell(i.en)} |`
  })
  const criteria = [...t.rubric.criteria, ...(t.rubric.extra ?? []).map((e) => e.id)]
  const max = criteria.length * 3
  const mins = Object.entries(t.rubric.pass.min ?? {}).map(([k, v]) => `${k} at least ${v}`)
  const parts = t.parts?.length ? `\n**Covers.** ${t.parts.join(' · ')}\n` : ''
  const summaries = (t.parts ?? [])
    .map((title) => o.line?.source?.parts.find((p) => p.title === title))
    .filter((p) => p?.text)
    .map((p) => `- **${p!.title}.** ${p!.text}`)

  const md = [
    '---',
    'lattice: speaking-task/2',
    `task: ${t.id}`,
    `set: ${setId}`,
    `attempt: ${o.attempt}`,
    `created: ${o.created}`,
    `rules: RULES.md v${o.rulesVersion ?? 1}`,
    'response: response.json',
    '---',
    `# ${t.title} · about ${t.minutes} minutes`,
    '',
    'Read RULES.md (in the Speaking folder) first. Where this prompt and the rules differ, this prompt wins.',
    '',
    `**Goal.** ${t.goal}`,
    '',
    `**Kind.** ${t.kind}`,
    parts,
    `**Learner.** Stage ${stage} · ${STAGES[stage]} (${known} known words${t.mix ? '; this task sets the stage' : ''}). Use the stage ${stage} language mix from RULES.md.`,
    '',
    `**History.** ${historyLine(s, setId, t.id)}`,
    '',
    `**Your role.** ${t.scenario}`,
    '',
    '**Flow.**',
    ...t.flow.map((f, n) => `${n + 1}. ${f}`),
    '',
    `**Listen for.** ${t.targets.forms.join(' · ')}`,
    '',
    '## Words',
    '',
    'Use these. Put the keys (w1, w2…) in response.json.',
    '',
    '| key | Telugu | romanised | English | how well known |',
    '|---|---|---|---|---|',
    ...(wordRows.length ? wordRows : ['| – | – | – | (no words started yet: keep to very common words) | – |']),
    '',
    ...(sentRows.length
      ? ['## Pattern models (do not read these out)', '', '| key | romanised | English |', '|---|---|---|', ...sentRows, '']
      : []),
    ...(summaries.length ? [`## What the ${o.line?.source?.kind ?? 'source'} says (our summary, so you can follow the retelling)`, '', ...summaries, ''] : []),
    ...(t.agentNotes?.length ? ['## Task notes', '', ...t.agentNotes.map((n) => `- ${n}`), ''] : []),
    '## Scoring',
    '',
    `Score each of these 0–3, on the scale in RULES.md: ${criteria.join(', ')}.`,
    ...(t.rubric.extra ?? []).map((e) => `- **${e.id}** (${e.name}): 0 ${e.levels[0]} · 1 ${e.levels[1]} · 2 ${e.levels[2]} · 3 ${e.levels[3]}`),
    `Passing is ${t.rubric.pass.total} of ${max}${mins.length ? `, with ${mins.join(' and ')}` : ''}. The app decides; give your own view in agentPassed.`,
    '',
    '## When you are done',
    '',
    'Fill in response.json in this folder (every field; keep its structure). If you can edit the sheet, set this task\'s row in the "agent" tab to done.',
    '',
  ]
  return { markdown: md.join('\n'), keys }
}

// ── The response ────────────────────────────────────────────────────────────

export const criteriaOf = (t: SpeakTemplate) => [...t.rubric.criteria, ...(t.rubric.extra ?? []).map((e) => e.id)]

export const criterionName = (t: SpeakTemplate, id: string) =>
  (CRITERIA as Record<string, string>)[id] ?? t.rubric.extra?.find((e) => e.id === id)?.name ?? id

export function emptyResponse(t: SpeakTemplate, attempt: number): SpeakResponse {
  return {
    lattice: 'speaking-response/2',
    task: t.id,
    attempt,
    at: null,
    minutes: null,
    finished: null,
    scores: Object.fromEntries(criteriaOf(t).map((c) => [c, { score: null, evidence: '' }])),
    words: { used: [], unprompted: [], missed: [], taught: [] },
    mistakes: [],
    hints: null,
    summary: '',
    nextTime: '',
    agentPassed: null,
  }
}

/** Filled in: has a time and a score for every criterion. */
export const isFilled = (r: SpeakResponse | null) => !!r && !!r.at && Object.values(r.scores ?? {}).every((x) => typeof x?.score === 'number')

export interface Scored {
  ok: boolean
  problems: string[]
  total: number
  max: number
  passed: boolean
  fairWinds: boolean
  scores: { id: string; name: string; score: number; evidence: string }[]
}

/** Checks a response against its template and decides pass or fail. */
export function scoreResponse(t: SpeakTemplate, r: SpeakResponse, keys: Record<string, string> = {}, attempt?: number): Scored {
  const problems: string[] = []
  if (r.lattice !== 'speaking-response/2') problems.push('not a speaking response (lattice field)')
  if (r.task !== t.id) problems.push(`it's for task "${r.task}", not "${t.id}"`)
  if (attempt !== undefined && r.attempt !== attempt) problems.push(`it's for attempt ${r.attempt}, not ${attempt}`)
  const scores = criteriaOf(t).map((id) => {
    const x = r.scores?.[id]
    const n = typeof x?.score === 'number' ? Math.round(x.score) : NaN
    if (!(n >= 0 && n <= 3)) problems.push(`no 0–3 score for ${id}`)
    return { id, name: criterionName(t, id), score: n >= 0 && n <= 3 ? n : 0, evidence: x?.evidence ?? '' }
  })
  const keyList = [...(r.words?.used ?? []), ...(r.words?.unprompted ?? []), ...(r.words?.missed ?? [])]
  const unknown = keyList.filter((k) => Object.keys(keys).length && !keys[k])
  if (unknown.length) problems.push(`unknown word keys: ${unknown.join(', ')}`)
  const total = scores.reduce((a, x) => a + x.score, 0)
  const max = scores.length * 3
  const mins = t.rubric.pass.min ?? {}
  const ok = problems.length === 0
  const passed = ok && total >= t.rubric.pass.total && Object.entries(mins).every(([k, v]) => (scores.find((x) => x.id === k)?.score ?? 0) >= v)
  const fairWinds = passed && !!t.rubric.fairWinds && total >= t.rubric.fairWinds.total
  return { ok, problems, total, max, passed, fairWinds, scores }
}

/** Item ids the response says were missed or got wrong, for a drill. */
export function missedItems(r: SpeakResponse, keys: Record<string, string>): string[] {
  const ks = [...(r.words?.missed ?? []), ...(r.mistakes ?? []).map((m) => m.key ?? '')]
  return [...new Set(ks.map((k) => keys[k]).filter(Boolean))]
}

/** Reads pasted or downloaded JSON, ignoring any text or code fence around the object. */
export function parseResponse(text: string): SpeakResponse | null {
  const from = text.indexOf('{')
  const to = text.lastIndexOf('}')
  if (from < 0 || to < from) return null
  try {
    const r = JSON.parse(text.slice(from, to + 1)) as SpeakResponse
    return r && typeof r === 'object' ? r : null
  } catch {
    return null
  }
}

export const attemptFolderName = (date: string, title: string, attempt: number, status: AgentTask['status']) =>
  `${date} · ${title}${attempt > 1 ? ` #${attempt}` : ''} · ${status}`

// ── Store actions ───────────────────────────────────────────────────────────

/** Starts an attempt locally: the request (with the prompt) goes in the sheet's agent tab. */
export function startAttempt(setId: string, stepId: string, t: SpeakTemplate, line?: QuestLine, s: State = getState()): AgentTask {
  const attempt = attemptsFor(s, setId, t.id).length + 1
  const created = nowIso()
  const { markdown, keys } = buildPrompt(s, setId, t, { attempt, created, line })
  const req: SpeakRequest = { version: 2, setId, stepId, task: t.id, attempt, title: t.title, keys, prompt: markdown }
  const task: AgentTask = {
    id: `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    created,
    islandId: setId,
    questId: stepId,
    status: 'open',
    request: JSON.stringify(req),
    result: '',
    updated: created,
  }
  putAgentTask(task)
  return task
}

/**
 * Takes in a filled response (from Drive, pasted, or a tutor's form). Marks the task done and,
 * if it passes, ticks the quest step. Returns the score, or the problems if it doesn't check out.
 */
export function acceptResponse(taskId: string, r: SpeakResponse, t: SpeakTemplate): Scored {
  const s = getState()
  const task = s.agent.find((x) => x.id === taskId)
  const req = task && requestOf(task)
  if (!task || !req) return { ok: false, problems: ['unknown task'], total: 0, max: 0, passed: false, fairWinds: false, scores: [] }
  const sc = scoreResponse(t, r, req.keys, req.attempt)
  if (!sc.ok) return sc
  putAgentTask({ ...task, status: 'done', result: JSON.stringify(r), updated: nowIso() })
  const stepDone = s.quests.some((q) => q.islandId === req.setId && q.questId === req.stepId && q.event === 'done')
  if (sc.passed && req.stepId && !stepDone) logQuest(req.setId, req.stepId, 'done', `speak ${sc.total}/${sc.max}`)
  return sc
}

export function cancelAttempt(taskId: string) {
  const task = getState().agent.find((x) => x.id === taskId)
  if (task && task.status === 'open') putAgentTask({ ...task, status: 'cancelled', updated: nowIso() })
}
