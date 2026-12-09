import { useEffect, useMemo, useRef, useState } from 'react'
import { CURRICULUM, targetLabel } from '../../core/content'

import GateCard, { openGateUnit } from '../GateCard'
import { checkAnswer, drillSet, retestFor, type AnswerResult, type DrillMode } from '../../core/drills'
import type { Assistance, Evidence, Probe } from '../../core/types'
import { hasVoice, say } from '../../io/audio'
import { getState, recordLearning, useMastery } from '../../state/store'
import { Bar, Seg, Te } from '../kit'
import { go, href } from '../router'
import { useToday } from '../useToday'

const RUNGS: { a: Assistance; label: string }[] = [
  { a: 'rephrase', label: 'Which contrast?' },
  { a: 'choice', label: 'Two choices' },
  { a: 'cue', label: 'First word' },
  { a: 'model', label: 'Show me' },
]

interface Done {
  probe: Probe
  result: AnswerResult
  assistance: Assistance
  answer: string
  self?: boolean
}

function hintText(p: Probe, rung: number): string {
  const c = p.check
  if (!c) return ''
  const cells = p.targetIds.map((t) => CURRICULUM.cells[t]).filter(Boolean)
  if (rung === 0) return cells.length ? `Think: ${cells.map((x) => x.label).join(' · ')}. ${CURRICULUM.constructions[cells[0].constructionId]?.rule ?? ''}` : 'Who is doing it, and when?'
  if (rung === 1) {
    const f = CURRICULUM.forms[c.verb]
    const rival = Object.entries(CURRICULUM.forms).find(([rom, x]) => rom !== c.verb && x.lexemeId === f?.lexemeId && x.tense === f?.tense && !!x.neg === !!f?.neg && !!x.question === !!f?.question)?.[0]
    return `The verb is ${[c.verb, rival].filter(Boolean).sort().join(' or ')}.`
  }
  if (rung === 2) return `Starts with: ${p.expected[0].split(' ')[0]} …`
  return `${p.expected[0]}  (${p.en ?? ''})`
}

