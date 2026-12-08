// A speaking task (docs/SPEAKING.md): what it asks, Start (writes the prompt and an empty
// response into Drive for your agent), waiting, and the scored attempts. Copy/paste and a
// tutor's score form are the fallbacks when the agent can't reach Drive.

import { useState } from 'react'
import { QUESTLINES, RULES_MD, speakTemplate } from '../lib/content'
import { fileUrl, folderUrl } from '../lib/drive'
import { useAuth } from '../lib/google'
import { href } from '../lib/router'
import {
  acceptResponse,
  attemptsFor,
  cancelAttempt,
  criteriaOf,
  criterionName,
  emptyResponse,
  missedItems,
  parseResponse,
  requestOf,
  responseOf,
  scoreResponse,
  STAGES,
  stageOf,
  startAttempt,
  taskWordPool,
  taskWords,
  type Scored,
} from '../lib/speaking'
import { renameCancelled, responseProblems, uploadAttempt } from '../lib/speakingDrive'
import { getState, useStore } from '../lib/store'
import Review from './Review'
import { knownWords } from '../lib/daily'
import { syncNow, useSyncStatus } from '../lib/useSync'
import type { AgentTask, SpeakResponse, SpeakTemplate } from '../lib/types'

const AGENT_LINE = 'Do my open Lattice speaking task.'

function copyText(t: SpeakTemplate, task: AgentTask) {
  const req = requestOf(task)!
  return [
    RULES_MD,
    '\n---\n',
    req.prompt,
    '\n---\n',
    "There is no Drive file this time. When we're done, reply with this JSON filled in (every field), and nothing else:",
    '```json',
    JSON.stringify(emptyResponse(t, req.attempt), null, 2),
    '```',
  ].join('\n')
}

function printPrompt(t: SpeakTemplate, task: AgentTask) {
  const w = window.open('', '_blank')
  if (!w) return
  const esc = (x: string) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const rubric = criteriaOf(t).map((c) => `${criterionName(t, c)}:  0  1  2  3`).join('\n')
  w.document.write(
    `<title>${esc(t.title)}</title><pre style="white-space:pre-wrap;font:13px/1.45 ui-monospace,monospace;max-width:46rem;margin:2rem auto">${esc(requestOf(task)!.prompt)}\n\nScore sheet\n\n${esc(rubric)}\n\nSummary:\n\n\nNext time:\n</pre>`,
  )
  w.document.close()
  w.print()
}

