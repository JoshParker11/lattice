// Shadowing: hear a sentence, say it along out loud, tap. Today's set is a few sentences, a few
// reps each (Settings). "Shadow more" carries on with the next sentences when you have time.

import { useEffect, useMemo, useState } from 'react'
import { hasVoice, say } from '../game/audio'
import { ensureShadowSet, pickShadowSet, shadowSetFor } from '../lib/daily'
import { href } from '../lib/router'
import { addShadowRep, dateKey, getState, useStore } from '../lib/store'

export default function Shadow({ more }: { more?: boolean }) {
  useEffect(() => ensureShadowSet(), [])
  const state = useStore((s) => s)
  const repsEach = state.settings.shadowReps
  const ids = useMemo(() => {
    const today = shadowSetFor(getState())
    if (!more) return today
    // More: the next sentences after today's set, in the same order of need.
    const n = state.settings.shadowSentences
    return pickShadowSet(getState(), n * 3).filter((id) => !today.includes(id)).slice(0, n)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [more, state.days[dateKey()]?.shadowSet])
  const reps = state.shadowReps.date === dateKey() ? state.shadowReps.reps : {}
  const dayTotal = state.days[dateKey()]?.shadow ?? 0
  const target = shadowSetFor(state).length * repsEach
  const [pick, setPick] = useState<string | null>(null)
  const current = pick ?? ids.find((id) => (reps[id] ?? 0) < repsEach) ?? null
  const item = current ? state.items[current] : undefined
  const setDone = ids.every((id) => (reps[id] ?? 0) >= repsEach)

  useEffect(() => {
    if (item && state.settings.autoplay) void say(item.target)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current])

  if (!ids.length) {
    return (
      <div className="review-wrap">
        <div className="card flash">
          <h2>Nothing to shadow yet</h2>
          <p className="muted">Shadowing uses your lessons' sentences. Load a lesson first.</p>
        </div>
      </div>
    )
  }

  const rep = () => {
    if (!current) return
    addShadowRep(current)
    if (pick && (reps[pick] ?? 0) + 1 >= repsEach) setPick(null)
  }

  return (
    <div className="review-wrap">
      <div className="stack" style={{ gap: '0.5rem' }}>
        <div className="spread small muted">
          <span>{more ? 'Shadow more' : "Today's shadowing"} · hear it, say it along, out loud</span>
          <span>
            {Math.min(dayTotal, target)} of {target} reps{dayTotal > target ? ` · +${dayTotal - target} extra` : ''}
          </span>
        </div>
        <div className="progress">
          <div style={{ width: `${target ? Math.min(100, (100 * dayTotal) / target) : 100}%` }} />
        </div>
      </div>

      {item ? (
        <div className="card flash">
          <div className="prompt-te sentence">{item.target || item.rom}</div>
          {item.target && <div className="rom">{item.rom}</div>}
          <hr />
          <div className="prompt-en" style={{ fontSize: '1.2rem' }}>{item.en}</div>
          {item.gloss && <p className="muted small">{item.gloss}</p>}
          <p className="faint small" style={{ marginTop: '0.75rem' }}>
            Rep {Math.min((reps[item.id] ?? 0) + 1, repsEach)} of {repsEach}
            {!hasVoice() && ' · no Telugu voice on this device: read it aloud from the script'}
          </p>
        </div>
      ) : (
        <div className="card flash">
          <div style={{ fontSize: '2.5rem' }}>✓</div>
          <h2>{more ? 'Those are done too' : "Today's shadowing is done"}</h2>
          <p className="muted">{dayTotal} reps today.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <a className="btn primary" href={href('')}>
              Back to Today
            </a>
            <a className="btn ghost" href={href('shadow', 'more')}>
              Shadow more
            </a>
          </div>
        </div>
      )}

      {item && (
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn big" onClick={() => void say(item.target)}>
            ▶ Hear it
          </button>
          <button className="btn primary big" onClick={rep}>
            Said it
          </button>
        </div>
      )}

      <div className="stack" style={{ gap: '0.3rem' }}>
        {ids.map((id) => {
          const it = state.items[id]
          const n = reps[id] ?? 0
          return (
            <button key={id} className={`shadow-row ${id === current ? 'on' : ''}`} onClick={() => setPick(id)}>
              <span>{it?.rom}</span>
              <span className="muted small">{n >= repsEach ? '✓' : `${n}/${repsEach}`}</span>
            </button>
          )
        })}
        {setDone && item && <p className="muted small">Set done: extra reps still count toward today.</p>}
      </div>
    </div>
  )
}
