import { useEffect, useMemo, useRef, useState } from 'react'
import { CURRICULUM } from '../../core/content'
import { buildSession, PART_LABEL, sessionEvent, sessionsOn, turnEvidence, type SpeakMark, type SpeakSession, type SpeakTurn } from '../../core/speaking'
import { localDate } from '../../core/time'
import { tutorBrief } from '../../core/tutorBrief'
import { hasVoice, say, sayAll } from '../../io/audio'
import { getState, recordLearning, timeZone, useStore } from '../../state/store'
import { Bar, plural, Te } from '../kit'
import { href } from '../router'
import { useToday } from '../useToday'

const MARKS: [SpeakMark, string, string][] = [
  ['right', 'Got it', 'primary'],
  ['close', 'Close', ''],
  ['missed', 'Missed', 'ghost'],
]

function Bubble({ rom, te, en, who, showText }: { rom: string; te: string; en?: string; who?: string; showText: boolean }) {
  return (
    <div className={`bubble ${who === 'you' ? 'B' : 'A'}`}>
      {who && <span className="who">{who}</span>}
      {showText ? <Te rom={rom} te={te} /> : <span className="row" style={{ gap: '0.4rem' }}><button className="say" onClick={() => void say(te || rom)} aria-label="Play">▶</button><span className="faint">listen</span></span>}
      {showText && en && <span className="e">{en}</span>}
    </div>
  )
}

function Turn({ turn, n, total, showText, onMark }: { turn: SpeakTurn; n: number; total: number; showText: boolean; onMark: (m: SpeakMark) => void }) {
  const autoplay = useStore((s) => s.settings.autoplay)
  const [revealed, setRevealed] = useState(turn.kind === 'repeat')
  const heard = turn.context.map((l) => l.te || l.rom)
  const answer = turn.answer.te || turn.answer.rom
  const playContext = () => (heard.length ? sayAll(heard, 500) : Promise.resolve())

  useEffect(() => {
    if (!autoplay) return
    if (turn.kind === 'repeat') void say(answer)
    else void playContext()
  }, [turn.id])

  const reveal = () => {
    setRevealed(true)
    if (autoplay) void say(answer)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        reveal()
      } else if (revealed && turn.kind === 'repeat' && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        onMark('right')
      } else if (revealed && turn.kind !== 'repeat' && ['1', '2', '3'].includes(e.key)) onMark(MARKS[Number(e.key) - 1][0])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, turn.id])

  const unit = CURRICULUM.units.find((u) => u.id === turn.unitId)
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="spread">
        <span className="section-title">{PART_LABEL[turn.kind]}{unit?.gate ? ` · Unit ${unit.code}` : ''}</span>
        <span className="muted small">{n} of {total}</span>
      </div>
      <Bar value={n - 1} max={total} />
      {turn.scene && (
        <div className="notice small">
          <b>{turn.scene.title}.</b> {turn.scene.context} You're speaker {turn.scene.you}; the app plays the other part.
        </div>
      )}
      <div className="card stack speak-card" style={{ gap: '0.9rem' }}>
        {turn.context.length > 0 && (
          <div className="convo">
            {turn.context.map((l, k) => (
              <Bubble key={k} rom={l.rom} te={l.te} en={turn.kind === 'say' ? '' : l.en} who={l.speaker ?? (turn.kind === 'say' ? 'change this' : undefined)} showText={showText || turn.kind === 'say'} />
            ))}
          </div>
        )}
        <div className="speak-cue">{turn.cue}</div>
        {!revealed && <p className="faint small" style={{ margin: 0 }}>Say your answer out loud first, then reveal it.</p>}
        {revealed && (
          <div className="stack speak-answer" style={{ gap: '0.35rem' }}>
            <Te rom={turn.answer.rom} te={turn.answer.te} big />
            {turn.answer.en && <span className="muted">{turn.answer.en}</span>}
            {turn.also.length > 0 && <span className="faint small">Also right: {turn.also.join(' · ')}</span>}
            {turn.open && <span className="faint small">One possible answer: yours is right if it answers the question with the right ending.</span>}
          </div>
        )}
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        {heard.length > 0 && <button className="btn" onClick={() => void playContext()}>▶ Hear it again</button>}
        {revealed && <button className="btn" onClick={() => void say(answer)}>▶ Answer</button>}
        {revealed && <button className="btn" onClick={() => void say(answer, 0.6)}>Slower</button>}
      </div>
      <div className="row" style={{ justifyContent: 'center' }}>
        {!revealed && <button className="btn primary big" onClick={reveal}>Show answer</button>}
        {revealed && turn.kind === 'repeat' && <button className="btn primary big" onClick={() => onMark('right')}>Next</button>}
        {revealed && turn.kind !== 'repeat' && MARKS.map(([m, label, cls]) => (
          <button key={m} className={`btn big ${cls}`} onClick={() => onMark(m)}>{label}</button>
        ))}
      </div>
      {revealed && turn.kind !== 'repeat' && <p className="faint small" style={{ textAlign: 'center', margin: 0 }}>Close = right idea, a small slip (an ending, a sound).</p>}
    </div>
  )
}

