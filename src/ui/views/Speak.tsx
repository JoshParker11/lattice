import { useMemo, useState } from 'react'
import { targetLabel } from '../../core/content'
import { RULES_V3 } from '../../core/rules'
import { compilePrompt, emptyResponse } from '../../core/speakingV3'
import type { VoiceSlot } from '../../core/types'
import { importText, reconcile, useLoopStatus, visibleSlots } from '../../io/orchestrator'
import { resolveCredits, today, useStore } from '../../state/store'
import { plural } from '../kit'

const STATUS: Record<VoiceSlot['status'], [string, string]> = {
  preparing: ['Preparing', 'new'],
  ready: ['Ready', 'review'],
  received: ['Result received', 'learning'],
  needs_attention: ['Needs attention', 'suspended'],
  imported: ['Imported', 'mature'],
  cancelled: ['Cancelled', 'suspended'],
  stale: ['Earlier day, unused', 'new'],
}
const KIND: Record<VoiceSlot['kind'], string> = { 'daily-guided': 'Daily guided session', flexible: 'Flexible session', maintenance: 'Maintenance (familiar language only)' }

function copyText(slot: VoiceSlot) {
  return [
    compilePrompt(slot.request, slot.contractHash, RULES_V3),
    '---',
    "No file access this time: when we finish, reply with this JSON filled in (status \"final\"), and nothing else, so I can paste it into Lattice.",
    '```json',
    JSON.stringify(emptyResponse(slot.request, slot.contractHash), null, 2),
    '```',
  ].join('\n')
}