export default function Practice({ mode: routeMode, target, unitId }: { mode?: string; target?: string; unitId?: string }) {
  const t = useToday()
  const m = useMastery()
  const mode: DrillMode = routeMode === 'check' ? 'check' : routeMode === 'repair' ? 'repair' : routeMode === 'gate' ? 'gate' : 'practice'
  const gateUnit = mode === 'gate' ? CURRICULUM.units.find((u) => u.id === unitId) : undefined
  const [round, setRound] = useState(0)
  const session = useMemo(() => `drill:${mode}:${Date.now().toString(36)}:${round}`, [mode, round])
  const initial = useMemo(() => {
    if (!t) return []
    const answered = new Set(Object.values(getState().evidence).map((e) => e.promptId))
    return drillSet({ cur: CURRICULUM, units: gateUnit ? [gateUnit] : t.units.filter((u) => u.gate), packet: t.packet, mastery: m, answered, mode, seed: session, targets: target ? [target] : undefined })
    // Built once per round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.packet.packetId, mode, target, session, gateUnit?.id])
  const [queue, setQueue] = useState<Probe[]>([])
  const [i, setI] = useState(0)
  const [done, setDone] = useState<Done[]>([])
  const [answer, setAnswer] = useState('')
  const [rung, setRung] = useState(-1)
  const [result, setResult] = useState<AnswerResult | null>(null)
  const [revealedSelf, setRevealedSelf] = useState(false)
  const attempts = useRef(new Map<string, number>())
  const used = useRef(new Set<string>())
  const shownAt = useRef(Date.now())

  useEffect(() => {
    setQueue(initial)
    setI(0)
    setDone([])
    initial.forEach((p) => used.current.add(p.id))
  }, [initial])

  const p = queue[i]
  const listenFirst = p?.shape === 'listen' && hasVoice()
  useEffect(() => {
    setAnswer('')
    setRung(-1)
    setResult(null)
    setRevealedSelf(false)
    shownAt.current = Date.now()
    if (p?.givenTe && (p.shape === 'listen' || getState().settings.autoplay)) void say(p.givenTe)
  }, [p?.id, i])

  if (!t) return <p className="muted">Getting today ready…</p>
  const gated = t.units.filter((u) => u.gate)
  const unit = gateUnit ?? gated.at(-1)
  const aim = gateUnit ?? openGateUnit(t.units, m)
  const hints = mode !== 'check'

  const record = (probe: Probe, r: AnswerResult, assistance: Assistance, given: string, self = false) => {
    const n = (attempts.current.get(probe.id) ?? 0) + 1
    attempts.current.set(probe.id, n)
    const at = new Date().toISOString()
    const evs: Evidence[] = probe.targetIds.map((tid) => ({
      id: `${session}:${probe.id}:${tid}:${n}`, sessionId: session, promptId: probe.id, targetId: tid,
      skill: probe.shape === 'listen' ? 'recognition' : probe.skill, modality: probe.shape === 'listen' && hasVoice() ? 'audio' : self ? 'speech' : 'text',
      outcome: r.outcome, assistance, novel: probe.novel, errorTags: r.outcome === 'correct' ? [] : r.errorTags, confidence: 'high', at, source: 'drill',
      trust: self ? 'self' : 'planned', first: n === 1, shape: probe.shape, ...(given && { quote: given.slice(0, 200) }),
    }))
    recordLearning(evs)
    setDone((d) => [...d, { probe, result: r, assistance, answer: given, self }])
    // A miss comes back later in the round as a different sentence (never the same prompt).
    if (r.outcome !== 'correct' && mode !== 'check' && n === 1 && unit) {
      const again = retestFor(CURRICULUM, unit, probe, used.current)
      if (again) {
        used.current.add(again.id)
        setQueue((q) => [...q.slice(0, i + 4), again, ...q.slice(i + 4)])
      }
    }
  }

  const submit = (given: string | number) => {
    if (!p || result) return
    const r = checkAnswer(p, given, CURRICULUM)
    const assistance = rung < 0 ? 'none' : RUNGS[Math.min(rung, RUNGS.length - 1)].a
    record(p, r, assistance, typeof given === 'number' ? (p.options?.[given] ?? '') : given)
    setResult(r)
    if (mode === 'check') next()
  }
  const next = () => setI((x) => x + 1)

  const header = (
    <div className="stack" style={{ gap: '0.5rem' }}>
      <div className="spread">
        <h1>{mode === 'check' ? 'Independent check' : mode === 'repair' ? 'Repair' : mode === 'gate' ? "What's left" : 'Practise'}</h1>
        <Seg
          value={mode}
          options={[['practice', 'Practise'], ['check', 'Check'], ...(t.packet.repairTargetIds.length ? [['repair', 'Repair'] as [DrillMode, string]] : [])]}
          onChange={(v) => go('practice', v === 'practice' ? '' : v)}
        />
      </div>
      {target && <span className="pill">Focus: {targetLabel(target)}</span>}
      {mode === 'check' && <p className="muted small">New sentences you haven't practised: no hints, results at the end. Type each answer; each sentence can be used once.</p>}
      {mode === 'gate' && gateUnit && <p className="muted small">Aimed at what Unit {gateUnit.code} still needs. Type your answers without hints so they count.</p>}
      {mode === 'repair' && <p className="muted small">{t.packet.repairTargetIds.map((x) => `${targetLabel(x)}: ${CURRICULUM.constructions[CURRICULUM.cells[x]?.constructionId]?.rule ?? ''}`).join(' · ')}</p>}
      {queue.length > 0 && <Bar value={Math.min(i, queue.length)} max={queue.length} />}
    </div>
  )

  if (!queue.length)
    return (
      <div className="review-wrap">
        {header}
        {mode === 'check' && aim ? (
          <div className="card stack" style={{ gap: '0.75rem' }}>
            <h2>You've used every check sentence</h2>
            <p className="muted small">That's fine: Practise answers count too, as long as you type them without hints.</p>
            <GateCard unit={aim} status={m.units[aim.id]} />
          </div>
        ) : (
          <div className="card flash">
            <h2>Nothing to practise yet</h2>
            <p className="muted">Learn today's pattern first.</p>
            <a className="btn primary" href={href('learn')}>Learn</a>
          </div>
        )}
      </div>
    )

  if (!p) {
    const firsts = done.filter((d, k) => done.findIndex((x) => x.probe.id === d.probe.id) === k)
    const counts = (d: Done) => d.result.outcome === 'correct' && d.assistance === 'none' && !d.self
    const groups = [...new Set(done.map((d) => d.probe.unitId))].map((id) => ({
      unit: CURRICULUM.units.find((u) => u.id === id),
      items: done.filter((d) => d.probe.unitId === id),
    }))
    return (
      <div className="review-wrap">
        {header}
        <div className="card stack" style={{ gap: '0.9rem' }}>
          <h2>{firsts.filter(counts).length} of {firsts.length} right without help</h2>
          {groups.map(({ unit: gu, items }) => (
            <div key={gu?.id ?? 'other'} className="stack" style={{ gap: '0.4rem' }}>
              {groups.length > 1 && (
                <span className="section-title">
                  Unit {gu?.code}: {items.filter(counts).length} of {items.length} right
                </span>
              )}
              <ul className="plain stack" style={{ gap: '0.4rem' }}>
                {items.map((d, k) => (
                  <li key={k} className="small">
                    <span className={d.result.outcome === 'correct' ? 'good' : 'bad'}>{d.result.outcome === 'correct' ? '✓' : '✗'}</span> {d.probe.prompt} {d.answer && <i className="muted">“{d.answer}”</i>}
                    {d.result.outcome !== 'correct' && <span className="muted"> → {d.probe.options ? d.probe.options[d.probe.answer ?? 0] : d.probe.expected[0]}{d.result.note ? ` · ${d.result.note}` : ''}</span>}
                    {d.self ? <span className="faint"> · said aloud, doesn't count toward passing</span> : d.assistance !== 'none' && <span className="faint"> · with help, doesn't count toward passing</span>}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {aim && <GateCard unit={aim} status={m.units[aim.id]} />}
          <div className="row">
            <button className="btn" onClick={() => setRound((r) => r + 1)}>Another round</button>
            <a className="btn ghost" href={href('')}>Back to Today</a>
          </div>
        </div>
      </div>
    )
  }

  const showGiven = p.givenRom && (!listenFirst || result)
  return (
    <div className="review-wrap">
      {header}
      <div className="card stack drill" style={{ gap: '0.9rem' }}>
        <div className="spread small muted">
          <span>{p.shape === 'listen' ? 'Listening' : p.options ? 'Meaning' : p.shape === 'transform' ? 'Transform' : p.skill === 'transfer' ? 'New sentence' : 'Say it'} · {p.targetIds.every((x) => CURRICULUM.lexemes[x]) ? 'word' : p.targetIds.map((x) => targetLabel(x)).join(', ')}</span>
          <span>{i + 1} / {queue.length}</span>
        </div>
        <h2 className="prompt">{p.prompt}</h2>
        {listenFirst && !result && (
          <button className="btn big" onClick={() => void say(p.givenTe!)}>▶ Play again</button>
        )}
        {showGiven && <Te rom={p.givenRom!} te={p.givenTe} big />}
        {p.options ? (
          <div className="choices">
            {p.options.map((o, k) => (
              <button key={o} className={`choice ${result ? (k === p.answer ? 'right' : '') : ''}`} disabled={!!result} onClick={() => submit(k)}>
                {o}
              </button>
            ))}
          </div>
        ) : (
          <form className="stack" style={{ gap: '0.5rem' }} onSubmit={(e) => { e.preventDefault(); submit(answer) }}>
            <input className="input answer" autoFocus value={answer} disabled={!!result || revealedSelf} onChange={(e) => setAnswer(e.target.value)} placeholder={mode === 'check' ? 'Type it (romanized or Telugu)' : 'Type it (romanized or Telugu), or say it aloud and check yourself'} lang="te" autoComplete="off" spellCheck={false} />
            {!result && !revealedSelf && (
              <div className="row">
                <button className="btn primary" type="submit" disabled={!answer.trim()}>Check</button>
                {hints && (
                  <button type="button" className="btn ghost" onClick={() => setRung((r) => Math.min(r + 1, RUNGS.length - 1))} disabled={rung >= RUNGS.length - 1}>
                    Hint{rung >= 0 ? ` (${rung + 2}/${RUNGS.length})` : ''}
                  </button>
                )}
                {mode !== 'check' && <button type="button" className="btn ghost" onClick={() => setRevealedSelf(true)}>I said it aloud</button>}
              </div>
            )}
          </form>
        )}
        {rung >= 0 && !result && <div className="notice small">{RUNGS.slice(0, rung + 1).map((r, k) => <div key={r.a}>{hintText(p, k)}</div>)}</div>}
        {revealedSelf && !result && (
          <div className="stack" style={{ gap: '0.5rem' }}>
            <Te rom={p.expected[0]} te={p.expectedTe} big />
            <span className="muted small">{p.en}</span>
            <div className="row">
              <button className="btn primary" onClick={() => { const r: AnswerResult = { outcome: 'correct', errorTags: [], note: 'self-checked' }; record(p, r, rung < 0 ? 'none' : RUNGS[rung].a, '', true); setResult(r) }}>I had it</button>
              <button className="btn" onClick={() => { const r: AnswerResult = { outcome: 'incorrect', errorTags: ['other'], note: 'self-checked' }; record(p, r, rung < 0 ? 'none' : RUNGS[rung].a, '', true); setResult(r) }}>Not quite</button>
            </div>
            <span className="faint small">Self-checks help you practise but don't count toward opening the next unit.</span>
          </div>
        )}
        {result && mode !== 'check' && (
          <div className={`notice ${result.outcome === 'correct' ? 'ok' : 'err'}`}>
            <b>{result.outcome === 'correct' ? 'Right.' : result.outcome === 'partial' ? 'Almost.' : 'Not quite.'}</b> {result.note}
            {!p.options && (
              <div style={{ marginTop: '0.4rem' }}>
                <Te rom={p.expected[0]} te={p.expectedTe} /> <span className="small">{p.en}</span>
              </div>
            )}
          </div>
        )}
        {result && mode !== 'check' && (
          <div className="row">
            <button className="btn primary" autoFocus onClick={next}>Next</button>
            {result.outcome !== 'correct' && !p.options && <span className="faint small">It comes back in a few questions, in a new sentence.</span>}
          </div>
        )}
      </div>
    </div>
  )
}