function Results({ session, marks, onAgain }: { session: SpeakSession; marks: Record<string, SpeakMark>; onAgain: () => void }) {
  const scored = session.turns.filter((t) => t.kind !== 'repeat')
  const count = (m: SpeakMark) => scored.filter((t) => marks[t.id] === m).length
  const toWork = scored.filter((t) => marks[t.id] && marks[t.id] !== 'right')
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="card stack" style={{ gap: '0.35rem' }}>
        <h2 style={{ margin: 0 }}>✓ Session done</h2>
        <p className="muted" style={{ margin: 0 }}>{count('right')} got it · {count('close')} close · {count('missed')} missed</p>
      </div>
      {toWork.length > 0 && (
        <div className="card stack" style={{ gap: '0.6rem' }}>
          <h3>Worth another go</h3>
          {toWork.map((t) => (
            <div key={t.id} className="stack" style={{ gap: '0.15rem' }}>
              <span className="small muted">{t.cue}</span>
              <Te rom={t.answer.rom} te={t.answer.te} />
            </div>
          ))}
          <span className="faint small">These come back first in your next session. Typing them in Practise counts toward the unit's check.</span>
        </div>
      )}
      <div className="row">
        <button className="btn primary" onClick={onAgain}>Another session</button>
        <a className="btn" href={href('practice')}>Practise (typed)</a>
        <a className="btn ghost" href={href('')}>Back to Today</a>
      </div>
    </div>
  )
}

function Brief() {
  const t = useToday()
  const [copied, setCopied] = useState(false)
  const text = useMemo(() => (t ? tutorBrief(CURRICULUM, t.m, t.packet, getState()) : ''), [t?.m, t?.packet])
  return (
    <details className="card">
      <summary>Practise with another AI tutor (optional)</summary>
      <div className="stack" style={{ gap: '0.6rem', marginTop: '0.75rem' }}>
        <p className="small muted" style={{ margin: 0 }}>
          For free conversation, paste this brief into Muse or any AI chat. It lists only the words and endings you've learned, so the tutor stays at your level.
          Nothing comes back into Lattice: it's extra practice.
        </p>
        <div className="row">
          <button
            className="btn primary"
            onClick={() => {
              void navigator.clipboard.writeText(text).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 2000)
              })
            }}
          >
            {copied ? 'Copied ✓' : 'Copy the brief'}
          </button>
        </div>
        <pre className="prompt-md">{text}</pre>
      </div>
    </details>
  )
}