function Result({ slot }: { slot: VoiceSlot }) {
  const r = slot.response
  const all = useStore((s) => s.credits)
  const credits = useMemo(() => Object.values(all).filter((c) => c.sessionId === slot.sessionId), [all, slot.sessionId])
  if (!r) return null
  const label = (key: string) => {
    const t = slot.request.targets[key]
    const due = slot.request.automation.dueReviews.find((d) => d.probeId === key)
    return t ? targetLabel(t.id) : due ? `review: ${due.prompt}` : key
  }
  return (
    <div className="stack" style={{ gap: '0.6rem' }}>
      <p>{r.summary || 'No summary.'}</p>
      <span className="muted small">
        {r.completion} · {r.minutes ?? '?'} min · phases: {r.phasesCompleted.join(', ') || 'none'}
        {r.automation?.modeUsed ? ` · mode: ${r.automation.modeUsed}` : ''}
      </span>
      {r.observations.length > 0 && (
        <table className="grid">
          <thead>
            <tr><th>Target</th><th>You said</th><th>Result</th><th>Help</th></tr>
          </thead>
          <tbody>
            {r.observations.map((o) => (
              <tr key={o.id}>
                <td>{label(o.targetKey)}<div className="e">{o.skill}{o.novel ? ' · new sentence' : ''}</div></td>
                <td>{o.quote ? `“${o.quote}”` : <span className="faint">—</span>}{o.expected && o.outcome !== 'correct' ? <div className="e">→ {o.expected}</div> : null}</td>
                <td className={o.outcome === 'correct' ? 'good' : o.outcome === 'incorrect' ? 'bad' : 'muted'}>
                  {o.outcome}{o.confidence === 'low' ? ' (unclear audio)' : ''}{o.errorTags.length ? <div className="e">{o.errorTags.join(', ')}</div> : null}
                </td>
                <td className="muted">{o.assistance}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.nextTime && <p className="small"><b>Next time:</b> {r.nextTime}</p>}
      {r.issues.length > 0 && <p className="small muted">Flagged for your tutor: {r.issues.join(' · ')}</p>}
      {r.candidateWords.length > 0 && <p className="small muted">Words you asked about (not scored): {r.candidateWords.map((w) => `${w.rom} (${w.en})`).join(', ')}</p>}
      {credits.length > 0 && (
        <div className="stack small" style={{ gap: '0.2rem' }}>
          <b>Flashcard reviews from this session</b>
          {credits.map((c) => (
            <span key={c.key} className="muted">{c.cardId.split(':')[1] === 'recognize' ? 'Recognize' : 'Produce'} · {c.status}{c.reason ? `: ${c.reason}` : ''}</span>
          ))}
        </div>
      )}
    </div>
  )
}

function SlotCard({ slot }: { slot: VoiceSlot }) {
  const [view, setView] = useState<'' | 'prompt' | 'paste'>('')
  const [pasted, setPasted] = useState('')
  const [msg, setMsg] = useState('')
  const [copied, setCopied] = useState(false)
  const [label, tone] = STATUS[slot.status]
  const targets = Object.values(slot.request.targets)
  const teach = targets.filter((t) => t.role === 'teach')
  const repair = targets.filter((t) => t.role === 'repair')
  const open = slot.status !== 'imported'
  return (
    <div className={`card stack ${slot.status === 'ready' ? 'speak-open' : ''}`} style={{ gap: '0.6rem' }}>
      <div className="spread">
        <div className="stack" style={{ gap: '0.1rem' }}>
          <b>Session {slot.sequence} · {KIND[slot.kind]}</b>
          <span className="muted small">{slot.studyDate}{slot.studyDate > today() ? ' (tomorrow)' : ''} · about {slot.request.budget.minutes} min · band {slot.request.budget.band}</span>
        </div>
        <span className={`pill ${tone}`}>{label}</span>
      </div>
      {open && (
        <span className="small">
          {teach.length > 0 && <>Teaches <b>{teach.map((t) => targetLabel(t.id)).join(', ')}</b>. </>}
          {repair.length > 0 && <>Repairs {repair.map((t) => targetLabel(t.id)).join(', ')}. </>}
          {plural(slot.request.probes.length, 'planned check')}{slot.request.automation.dueReviews.length ? `, ${plural(slot.request.automation.dueReviews.length, 'due card')} to ask aloud` : ''}.
        </span>
      )}
      {slot.problems.length > 0 && (
        <div className="notice err small">
          {slot.problems.slice(0, 5).map((p) => <div key={p}>{p}</div>)}
          {slot.status === 'needs_attention' && <div style={{ marginTop: '0.3rem' }}>Ask Muse to fix response.json, or paste a corrected result below.</div>}
        </div>
      )}
      {slot.status === 'imported' && <Result slot={slot} />}
      {open && (
        <div className="row">
          <button className="btn" onClick={() => { void navigator.clipboard.writeText(copyText(slot)); setCopied(true); setTimeout(() => setCopied(false), 2000) }}>{copied ? 'Copied ✓' : 'Copy prompt'}</button>
          <button className="btn ghost" onClick={() => setView(view === 'prompt' ? '' : 'prompt')}>{view === 'prompt' ? 'Hide prompt' : 'View prompt'}</button>
          <button className="btn ghost" onClick={() => setView(view === 'paste' ? '' : 'paste')}>Paste result</button>
        </div>
      )}
      {view === 'prompt' && <pre className="prompt-md">{compilePrompt(slot.request, slot.contractHash, RULES_V3)}</pre>}
      {view === 'paste' && (
        <div className="stack" style={{ gap: '0.4rem' }}>
          <textarea className="input mono" rows={8} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder="Paste Muse's JSON reply here (code fences are fine)" />
          <div className="row">
            <button className="btn primary" disabled={!pasted.trim()} onClick={async () => {
              const out = await importText(slot, pasted)
              setMsg(out === 'imported' ? 'Imported.' : out === 'empty' ? 'That is still the empty form.' : out === 'duplicate' ? 'Already imported.' : 'Not imported: see the problems above.')
              if (out === 'imported') void reconcile('paste')
            }}>Import</button>
            {msg && <span className="small">{msg}</span>}
          </div>
        </div>
      )}
      <span className="faint small mono">{slot.promptPath}</span>
    </div>
  )
}

export default function Speak() {
  const loop = useLoopStatus()
  useStore((s) => s.slots)
  const slots = visibleSlots()
  const credits = useStore((s) => s.credits)
  const pending = useMemo(() => Object.values(credits).filter((c) => c.status === 'pending'), [credits])
  const todays = slots.filter((x) => x.studyDate === today() && x.kind !== 'maintenance')
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <h1>Speak with Muse</h1>
      <div className="card stack" style={{ gap: '0.6rem' }}>
        <p>
          Open Muse and say <b>“Let's continue my Telugu.”</b> Muse reads <code>Speaking/CURRENT.json</code> in your Lattice folder, takes the next unused session, and writes its
          observations back. You can talk several times a day; each session continues from the last.
        </p>
        <p className="muted small">
          Also: “quick review”, “just talk”, “teach me the next thing”, “tell me a story”, “check me”, “slow down”, “what does that mean?”, “switch to English”, “finish and save”.
        </p>
        <div className="row small">
          <span className="muted">Folder: <span className="mono">{loop.location || 'not connected'}</span></span>
          <span className="muted">{loop.lastRun ? `checked ${new Date(loop.lastRun).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</span>
          <button className="btn" onClick={() => void reconcile('manual')} disabled={loop.state === 'working'}>{loop.state === 'working' ? 'Checking…' : 'Check for Muse results'}</button>
        </div>
        {loop.state === 'offline' && <div className="notice err small">{loop.message}</div>}
        {loop.state === 'error' && <div className="notice err small">{loop.message}</div>}
        {todays.length > 0 && todays.every((x) => x.status === 'imported') && <div className="notice small">Today's sessions are used. Another one is prepared each time Lattice is opened; untracked chat with familiar words is always fine.</div>}
      </div>
      {pending.length > 0 && (
        <div className="notice row" style={{ justifyContent: 'space-between' }}>
          <span className="small">{plural(pending.length, 'due card')} answered unaided with Muse. Count them as Good reviews?</span>
          <span className="row" style={{ gap: '0.4rem' }}>
            <button className="btn primary" onClick={() => resolveCredits(pending.map((c) => c.key), true)}>Apply</button>
            <button className="btn ghost" onClick={() => resolveCredits(pending.map((c) => c.key), false)}>Not now</button>
          </span>
        </div>
      )}
      {slots.length === 0 && <p className="muted">Preparing sessions…</p>}
      {slots.map((x) => <SlotCard key={x.sessionId} slot={x} />)}
    </div>
  )
}
