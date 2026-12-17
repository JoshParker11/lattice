import { useEffect, useMemo, useRef, useState } from 'react'
import { CURRICULUM, targetLabel } from '../../core/content'

import GateCard, { openGateUnit } from '../GateCard'
import { checkAnswer, drillRound, observeContrasts, retestFor, type AnswerResult, type DrillMode } from '../../core/drills'
import { interleavedRetest, type Round } from '../../core/interleave'
import type { Assistance, ContrastObservation, Evidence, PracticeContext, Probe, Unit } from '../../core/types'
import { hasVoice, say } from '../../io/audio'
import { answerCard, getState, recordLearning, useMastery } from '../../state/store'
import { cardProbe, dueQueue, isCard, probeOf, withCards, type CardProbe } from '../cards'
import { ensureToday } from '../../io/orchestrator'
import { isPassed, nextAfter } from '../../core/curriculum'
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
  /** Marked by you in "I said it aloud" (typed mode): never counts toward passing. */
  self?: boolean
  /** Graded by you after revealing the answer (recall mode): counts toward passing. */
  recall?: boolean
  diag?: ContrastObservation[]
}

/** A round in progress, kept for this tab so leaving and coming back resumes it. */
interface Saved {
  key: string
  session: string
  ids: string[]
  ctx: Record<string, PracticeContext>
  contrastIds: string[]
  reason: string
  i: number
  done: { id: string; result: AnswerResult; assistance: Assistance; answer: string; self?: boolean; recall?: boolean; diag?: ContrastObservation[] }[]
}
const SAVE_KEY = 'lattice-practice-round'
function loadSaved(key: string): Saved | null {
  try {
    const x = JSON.parse(sessionStorage.getItem(SAVE_KEY) ?? 'null') as Saved | null
    return x && x.key === key && x.i < x.ids.length && x.ids.every((id) => probeOf(id)) ? x : null
  } catch {
    return null
  }
}
const save = (x: Saved | null) => {
  try {
    if (x) sessionStorage.setItem(SAVE_KEY, JSON.stringify(x))
    else sessionStorage.removeItem(SAVE_KEY)
  } catch {
    /* private mode: rounds just don't resume */
  }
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
  // The separate check is gone: old links to it go to the open unit's gate round.
  const mode: DrillMode = routeMode === 'repair' ? 'repair' : routeMode === 'gate' ? 'gate' : 'practice'
  const gateUnit = mode === 'gate' ? CURRICULUM.units.find((u) => u.id === unitId) : undefined
  const [round, setRound] = useState(0)
  const saveKey = `${t?.packet.localDate ?? ''}|${mode}|${target ?? ''}|${gateUnit?.id ?? ''}`
  const resumed = useMemo(() => (round === 0 && t ? loadSaved(saveKey) : null), [saveKey, round, t?.packet.localDate])
  const session = useMemo(() => resumed?.session ?? `drill:${mode}:${Date.now().toString(36)}:${round}`, [mode, round, resumed])
  const plan: Round = useMemo(() => {
    if (!t) return { probes: [], ctx: {}, contrastIds: [], reason: '' }
    if (resumed) return { probes: resumed.ids.map((id) => probeOf(id)!), ctx: resumed.ctx, contrastIds: resumed.contrastIds, reason: resumed.reason }
    const st = getState()
    const answered = new Set(Object.values(st.evidence).map((e) => e.promptId))
    const r = drillRound({
      cur: CURRICULUM, units: gateUnit ? [gateUnit] : t.units.filter((u) => u.gate), packet: t.packet, mastery: m, answered, mode, seed: session,
      targets: target ? [target] : undefined, state: st, now: Date.now(), interleave: st.settings.interleave !== false,
    })
    // Due word cards (new words once started) ride along, so there's no separate review session.
    const n = target || mode === 'repair' ? 0 : mode === 'gate' ? 2 : 4
    const cards = r.probes.length ? dueQueue('both').slice(0, n).map((id) => cardProbe(id)).filter((x): x is CardProbe => !!x) : []
    return { ...r, probes: withCards(r.probes, cards) }
    // Built once per round (a plan revised mid-day, e.g. a unit opening, doesn't restart it).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [t?.packet.localDate, mode, target, session, gateUnit?.id])
  const initial = plan.probes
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
  const ctx = useRef<Record<string, PracticeContext>>({})
  const retests = useRef(0)
  const [revealed, setRevealed] = useState(false)
  const aimAtStart = useRef<Unit | null>(null)
  const [opened, setOpened] = useState<{ passed: Unit; next?: Unit } | null>(null)
  const advance = useRef<number | undefined>(undefined)
  const recallMode = !getState().settings.typeAnswers

  useEffect(() => {
    if (routeMode !== 'check' || !t) return
    const u = openGateUnit(t.units, m)
    go('practice', u ? 'gate' : '', u?.id ?? '')
    // Redirect once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeMode, !!t])

  useEffect(() => {
    setQueue(initial)
    setI(resumed?.i ?? 0)
    setDone((resumed?.done ?? []).map((d) => ({ ...d, probe: probeOf(d.id)! })).filter((d) => d.probe))
    ctx.current = { ...plan.ctx }
    retests.current = 0
    initial.forEach((p) => used.current.add(p.id))
    const a = t && (gateUnit ?? openGateUnit(t.units, m))
    aimAtStart.current = a && !isPassed(m.units[a.id]) ? a : null
    setOpened(null)
  }, [initial])

  // The unit this round aims at passes mid-round: open the next one now (the plan's bonus unit),
  // say so, and offer it at the end of the round instead of a trip back to Today.
  useEffect(() => {
    const u = aimAtStart.current
    if (!u || !isPassed(m.units[u.id])) return
    aimAtStart.current = null
    ensureToday()
    const nx = nextAfter(CURRICULUM, m, u)
    setOpened({ passed: u, next: nx && m.units[nx.id]?.available ? nx : undefined })
  }, [m])

  // Keep the round resumable (this tab only) until it's finished.
  useEffect(() => {
    if (!queue.length) return
    if (i >= queue.length) return save(null)
    save({ key: saveKey, session, ids: queue.map((x) => x.id), ctx: ctx.current, contrastIds: plan.contrastIds, reason: plan.reason, i: result ? i + 1 : i,
      done: done.map((d) => ({ id: d.probe.id, result: d.result, assistance: d.assistance, answer: d.answer, self: d.self, recall: d.recall, diag: d.diag })) })
  }, [queue, i, done, result])

  const p = queue[i]
  const listenFirst = p?.shape === 'listen' && hasVoice()
  useEffect(() => {
    setAnswer('')
    setRung(-1)
    setResult(null)
    setRevealedSelf(false)
    setRevealed(false)
    window.clearTimeout(advance.current)
    shownAt.current = Date.now()
    if (p?.givenTe && (p.shape === 'listen' || getState().settings.autoplay)) void say(p.givenTe)
  }, [p?.id, i])

  if (!t) return <p className="muted">Getting today ready…</p>
  const gated = t.units.filter((u) => u.gate)
  const unit = gateUnit ?? gated.at(-1)
  const aim = gateUnit ?? openGateUnit(t.units, m)
  const hints = true

  const record = (probe: Probe, r: AnswerResult, assistance: Assistance, given: string, self = false, raw?: string | number, recall = false) => {
    const n = (attempts.current.get(probe.id) ?? 0) + 1
    attempts.current.set(probe.id, n)
    const at = new Date().toISOString()
    const attemptId = `${session}:${probe.id}:${n}`
    const pc = ctx.current[probe.id]
    // Which alternative was chosen, once per answer (on its first row), never for self-checks.
    const diag = !self && raw !== undefined ? observeContrasts(CURRICULUM, probe, raw, r, Object.keys(CURRICULUM.practice?.[probe.id]?.members ?? {})) : []
    const evs: Evidence[] = probe.targetIds.map((tid, k) => {
      const outcome = r.targets?.[tid] ?? r.outcome
      return {
        id: `${session}:${probe.id}:${tid}:${n}`, sessionId: session, promptId: probe.id, targetId: tid,
        skill: probe.shape === 'listen' ? 'recognition' : probe.skill, modality: probe.shape === 'listen' && hasVoice() ? 'audio' : self || recall ? 'speech' : 'text',
        outcome, assistance, novel: probe.novel, errorTags: outcome === 'correct' ? [] : r.errorTags, confidence: 'high', at, source: 'drill',
        trust: self ? 'self' : recall ? 'recall' : 'planned', first: n === 1, shape: probe.shape, ...(given && { quote: given.slice(0, 200) }),
        attemptId, ...(pc && { ctx: pc }), ...(k === 0 && diag.length && { diag }),
      }
    })
    recordLearning(evs)
    setDone((d) => [...d, { probe, result: r, assistance, answer: given, self, recall, diag }])
    // A miss comes back later in the round as a different sentence (never the same prompt).
    if (r.outcome !== 'correct' && n === 1 && unit) {
      // Mixed rounds (they come with a reason line) retest at most twice, with a new example or a matched rival.
      const mixing = !!plan.reason
      const sigs = new Set([...used.current].map((id) => CURRICULUM.practice?.[id]?.signature ?? id))
      const again = mixing
        ? retests.current < 2 ? interleavedRetest(CURRICULUM, m, probe, used.current, sigs) : null
        : retestFor(CURRICULUM, unit, probe, used.current)
      if (again) {
        retests.current++
        used.current.add(again.id)
        ctx.current[again.id] = pc ?? 'targeted'
        setQueue((q) => [...q.slice(0, i + 4), again, ...q.slice(i + 4)])
      }
    }
  }

  const submit = (given: string | number) => {
    if (!p || result) return
    const r = checkAnswer(p, given, CURRICULUM)
    const assistance = rung < 0 ? 'none' : RUNGS[Math.min(rung, RUNGS.length - 1)].a
    record(p, r, assistance, typeof given === 'number' ? (p.options?.[given] ?? '') : given, false, given)
    setResult(r)
    // Recall mode: a right tap moves on by itself; a wrong one waits so you can read the answer.
    if (recallMode && r.outcome === 'correct') advance.current = window.setTimeout(next, 650)
  }
  const next = () => {
    window.clearTimeout(advance.current)
    setI((x) => x + 1)
  }
  const reveal = () => {
    if (!p || revealed || result) return
    setRevealed(true)
    if (p.expectedTe && getState().settings.autoplay) void say(p.expectedTe)
  }
  /** Your own grade after revealing: recorded, then straight to the next question. */
  const grade = (ok: boolean) => {
    if (!p || !revealed || result) return
    if (isCard(p)) {
      const after = answerCard(p.card.id, ok ? 3 : 1, Date.now() - shownAt.current)
      setDone((d) => [...d, { probe: p, result: { outcome: ok ? 'correct' : 'incorrect', errorTags: [], note: 'self-graded' }, assistance: 'none', answer: '', recall: true }])
      // A missed word comes back a few questions later, as in Review.
      if (!ok && Date.parse(after.due) - Date.now() < 20 * 60_000) {
        const again = cardProbe(p.card.id)
        if (again) setQueue((q) => [...q.slice(0, i + 4), again, ...q.slice(i + 4)])
      }
      return next()
    }
    const r: AnswerResult = ok ? { outcome: 'correct', errorTags: [], note: 'self-graded' } : { outcome: 'incorrect', errorTags: ['other'], note: 'self-graded' }
    record(p, r, 'none', '', false, undefined, true)
    next()
  }

  // Keys: Space reveals or moves on, 1 = Missed, 2 = Got it (or 1–4 picks a choice).
  const keys = useRef<(e: KeyboardEvent) => void>(() => {})
  keys.current = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (!recallMode && !isCard(p))) return
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return
    if (!p) {
      if ((e.key === ' ' || e.key === 'Enter') && queue.length) {
        e.preventDefault()
        if (opened?.next) go('learn')
        else { save(null); setRound((x) => x + 1) }
      }
      return
    }
    const k = e.key
    if (p.options) {
      if (!result && /^[1-9]$/.test(k) && +k <= p.options.length) { e.preventDefault(); submit(+k - 1) }
      else if (result && (k === ' ' || k === 'Enter')) { e.preventDefault(); next() }
      return
    }
    if (!revealed && (k === ' ' || k === 'Enter')) { e.preventDefault(); reveal() }
    else if (revealed && k === '1') { e.preventDefault(); grade(false) }
    else if (revealed && k === '2') { e.preventDefault(); grade(true) }
  }
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e)
    window.addEventListener('keydown', h)
    return () => { window.removeEventListener('keydown', h); window.clearTimeout(advance.current) }
  }, [])

  const header = (
    <div className="stack" style={{ gap: '0.5rem' }}>
      <div className="spread">
        <h1>{mode === 'repair' ? 'Repair' : mode === 'gate' ? "What's left" : 'Practise'}</h1>
        <Seg
          value={mode}
          options={[['practice', 'Practise'], ...(t.packet.repairTargetIds.length ? [['repair', 'Repair'] as [DrillMode, string]] : [])]}
          onChange={(v) => go('practice', v === 'practice' ? '' : v)}
        />
      </div>
      {target && <span className="pill">Focus: {targetLabel(target)}</span>}
      {mode === 'practice' && plan.reason && <p className="muted small">{plan.reason}</p>}
      {mode === 'gate' && gateUnit && <p className="muted small">Aimed at what Unit {gateUnit.code} still needs{recallMode ? ', new sentences first. Say each one before you reveal it.' : '. Type your answers without hints so they count.'}</p>}
      {recallMode && <p className="faint small">Space: show the answer · 1: Missed · 2: Got it</p>}
      {opened && (
        <div className="notice ok small">
          <b>Unit {opened.passed.code} passed.</b> {opened.next ? `Unit ${opened.next.code} is open: finish this round, then learn it.` : 'Finish this round.'}
        </div>
      )}
      {mode === 'repair' && <p className="muted small">{t.packet.repairTargetIds.map((x) => `${targetLabel(x)}: ${CURRICULUM.constructions[CURRICULUM.cells[x]?.constructionId]?.rule ?? ''}`).join(' · ')}</p>}
      {queue.length > 0 && <Bar value={Math.min(i, queue.length)} max={queue.length} />}
    </div>
  )

  if (!queue.length)
    return (
      <div className="review-wrap">
        {header}
        <div className="card flash">
          <h2>Nothing to practise yet</h2>
          <p className="muted">Learn today's pattern first.</p>
          <a className="btn primary" href={href('learn')}>Learn</a>
        </div>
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
          {plan.reason && <MixSummary done={firsts} contrastIds={plan.contrastIds} />}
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
            {opened?.next && <a className="btn primary" href={href('learn')}>Learn Unit {opened.next.code} <span className="faint small">Space</span></a>}
            <button className={`btn ${opened?.next ? '' : 'primary'}`} onClick={() => { save(null); setRound((r) => r + 1) }}>Another round{opened?.next ? '' : <span className="faint small"> Space</span>}</button>
            <a className="btn ghost" href={href('')}>Back to Today</a>
          </div>
        </div>
      </div>
    )
  }

  const showGiven = p.givenRom && (!listenFirst || result || revealed)
  return (
    <div className="review-wrap">
      {header}
      <div className="card stack drill" style={{ gap: '0.9rem' }}>
        <div className="spread small muted">
          {/* The form being tested shows only after answering: naming it first would do the choosing. */}
          <span>{isCard(p) ? 'Word' : p.shape === 'listen' ? 'Listening' : p.options ? 'Meaning' : p.shape === 'transform' ? 'Transform' : p.skill === 'transfer' ? 'New sentence' : 'Say it'}{isCard(p) ? '' : p.targetIds.every((x) => CURRICULUM.lexemes[x]) ? ' · word' : result ? ` · ${p.targetIds.map((x) => targetLabel(x)).join(', ')}` : ''}</span>
          <span>{i + 1} / {queue.length}</span>
        </div>
        <h2 className="prompt">{p.prompt}</h2>
        {listenFirst && !result && !revealed && (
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
        ) : recallMode || isCard(p) ? (
          revealed ? (
            <div className="stack" style={{ gap: '0.6rem' }}>
              {isCard(p) && p.card.direction === 'recognize' ? <div className="prompt-en">{p.en}</div> : (
                <>
                  <Te rom={p.expected[0]} te={p.expectedTe} big />
                  {p.en && <span className="muted small">{p.en}</span>}
                </>
              )}
              <div className="row">
                <button className="btn big" onClick={() => grade(false)}>Missed <span className="faint small">1</span></button>
                <button className="btn primary big" autoFocus onClick={() => grade(true)}>Got it <span className="faint small">2</span></button>
              </div>
            </div>
          ) : (
            <div className="stack" style={{ gap: '0.5rem' }}>
              <span className="muted small">{isCard(p) && p.card.direction === 'recognize' ? 'Think of the meaning, then check.' : 'Say it in Telugu (aloud or in your head), then check.'}</span>
              <button className="btn primary big" autoFocus onClick={reveal}>Show answer <span className="faint small">Space</span></button>
            </div>
          )
        ) : (
          <form className="stack" style={{ gap: '0.5rem' }} onSubmit={(e) => { e.preventDefault(); submit(answer) }}>
            <input className="input answer" autoFocus value={answer} disabled={!!result || revealedSelf} onChange={(e) => setAnswer(e.target.value)} placeholder="Type it (romanized or Telugu), or say it aloud and check yourself" lang="te" autoComplete="off" spellCheck={false} />
            {!result && !revealedSelf && (
              <div className="row">
                <button className="btn primary" type="submit" disabled={!answer.trim()}>Check</button>
                {hints && (
                  <button type="button" className="btn ghost" onClick={() => setRung((r) => Math.min(r + 1, RUNGS.length - 1))} disabled={rung >= RUNGS.length - 1}>
                    Hint{rung >= 0 ? ` (${rung + 2}/${RUNGS.length})` : ''}
                  </button>
                )}
                <button type="button" className="btn ghost" onClick={() => setRevealedSelf(true)}>I said it aloud</button>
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
        {result && (
          <div className={`notice ${result.outcome === 'correct' ? 'ok' : 'err'}`}>
            <b>{result.outcome === 'correct' ? 'Right.' : result.outcome === 'partial' ? 'Almost.' : 'Not quite.'}</b> {result.note}
            {contrastNote(done.at(-1)?.diag)}
            {!p.options && (
              <div style={{ marginTop: '0.4rem' }}>
                <Te rom={p.expected[0]} te={p.expectedTe} /> <span className="small">{p.en}</span>
              </div>
            )}
          </div>
        )}
        {result && (
          <div className="row">
            <button className="btn primary" autoFocus onClick={next}>Next</button>
            {result.outcome !== 'correct' && !p.options && <span className="faint small">It comes back in a few questions, in a new sentence.</span>}
            {recallMode && <span className="faint small">Space</span>}
          </div>
        )}
      </div>
    </div>
  )
}

/** After a miss on a contrast: what was chosen, what was needed, and how to tell them apart. */
function contrastNote(diag?: ContrastObservation[]) {
  const o = diag?.find((x) => x.result === 'confused')
  if (!o) return null
  const c = CURRICULUM.contrasts[o.contrastId]
  const label = (id?: string) => c?.members.find((x) => x.id === id)?.label ?? id
  return (
    <div className="small" style={{ marginTop: '0.3rem' }}>
      You chose <b>{label(o.observedMemberId)}</b>; this needed <b>{label(o.expectedMemberId)}</b>. {c?.explanation}
    </div>
  )
}

/** How each mixed choice went this round (only choices the answers showed). */
function MixSummary({ done, contrastIds }: { done: Done[]; contrastIds: string[] }) {
  const rows = new Map<string, { right: number; n: number; mixups: Map<string, number> }>()
  for (const d of done) {
    if (d.self || d.assistance !== 'none') continue
    for (const o of d.diag ?? []) {
      if (o.result === 'unknown' || (contrastIds.length && !contrastIds.includes(o.contrastId))) continue
      const r = rows.get(o.contrastId) ?? { right: 0, n: 0, mixups: new Map() }
      r.n++
      if (o.result === 'correct') r.right++
      else {
        const k = `${o.expectedMemberId}>${o.observedMemberId}`
        r.mixups.set(k, (r.mixups.get(k) ?? 0) + 1)
      }
      rows.set(o.contrastId, r)
    }
  }
  if (!rows.size) return null
  return (
    <ul className="plain stack small" style={{ gap: '0.25rem' }}>
      {[...rows].map(([cid, r]) => {
        const c = CURRICULUM.contrasts[cid]
        const label = (id: string) => c?.members.find((x) => x.id === id)?.label ?? id
        const top = [...r.mixups].sort((a, b) => b[1] - a[1])[0]
        return (
          <li key={cid}>
            <b>{c?.label}</b>: {r.right} of {r.n} chosen right
            {top && <span className="muted"> · mixed up {label(top[0].split('>')[1])} for {label(top[0].split('>')[0])}{top[1] > 1 ? ` ${top[1]}×` : ''}</span>}
          </li>
        )
      })}
    </ul>
  )
}