export default function Speak({ setId, taskId }: { setId?: string; taskId?: string }) {
  const state = useStore((s) => s)
  const auth = useAuth()
  const sync = useSyncStatus()
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [, setTick] = useState(0)
  const t = setId && taskId ? speakTemplate(setId, taskId) : undefined
  const line = setId ? QUESTLINES[setId] : undefined
  if (!setId || !taskId || !t) {
    return (
      <div className="card">
        <h2>No such speaking task</h2>
        <a href={href('quests')}>Back to quests</a>
      </div>
    )
  }
  const step = line?.steps.find((x) => x.speak === taskId)
  const attempts = attemptsFor(state, setId, taskId)
  const open = [...attempts].reverse().find((a) => a.status === 'open')
  const scored = attempts.filter((a) => a.status === 'done' && responseOf(a)).reverse()
  const ready = taskWords(state, setId, t, line)
  const pool = taskWordPool(state, setId, t, line)
  const known = knownWords(state)
  const stage = t.mix ?? stageOf(known)
  const signedIn = auth.status === 'signed-in'
  const sheetReady = signedIn && sync.state !== 'needs-sheet'
  const passed = scored.some((a) => scoreResponse(t, responseOf(a)!, requestOf(a)!.keys).passed)

  async function upload(id: string) {
    setBusy('Writing the task to your Drive…')
    setError('')
    try {
      await uploadAttempt(id)
      await syncNow()
    } catch (e) {
      setError(`Couldn't write it to Drive: ${(e as Error).message}. Copy the prompt instead, or try again.`)
    }
    setBusy('')
  }

  async function start() {
    const task = startAttempt(setId!, step?.id ?? '', t!, line)
    if (sheetReady) await upload(task.id)
  }

  async function check() {
    setBusy('Checking for a result…')
    await syncNow()
    setBusy('')
    setTick((x) => x + 1)
  }

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="spread">
        <div className="stack" style={{ gap: '0.1rem' }}>
          <span className="section-title">Speaking · {t.kind}</span>
          <h1>{t.title}</h1>
          <span className="muted small">
            about {t.minutes} min · stage {stage}, {STAGES[stage]}
            {passed && ' · passed ✓'}
          </span>
        </div>
        {line && (
          <a className="btn" href={href('quests', setId)}>
            Quest line
          </a>
        )}
      </div>

      <div className="card stack" style={{ gap: '0.6rem' }}>
        <p>{t.goal}</p>
        {t.parts?.length ? <p className="muted small">Covers: {t.parts.join(' · ')}</p> : null}
        <div className="stack" style={{ gap: '0.2rem' }}>
          <span className="section-title">Listen for</span>
          <ul className="plain small">
            {t.targets.forms.map((f) => (
              <li key={f}>{f}</li>
            ))}
          </ul>
        </div>
        <span className="muted small">
          {ready.length} of {pool.length} target words started{ready.length >= 40 ? ' (the prompt lists 40)' : ''} · pass at {t.rubric.pass.total} of {criteriaOf(t).length * 3}
        </span>
        <div className="row">
          {!open && (
            <button className="btn primary" disabled={!!busy} onClick={() => void start()}>
              {scored.length ? 'Start another attempt' : 'Start'}
            </button>
          )}
          {pool.length > 0 && (
            <a className="btn ghost" href={href('speak', setId, taskId, 'practise')}>
              Practise these words first
            </a>
          )}
        </div>
        {!open && !sheetReady && (
          <p className="muted small">
            {signedIn ? 'Set up the Google sheet in Settings' : 'Connect Google in Settings'} so your agent can find the task in Drive. Until then, Start gives you a
            prompt to copy and paste.
          </p>
        )}
      </div>

      {open && (
        <OpenAttempt
          t={t}
          task={open}
          busy={busy}
          error={error}
          sheetReady={sheetReady}
          onUpload={() => void upload(open.id)}
          onCheck={() => void check()}
        />
      )}

      {scored.map((a) => (
        <Result key={a.id} t={t} task={a} setId={setId} taskId={taskId} />
      ))}

      {attempts.some((a) => a.status === 'cancelled') && (
        <p className="muted small">{attempts.filter((a) => a.status === 'cancelled').length} cancelled attempt(s) not shown.</p>
      )}
    </div>
  )
}