export default function Speak() {
  const t = useToday()
  const [session, setSession] = useState<SpeakSession | null>(null)
  const [i, setI] = useState(0)
  const [marks, setMarks] = useState<Record<string, SpeakMark>>({})
  const [finished, setFinished] = useState(false)
  const [showText, setShowText] = useState(true)
  const [seed, setSeed] = useState(() => Date.now().toString(36))
  const answered = useRef(new Set<string>())
  const events = useStore((s) => s.events)
  const tz = timeZone()
  const done = useMemo(() => (t ? sessionsOn(getState(), t.date, (iso) => localDate(iso, tz)) : []), [events, t?.date])

  if (!t) return <p className="muted">Getting today ready…</p>

  const start = () => {
    const s = buildSession({ cur: CURRICULUM, state: getState(), mastery: t.m, packet: t.packet, seed: `${t.date}:${seed}`, index: done.length })
    setSeed(Date.now().toString(36))
    answered.current = new Set()
    setSession(s)
    setI(0)
    setMarks({})
    setFinished(false)
    window.scrollTo(0, 0)
  }

  const mark = (m: SpeakMark) => {
    if (!session) return
    const turn = session.turns[i]
    const at = new Date().toISOString()
    const ev = turnEvidence(session, turn, m, at, !answered.current.has(turn.promptId))
    answered.current.add(turn.promptId)
    const next = { ...marks, [turn.id]: m }
    setMarks(next)
    if (i + 1 < session.turns.length) {
      recordLearning(ev)
      setI(i + 1)
    } else {
      const scored = session.turns.filter((x) => x.kind !== 'repeat')
      const n = (k: SpeakMark) => scored.filter((x) => next[x.id] === k).length
      recordLearning(ev, [sessionEvent(session, { right: n('right'), close: n('close'), missed: n('missed') }, at)])
      setFinished(true)
    }
  }

  if (session && finished) return <Results session={session} marks={marks} onAgain={start} />

  if (session) {
    const turn = session.turns[i]
    return (
      <div className="stack" style={{ gap: '1rem' }}>
        <div className="spread">
          <h1>Speak</h1>
          <label className="row small muted" style={{ gap: '0.35rem' }}>
            <input type="checkbox" checked={!showText} onChange={(e) => setShowText(!e.target.checked)} /> Listen only
          </label>
        </div>
        <Turn key={turn.id} turn={turn} n={i + 1} total={session.turns.length} showText={showText} onMark={mark} />
        <button className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setSession(null)}>End session</button>
      </div>
    )
  }

  // The same seed as Start, so the preview describes the session you'll get.
  const preview = buildSession({ cur: CURRICULUM, state: getState(), mastery: t.m, packet: t.packet, seed: `${t.date}:${seed}`, index: done.length })
  const parts = (['repeat', 'say', 'roleplay', 'respond'] as const).map((k) => [k, preview.turns.filter((x) => x.kind === k)] as const).filter(([, xs]) => xs.length)
  const scene = preview.turns.find((x) => x.scene)?.scene
  const units = preview.unitIds.map((id) => CURRICULUM.units.find((u) => u.id === id)).filter((u) => u?.gate)
  const bonus = t.packet.bonus?.unitIds ?? []
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <h1>Speak</h1>
      <div className="card stack" style={{ gap: '0.75rem' }}>
        <div className="spread">
          <span className="section-title">{done.length ? 'Another speaking session' : "Today's speaking session"}</span>
          <span className="muted small">~{Math.max(5, Math.round(preview.turns.length * 0.9))} min</span>
        </div>
        <h2 style={{ margin: 0 }}>
          {units.map((u) => `Unit ${u!.code}${bonus.includes(u!.id) ? ' (bonus)' : ''}`).join(' + ') || 'Review'}
          {units.at(-1) ? `: ${units.at(-1)!.title}` : ''}
        </h2>
        <ol className="speak-parts">
          {parts.map(([k, xs]) => (
            <li key={k}>
              <b>{PART_LABEL[k]}</b>{' '}
              <span className="muted">
                {k === 'repeat' ? 'hear a line and say it back' : k === 'say' ? `${plural(xs.length, 'sentence')} to say in Telugu` : k === 'roleplay' ? `${scene?.title ?? 'a dialogue'}: you play one part` : `${plural(xs.length, 'question')} to answer`}
              </span>
            </li>
          ))}
        </ol>
        <p className="small muted" style={{ margin: 0 }}>
          Say each answer out loud, then reveal it and mark yourself. These count toward words and forms you can use; a unit's check still needs typed answers.
          {done.length > 0 ? ' Another session brings back what you missed, then new sentences, and switches your role-play part.' : ''}
        </p>
        {!hasVoice() && <span className="notice small">No Telugu voice on this device: the lines will show as text only.</span>}
        <div className="row">
          <button className="btn primary big" onClick={start}>{done.length ? 'Start another' : 'Start'}</button>
          {done.length > 0 && <span className="good small">✓ {plural(done.length, 'session')} done today</span>}
        </div>
      </div>
      <Brief />
    </div>
  )
}
