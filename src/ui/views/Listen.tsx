import { useEffect, useRef, useState } from 'react'
import { CURRICULUM } from '../../core/content'
import { inputCoverage } from '../../core/drills'
import type { Assistance, Evidence } from '../../core/types'
import { hasVoice, say, sayAll } from '../../io/audio'
import { shadowLibrary } from '../../core/packet'
import { addFreeShadowRep, addFreeShadowSeconds, addListenSeconds, addShadowRep, getState, recordLearning, today, useMastery, useStore } from '../../state/store'
import { Seg, Te } from '../kit'
import { go, href } from '../router'
import { useToday } from '../useToday'

function Player({ assetId }: { assetId: string }) {
  const a = CURRICULUM.inputs[assetId]
  const m = useMastery()
  const [showTe, setShowTe] = useState(false)
  const [showEn, setShowEn] = useState(false)
  const [answers, setAnswers] = useState<Record<string, number>>({})
  const [playing, setPlaying] = useState(false)
  const [session] = useState(() => `input:${assetId}:${Date.now().toString(36)}`)
  const opened = useRef(Date.now())
  useEffect(() => () => addListenSeconds(Math.min(600, (Date.now() - opened.current) / 1000)), [])
  if (!a) return null
  const cov = inputCoverage(CURRICULUM, assetId, m)
  const play = async (rate = 0.85) => {
    setPlaying(true)
    if (rate < 0.85) for (const l of a.lines) await say(l.te, rate)
    else await sayAll(a.lines.map((l) => l.te))
    setPlaying(false)
  }
  const support: Assistance = showEn ? 'model' : showTe ? 'rephrase' : 'none'
  const allDone = a.questions.every((q) => answers[q.id] !== undefined)

  const answer = (qid: string, k: number) => {
    const q = a.questions.find((x) => x.id === qid)!
    const next = { ...answers, [qid]: k }
    setAnswers(next)
    const at = new Date().toISOString()
    const evs: Evidence[] = q.targetIds.map((t) => ({
      id: `${session}:${q.id}:${t}`, sessionId: session, promptId: q.id, targetId: t, skill: 'recognition',
      modality: hasVoice() && !showTe ? 'audio' : 'text', outcome: k === q.answer ? 'correct' : 'incorrect', assistance: support, novel: false,
      errorTags: k === q.answer ? [] : ['meaning'], confidence: 'high', at, source: 'input', trust: 'planned', first: true, shape: 'listen',
    }))
    const finished = a.questions.every((x) => next[x.id] !== undefined)
    recordLearning(evs, finished ? [{ id: `listened:${assetId}:${today()}`, at, type: 'listened', targetId: assetId, source: 'input', sessionId: session }] : [])
  }

  return (
    <div className="card stack" style={{ gap: '0.9rem' }}>
      <div className="spread">
        <div className="stack" style={{ gap: '0.1rem' }}>
          <span className="section-title">{a.kind === 'micro' ? 'Micro-dialogue' : a.kind === 'cumulative' ? 'Cumulative dialogue' : 'Recap'}</span>
          <h2>{a.title}</h2>
        </div>
        <span className="muted small" title="Headwords in this clip you have met">{cov.known}/{cov.total} words met</span>
      </div>
      <p className="muted">{a.context}</p>
      <div className="row">
        <button className="btn primary big" disabled={playing} onClick={() => void play()}>▶ {playing ? 'Playing…' : 'Listen'}</button>
        <button className="btn" disabled={playing} onClick={() => void play(0.65)}>Slower</button>
        {!hasVoice() && <span className="faint small">No Telugu voice on this device: read the script aloud, or have Muse read it.</span>}
      </div>
      <div className="row">
        <Seg value={showTe ? 'on' : 'off'} options={[['off', 'Telugu hidden'], ['on', 'Show Telugu']]} onChange={(v) => setShowTe(v === 'on')} />
        <Seg value={showEn ? 'on' : 'off'} options={[['off', 'English hidden'], ['on', 'Show English']]} onChange={(v) => setShowEn(v === 'on')} />
      </div>
      {(showTe || showEn || allDone) && (
        <div className="convo">
          {a.lines.map((l, k) => (
            <div key={k} className={`bubble ${l.speaker}`}>
              <span className="who">{l.speaker}</span>
              {(showTe || allDone) && <Te rom={l.rom} te={l.te} />}
              {(showEn || allDone) && <span className="e">{l.en}</span>}
            </div>
          ))}
        </div>
      )}
      <div className="stack" style={{ gap: '0.75rem' }}>
        <span className="section-title">Questions {support !== 'none' && <span className="faint">(with the text shown, these count as supported)</span>}</span>
        {a.questions.map((q) => {
          const got = answers[q.id]
          return (
            <div key={q.id} className="stack" style={{ gap: '0.35rem' }}>
              <span>{q.prompt}</span>
              <div className="choices">
                {q.options.map((o, k) => (
                  <button key={o} disabled={got !== undefined} className={`choice ${got === undefined ? '' : k === q.answer ? 'right' : k === got ? 'wrong' : ''}`} onClick={() => answer(q.id, k)}>
                    {o}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      {allDone && (
        <div className="row">
          <span className="good">Done. It comes back as a familiar replay later.</span>
          <a className="btn" href={href('speak')}>Talk about it with Muse</a>
        </div>
      )}
    </div>
  )
}

const NO_REPS: Record<string, number> = {}

function Shadow({ ids }: { ids: string[] }) {
  const items = useStore((s) => s.items)
  const shadowReps = useStore((s) => s.shadowReps)
  const repsToday = shadowReps.date === today() ? shadowReps.reps : NO_REPS
  const autoplay = useStore((s) => s.settings.autoplay)
  const [pick, setPick] = useState<string | null>(null)
  const current = pick ?? ids.find((id) => (repsToday[id] ?? 0) < 3) ?? null
  const item = current ? items[current] : undefined
  useEffect(() => {
    if (item && autoplay) void say(item.target)
  }, [current])
  if (!ids.length) return <div className="card flash"><h2>Nothing to shadow yet</h2><p className="muted">Shadowing uses sentences you've already started, never unseen ones.</p></div>
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      {item ? (
        <div className="card flash">
          <div className="prompt-te sentence">{item.target}</div>
          <div className="rom">{item.rom}</div>
          <hr />
          <div className="prompt-en" style={{ fontSize: '1.2rem' }}>{item.en}</div>
          <p className="faint small">Hear it, then say it along at the same pace, with the meaning in mind. Rep {Math.min((repsToday[item.id] ?? 0) + 1, 3)} of 3.</p>
        </div>
      ) : (
        <div className="card flash">
          <div style={{ fontSize: '2.5rem' }}>✓</div>
          <h2>Shadowing done for today</h2>
          <p className="muted">Got spare time? <a href={href('listen', 'free')}>Free shadowing</a> lets you keep going with any sentence you've started.</p>
        </div>
      )}
      {item && (
        <div className="row" style={{ justifyContent: 'center' }}>
          <button className="btn big" onClick={() => void say(item.target)}>▶ Hear it</button>
          <button className="btn primary big" onClick={() => { addShadowRep(item.id); if (pick && (repsToday[pick] ?? 0) + 1 >= 3) setPick(null) }}>Said it</button>
        </div>
      )}
      <div className="stack" style={{ gap: '0.3rem' }}>
        {ids.map((id) => (
          <button key={id} className={`shadow-row ${id === current ? 'on' : ''}`} onClick={() => setPick(id)}>
            <span>{items[id]?.rom}</span>
            <span className="muted small">{(repsToday[id] ?? 0) >= 3 ? '✓' : `${repsToday[id] ?? 0}/3`}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

const REPS_EACH = 3

/** Open-ended shadowing for spare time: any sentence you've started, least shadowed first. Effort only. */
function FreeShadow() {
  const s = useStore((x) => x)
  const autoplay = useStore((x) => x.settings.autoplay)
  // The order is fixed when the page opens, so sentences don't jump around as you rep them.
  const [library] = useState(() => shadowLibrary(CURRICULUM, getState(), getState().shadowTotals))
  const [unit, setUnit] = useState<string>('all')
  const [i, setI] = useState(0)
  const [reps, setReps] = useState(0)
  const [session, setSession] = useState(0)
  const [hideText, setHideText] = useState(false)
  const [showEn, setShowEn] = useState(true)
  const [looping, setLooping] = useState(false)
  const loopRef = useRef(false)
  const opened = useRef(Date.now())
  useEffect(() => () => {
    loopRef.current = false
    addFreeShadowSeconds(Math.min(3600, (Date.now() - opened.current) / 1000))
  }, [])
  const units = CURRICULUM.units.filter((u) => library.some((x) => x.unitId === u.id))
  const list = library.filter((x) => unit === 'all' || x.unitId === unit)
  const id = list.length ? list[i % list.length].id : undefined
  const item = id ? s.items[id] : undefined
  useEffect(() => {
    if (item && autoplay) void say(item.target)
  }, [id])
  const stopLoop = () => {
    loopRef.current = false
    setLooping(false)
  }
  const next = () => {
    stopLoop()
    setReps(0)
    setI((n) => n + 1)
  }
  const loop = async () => {
    if (!item) return
    if (loopRef.current) return stopLoop()
    loopRef.current = true
    setLooping(true)
    while (loopRef.current) {
      await say(item.target)
      // A gap as long as the sentence, to say it back.
      await new Promise((r) => setTimeout(r, 1200 + item.target.length * 80))
    }
  }
  const total = (id && s.shadowTotals[id]) ?? 0
  if (!library.length) return <div className="card flash"><h2>Nothing to shadow yet</h2><p className="muted">Shadowing uses sentences you've already started, never unseen ones.</p></div>
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <p className="muted small" style={{ margin: 0 }}>
        Extra shadowing for spare time: every sentence you've started. It's for your ear and mouth, so it doesn't count toward today's tasks or your progress numbers.
      </p>
      <div className="spread">
        <select value={unit} onChange={(e) => { stopLoop(); setUnit(e.target.value); setI(0); setReps(0) }} aria-label="Which sentences">
          <option value="all">All units ({library.length})</option>
          {units.map((u) => <option key={u.id} value={u.id}>Unit {u.code} ({library.filter((x) => x.unitId === u.id).length})</option>)}
        </select>
        <span className="muted small">{session} rep{session === 1 ? '' : 's'} this session</span>
      </div>
      {item && (
        <div className="card flash">
          {hideText ? <div className="prompt-te sentence faint">· · ·</div> : <><div className="prompt-te sentence">{item.target}</div><div className="rom">{item.rom}</div></>}
          {showEn && <><hr /><div className="prompt-en" style={{ fontSize: '1.2rem' }}>{item.en}</div></>}
          <p className="faint small">
            Sentence {(i % list.length) + 1} of {list.length} · rep {Math.min(reps + 1, REPS_EACH)} of {REPS_EACH}
            {total ? ` · ${total} rep${total === 1 ? '' : 's'} all-time` : ''}
          </p>
        </div>
      )}
      {item && (
        <>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button className="btn big" onClick={() => { stopLoop(); void say(item.target) }}>▶ Hear it</button>
            <button className="btn big" onClick={() => { stopLoop(); void say(item.target, 0.6) }}>Slower</button>
            <button className={`btn big ${looping ? 'on' : ''}`} onClick={() => void loop()} aria-pressed={looping}>{looping ? '■ Stop loop' : '↻ Loop'}</button>
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <button
              className="btn primary big"
              onClick={() => {
                addFreeShadowRep(item.id)
                setSession((n) => n + 1)
                if (reps + 1 >= REPS_EACH) next()
                else setReps(reps + 1)
              }}
            >
              Said it
            </button>
            <button className="btn ghost big" onClick={next}>Next sentence</button>
          </div>
          <div className="row" style={{ justifyContent: 'center' }}>
            <label className="row small muted" style={{ gap: '0.35rem' }}><input type="checkbox" checked={hideText} onChange={(e) => setHideText(e.target.checked)} /> Hide the Telugu (listen only)</label>
            <label className="row small muted" style={{ gap: '0.35rem' }}><input type="checkbox" checked={showEn} onChange={(e) => setShowEn(e.target.checked)} /> Show the meaning</label>
          </div>
        </>
      )}
    </div>
  )
}

export default function Listen({ tab, assetId }: { tab?: string; assetId?: string }) {
  const t = useToday()
  // The clip chosen when the page opened stays put after it's finished (so its transcript shows).
  const [opened] = useState(() => {
    const heardNow = new Set(Object.values(getState().events).filter((e) => e.type === 'listened').map((e) => e.targetId))
    return t?.packet.inputIds.find((id) => !heardNow.has(id)) ?? t?.packet.inputIds[0]
  })
  if (!t) return <p className="muted">Getting today ready…</p>
  const heard = new Set(Object.values(getState().events).filter((e) => e.type === 'listened').map((e) => e.targetId))
  const library = Object.values(CURRICULUM.inputs).filter((a) => heard.has(a.id) && !t.packet.inputIds.includes(a.id))
  const current = assetId ?? opened ?? t.packet.inputIds[0]
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="spread">
        <h1>Listen</h1>
        <Seg value={tab === 'shadow' || tab === 'free' ? tab : 'input'} options={[['input', 'Listen'], ['shadow', 'Shadow'], ['free', 'Free shadow']]} onChange={(v) => go('listen', v === 'input' ? '' : v)} />
      </div>
      {tab === 'free' ? (
        <FreeShadow />
      ) : tab === 'shadow' ? (
        <Shadow ids={t.packet.shadowIds} />
      ) : (
        <>
          {t.packet.inputIds.length > 1 && (
            <div className="row">
              {t.packet.inputIds.map((id) => (
                <a key={id} className={`btn ${id === current ? '' : 'ghost'}`} href={href('listen', 'clip', id)}>
                  {heard.has(id) ? '✓ ' : ''}{CURRICULUM.inputs[id]?.title}
                </a>
              ))}
            </div>
          )}
          {current ? <Player key={current} assetId={current} /> : <div className="card flash"><h2>No clip today</h2></div>}
          {library.length > 0 && (
            <details className="card">
              <summary>Familiar clips for easy replay ({library.length})</summary>
              <div className="row" style={{ marginTop: '0.75rem' }}>
                {library.map((a) => <a key={a.id} className="btn ghost" href={href('listen', 'clip', a.id)}>{a.title}</a>)}
              </div>
            </details>
          )}
        </>
      )}
    </div>
  )
}
