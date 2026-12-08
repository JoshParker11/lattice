// Speaking tasks in Google Drive (docs/SPEAKING.md): Lattice/Speaking/RULES.md and, per
// attempt, a folder with prompt.md and an empty response.json. The app creates both files, so
// its drive.file permission lets it read the agent's edits to response.json back.

import { RULES_MD, speakTemplate } from './content'
import { createSubfolder, createTextFile, folderId, readText, renameFile, upsertText } from './drive'
import { isSignedIn } from './google'
import { acceptResponse, attemptFolderName, emptyResponse, isFilled, parseResponse, requestOf, type Scored } from './speaking'
import { getState, putAgentTask } from './store'
import type { AgentTask } from './types'

const MD = 'text/markdown'
const JSON_MIME = 'application/json'

/** Problems with responses the agent wrote, by task id (shown on the Speak page; not synced). */
export const responseProblems: Record<string, string[]> = {}

/** Copies RULES.md into Lattice/Speaking (only rewrites it when it changed). */
export const syncRules = () => upsertText('speaking', 'RULES.md', 'speaking-rules', MD, RULES_MD)

/** Writes an attempt's folder and files and records their ids on the task. */
export async function uploadAttempt(taskId: string): Promise<AgentTask> {
  const task = getState().agent.find((t) => t.id === taskId)
  const req = task && requestOf(task)
  const t = req && speakTemplate(req.setId, req.task)
  if (!task || !req || !t) throw new Error('No such speaking task.')
  await syncRules()
  const parent = await folderId('speakingTasks')
  const folder = await createSubfolder(parent, attemptFolderName(task.created.slice(0, 10), req.title, req.attempt, 'open'))
  const promptFile = await createTextFile(folder, 'prompt.md', MD, req.prompt)
  const responseFile = await createTextFile(folder, 'response.json', JSON_MIME, JSON.stringify(emptyResponse(t, req.attempt), null, 2) + '\n')
  // Re-read: the task may have changed while uploading (e.g. a sync).
  const now = getState().agent.find((x) => x.id === taskId) ?? task
  const updated = { ...now, folder, promptFile, responseFile, updated: new Date().toISOString() }
  putAgentTask(updated)
  return updated
}

async function renameAttempt(task: AgentTask, status: AgentTask['status']) {
  const req = requestOf(task)
  if (!task.folder || !req) return
  await renameFile(task.folder, attemptFolderName(task.created.slice(0, 10), req.title, req.attempt, status))
}

/** Cancels on Drive too (renames the folder), best effort. */
export async function renameCancelled(task: AgentTask) {
  if (isSignedIn()) await renameAttempt(task, 'cancelled').catch(() => undefined)
}

/**
 * Reads back response.json for every attempt still waiting (open, or marked done in the sheet
 * before the app read the file). Filled responses are scored and the task closed.
 */
export async function pollSpeaking(): Promise<{ id: string; scored: Scored }[]> {
  const out: { id: string; scored: Scored }[] = []
  const waiting = getState().agent.filter((t) => t.responseFile && requestOf(t) && (t.status === 'open' || (t.status === 'done' && !t.result)))
  for (const task of waiting) {
    const req = requestOf(task)!
    const t = speakTemplate(req.setId, req.task)
    if (!t) continue
    let text: string
    try {
      text = await readText(task.responseFile!)
    } catch (e) {
      responseProblems[task.id] = [`couldn't read response.json: ${(e as Error).message}`]
      continue
    }
    const r = parseResponse(text)
    if (!r) {
      responseProblems[task.id] = ["response.json isn't valid JSON"]
      continue
    }
    if (!isFilled(r)) {
      delete responseProblems[task.id]
      continue
    }
    const scored = acceptResponse(task.id, r, t)
    if (!scored.ok) {
      responseProblems[task.id] = scored.problems
      continue
    }
    delete responseProblems[task.id]
    out.push({ id: task.id, scored })
    await renameAttempt(task, 'done').catch(() => undefined)
  }
  return out
}