function OpenAttempt({
  t,
  task,
  busy,
  error,
  sheetReady,
  onUpload,
  onCheck,
}: {
  t: SpeakTemplate
  task: AgentTask
  busy: string
  error: string
  sheetReady: boolean
  onUpload: () => void
  onCheck: () => void
}) {
  const req = requestOf(task)!
  const [copied, setCopied] = useState(false)
  const [paste, setPaste] = useState('')
  const [pasteResult, setPasteResult] = useState<Scored | null>(null)
  const problems = responseProblems[task.id]

  function submitPaste() {
    const r = parseResponse(paste)
    setPasteResult(r ? acceptResponse(task.id, r, t) : { ok: false, problems: ["that isn't JSON"], total: 0, max: 0, passed: false, fairWinds: false, scores: [] })
  }

  return (
    <div className="card stack speak-open" style={{ gap: '0.7rem' }}>
      <div className="spread">
        <h3>
          Attempt {req.attempt} · waiting for your agent
        </h3>
        <span className="pill">open</span>
      </div>
      {task.responseFile ? (
        <>
          <p>
            Tell your agent: <b>“{AGENT_LINE}”</b>
          </p>
          <p className="muted small">
            It finds the task in <a href={folderUrl(task.folder!)} target="_blank" rel="noreferrer">Lattice › Speaking › tasks</a>, reads{' '}
            <a href={fileUrl(task.promptFile!)} target="_blank" rel="noreferrer">prompt.md</a> and the rules, and fills in response.json. The result shows up here on the next sync.
          </p>
        </>
      ) : sheetReady ? (
        <p className="muted small">
          This attempt isn't in your Drive yet.{' '}
          <button className="link" onClick={onUpload} disabled={!!busy}>
            Write it to Drive
          </button>
        </p>
      ) : (
        <p className="muted small">Not in Drive (Google isn't connected). Copy the prompt into your voice app, then paste its JSON reply below.</p>
      )}
      {busy && <p className="muted small">{busy}</p>}
      {error && <p className="bad small">{error}</p>}
      {problems?.length ? <p className="bad small">The agent's response.json needs a look: {problems.join('; ')}.</p> : null}
      <div className="row">
        {task.responseFile && (
          <button className="btn primary" onClick={onCheck} disabled={!!busy}>
            Check for a result
          </button>
        )}
        <button
          className="btn"
          onClick={() => {
            void navigator.clipboard.writeText(copyText(t, task)).then(() => setCopied(true))
          }}
        >
          {copied ? 'Copied ✓' : 'Copy prompt'}
        </button>
        <button className="btn ghost" onClick={() => printPrompt(t, task)}>
          Print
        </button>
        <button
          className="btn ghost"
          onClick={() => {
            cancelAttempt(task.id)
            void renameCancelled(task)
          }}
        >
          Cancel
        </button>
      </div>
      <details>
        <summary className="small">Paste a result</summary>
        <div className="stack" style={{ gap: '0.4rem', marginTop: '0.5rem' }}>
          <textarea className="input mono" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="The agent's JSON reply" />
          <div className="row">
            <button className="btn" disabled={!paste.trim()} onClick={submitPaste}>
              Score it
            </button>
          </div>
          {pasteResult && !pasteResult.ok && <p className="bad small">Didn't take it: {pasteResult.problems.join('; ')}.</p>}
        </div>
      </details>
      <details>
        <summary className="small">Score it yourself (with a tutor)</summary>
        <TutorForm t={t} task={task} />
      </details>
    </div>
  )
}

function TutorForm({ t, task }: { t: SpeakTemplate; task: AgentTask }) {
  const req = requestOf(task)!
  const ids = criteriaOf(t)
  const [scores, setScores] = useState<Record<string, number>>({})
  const [summary, setSummary] = useState('')
  const [next, setNext] = useState('')
  const complete = ids.every((c) => scores[c] !== undefined)

  function save() {
    const r: SpeakResponse = {
      ...emptyResponse(t, req.attempt),
      at: new Date().toISOString(),
      finished: true,
      scores: Object.fromEntries(ids.map((c) => [c, { score: scores[c], evidence: 'scored by hand' }])),
      summary: summary || 'Scored by hand.',
      nextTime: next,
    }
    acceptResponse(task.id, r, t)
  }

  return (
    <div className="stack" style={{ gap: '0.5rem', marginTop: '0.5rem' }}>
      {ids.map((c) => (
        <div key={c} className="spread small">
          <span>{criterionName(t, c)}</span>
          <span className="row" style={{ gap: '0.25rem' }}>
            {[0, 1, 2, 3].map((n) => (
              <button key={n} className={`btn small ${scores[c] === n ? 'primary' : 'ghost'}`} onClick={() => setScores({ ...scores, [c]: n })}>
                {n}
              </button>
            ))}
          </span>
        </div>
      ))}
      <input className="input" placeholder="How it went (a sentence)" value={summary} onChange={(e) => setSummary(e.target.value)} />
      <input className="input" placeholder="One thing to try next time" value={next} onChange={(e) => setNext(e.target.value)} />
      <div className="row">
        <button className="btn" disabled={!complete} onClick={save}>
          Save scores
        </button>
      </div>
    </div>
  )
}

function Result({ t, task, setId, taskId }: { t: SpeakTemplate; task: AgentTask; setId: string; taskId: string }) {
  const req = requestOf(task)!
  const r = responseOf(task)!
  const sc = scoreResponse(t, r, req.keys)
  const missed = missedItems(r, req.keys)
  const verdict = sc.fairWinds ? 'Fair winds' : sc.passed ? 'Passed' : 'Not yet'
  return (
    <section className="card stack speak-result" style={{ gap: '0.7rem' }}>
      <div className="spread">
        <h3>
          Attempt {req.attempt} · {(r.at ?? task.updated).slice(0, 10)}
          {r.minutes ? ` · ${r.minutes} min` : ''}
        </h3>
        <span className={`pill ${sc.passed ? 'mature' : ''}`}>
          {verdict} · {sc.total}/{sc.max}
        </span>
      </div>
      {r.summary && <p>{r.summary}</p>}
      <div className="stack" style={{ gap: '0.45rem' }}>
        {sc.scores.map((x) => (
          <div key={x.id} className="crit">
            <div className="spread small">
              <span>{x.name}</span>
              <span className="muted">{x.score}/3</span>
            </div>
            <div className="crit-bar">
              {[1, 2, 3].map((n) => (
                <i key={n} className={n <= x.score ? 'on' : ''} />
              ))}
            </div>
            {x.evidence && <span className="muted small">{x.evidence}</span>}
          </div>
        ))}
      </div>
      {r.agentPassed !== null && r.agentPassed !== sc.passed && (
        <p className="muted small">The agent thought this {r.agentPassed ? 'passed' : "didn't pass"}; the pass bar says otherwise.</p>
      )}
      {r.nextTime && (
        <p className="small">
          <b>Next time:</b> {r.nextTime}
        </p>
      )}
      {r.mistakes?.length ? (
        <table className="mistakes small">
          <thead>
            <tr>
              <th>You said</th>
              <th>Better</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {r.mistakes.map((m, i) => (
              <tr key={i}>
                <td>{m.said}</td>
                <td>
                  <b>{m.better}</b>
                </td>
                <td className="muted">{m.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {r.words?.taught?.length ? (
        <p className="muted small">New words from the agent: {r.words.taught.map((w) => `${w.rom} (${w.en})`).join(', ')}</p>
      ) : null}
      {r.hints !== null && <span className="muted small">{r.hints} hints · {r.finished ? 'reached the end' : "didn't finish the flow"}</span>}
      {missed.length > 0 && (
        <div className="row">
          <a className="btn" href={href('speak', setId, taskId, 'missed', task.id)}>
            Drill the {missed.length} missed {missed.length === 1 ? 'word' : 'words'}
          </a>
        </div>
      )}
    </section>
  )
}

/** #/speak/<set>/<task>, plus …/practise (the task's words) and …/missed/<attempt> (a drill). */
export function SpeakRoute({ rest }: { rest: string[] }) {
  const [setId, taskId, sub, attemptId] = rest
  const t = setId && taskId ? speakTemplate(setId, taskId) : undefined
  const back = { label: 'Back to the task', to: href('speak', setId, taskId) }
  if (t && sub === 'practise') {
    const ids = taskWordPool(getState(), setId, t, QUESTLINES[setId]).map((i) => i.id)
    return <Review mode="items" items={ids} title={`Words for ${t.title}`} back={back} />
  }
  if (t && sub === 'missed') {
    const task = getState().agent.find((a) => a.id === attemptId)
    const r = task && responseOf(task)
    const ids = r ? missedItems(r, requestOf(task)!.keys) : []
    return <Review mode="items" items={ids} drillOnly title={`Missed in ${t.title}`} back={back} />
  }
  return <Speak setId={setId} taskId={taskId} />
}
