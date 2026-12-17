// The baseline exit test: a long, timed test across Lessons 1–4. Each test is drawn fresh from the
// pool (a new seed), avoiding items from earlier tests, so you can't study for the test itself.
// Results stay in this browser; copy or download them to keep or share.

import { useEffect, useMemo, useRef, useState } from 'react'
import { CURRICULUM } from '../../core/content'
import { buildExitTest, type ExitAnswer, type ExitItem, type ExitPool, resultMarkdown, scoreExit, SECTIONS, type SectionId, SPEAKING_RUBRIC, summarize } from '../../core/exitTest'
import { say } from '../../io/audio'
import { Card, Te } from '../kit'

/** The item pool is large, so it loads only when this page opens. */
let POOL: ExitPool = { revision: '', verbs: [], words: [], sentences: [], speaking: { monologue: [], questions: [] } }
const loadPool = () => import('../../../content/curriculum/te/exit-test.json').then((m) => (POOL = m.default as unknown as ExitPool))
const KEY = 'lattice.exitTest.v1'

interface Run {
  seed: string
  startedAt: string
  ids: string[]
  answers: ExitAnswer[]
  /** The section whose intro was dismissed (its items are shown). */
  opened: SectionId[]
}
interface Stored {
  run: Run | null
  results: { seed: string; at: string; answers: ExitAnswer[]; speaking: number[] }[]
  used: string[]
}

const load = (): Stored => {
  try {
    return { run: null, results: [], used: [], ...JSON.parse(localStorage.getItem(KEY) || '{}') }
  } catch {
    return { run: null, results: [], used: [] }
  }
}
const store = (s: Stored) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s))
  } catch {
    /* private mode: the test still runs, it just won't resume */
  }
}

const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`

export default function ExitTest() {
  const [ready, setReady] = useState(POOL.sentences.length > 0)
  useEffect(() => {
    if (!ready) void loadPool().then(() => setReady(true))
  }, [ready])
  const [data, setData] = useState<Stored>(load)
  const [viewing, setViewing] = useState<number | null>(null)
  const save = (next: Stored) => {
    store(next)
    setData(next)
  }
  const items = useMemo(() => {
    if (!data.run || !ready) return []
    const all = buildExitTest(POOL, data.run.seed, new Set(data.used))
    const byId = new Map(all.map((x) => [x.id, x]))
    return data.run.ids.map((id) => byId.get(id)).filter((x): x is ExitItem => !!x)
  }, [data.run?.seed, ready])

  const start = () => {
    const seed = `${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 6)}`
    const built = buildExitTest(POOL, seed, new Set(data.used))
    save({ ...data, run: { seed, startedAt: new Date().toISOString(), ids: built.map((x) => x.id), answers: [], opened: [] } })
    setViewing(null)
  }

  // Finished: keep the result, and remember its items so the next test avoids them.
  const finished = !!data.run && items.length > 0 && data.run.answers.length >= items.length
  useEffect(() => {
    if (!finished || !data.run) return
    const done = { seed: data.run.seed, at: new Date().toISOString(), answers: data.run.answers, speaking: SPEAKING_RUBRIC.map(() => -1) }
    const next: Stored = { run: null, results: [...data.results, done], used: [...new Set([...data.used, ...data.run.ids])] }
    save(next)
    setViewing(next.results.length - 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished])

  if (!ready) return <p className="muted">Loading the test…</p>

  if (data.run && data.run.answers.length < items.length)
    return <Running run={data.run} items={items} onUpdate={(run) => save({ ...data, run })} onQuit={() => save({ ...data, run: null })} />

  if (finished) return <p className="muted">Scoring…</p>

  if (viewing !== null && data.results[viewing])
    return (
      <Results
        result={data.results[viewing]}
        onSpeaking={(speaking) => save({ ...data, results: data.results.map((r, i) => (i === viewing ? { ...r, speaking } : r)) })}
        onBack={() => setViewing(null)}
        onNew={start}
      />
    )

  const total = SECTIONS.reduce((a, s) => a + s.count, 0)
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <h1>Baseline exit test</h1>
      <Card className="stack">
        <p>
          One long test across everything in Lessons 1–4: about {total} items, typically 45–75 minutes. Every answer is timed: the aim is to have it
          <b> right and quickly</b>. Spelling slips don't count; a wrong form does. Each new test is drawn fresh and avoids items from your earlier tests.
        </p>
        <div className="tablewrap">
          <table className="list">
            <thead><tr><th>Section</th><th>Items</th><th>Fast means</th><th>Pass</th></tr></thead>
            <tbody>
              {SECTIONS.map((s) => (
                <tr key={s.id}><td><b>{s.title}</b><div className="muted small">{s.what}</div></td><td>{s.count}</td><td>≤ {sec(s.fastMs)}</td><td>{Math.round(s.pass.right * 100)}% right, {Math.round(s.pass.fast * 100)}% right and fast</td></tr>
              ))}
              <tr><td><b>Speaking</b><div className="muted small">With your tutor, or a recording: a 3-minute talk and 15 questions. Scored at the end.</div></td><td>–</td><td>–</td><td>Mostly 2s</td></tr>
            </tbody>
          </table>
        </div>
        <p className="muted small">You can stop at any point and pick up where you left off on this device. Do it in a quiet place with sound on (the listening section).</p>
        <div className="row"><button className="btn primary" onClick={start}>Start a new test</button></div>
      </Card>
      {data.results.length > 0 && (
        <Card className="stack">
          <h2>Earlier tests</h2>
          <table className="list">
            <thead><tr><th>Date</th><th>Test</th><th>Sections passed</th><th></th></tr></thead>
            <tbody>
              {data.results.map((r, i) => {
                const s = summarize(r.answers)
                return (
                  <tr key={r.seed}><td>{r.at.slice(0, 10)}</td><td>{r.seed}</td><td>{s.filter((x) => x.pass).length} of {s.length}</td><td><button className="btn" onClick={() => setViewing(i)}>View</button></td></tr>
                )
              })}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  )
}

function Running({ run, items, onUpdate, onQuit }: { run: Run; items: ExitItem[]; onUpdate: (r: Run) => void; onQuit: () => void }) {
  const i = run.answers.length
  const item = items[i]
  const spec = SECTIONS.find((s) => s.id === item.section)!
  const inSection = items.filter((x) => x.section === item.section)
  const k = inSection.indexOf(item)
  const [answer, setAnswer] = useState('')
  const [last, setLast] = useState<ExitAnswer | null>(null)
  const shownAt = useRef(Date.now())
  const opened = run.opened.includes(item.section)

  useEffect(() => {
    setAnswer('')
    shownAt.current = Date.now()
    if (opened && item.section === 'listening' && item.givenTe) void say(item.givenTe)
  }, [item.id, opened])

  const submit = (given: string | number) => {
    const a = scoreExit(item, given, Date.now() - shownAt.current, CURRICULUM)
    setLast(a)
    onUpdate({ ...run, answers: [...run.answers, a] })
  }

  if (!opened) {
    const n = SECTIONS.findIndex((s) => s.id === item.section) + 1
    return (
      <Card className="stack">
        <span className="muted small">Section {n} of {SECTIONS.length}</span>
        <h1>{spec.title}</h1>
        <p>{spec.what}</p>
        <p className="muted">{inSection.length} items. Fast means ≤ {sec(spec.fastMs)}. Answer as soon as you know it; Skip if you don't.</p>
        <div className="row">
          <button className="btn primary" autoFocus onClick={() => onUpdate({ ...run, opened: [...run.opened, item.section] })}>Begin</button>
          <button className="btn" onClick={onQuit}>Abandon test</button>
        </div>
      </Card>
    )
  }

  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="spread">
        <span className="pill">{spec.title}</span>
        <span className="muted small">{k + 1} / {inSection.length} · {i + 1} of {items.length} overall</span>
      </div>
      {last && (
        <p className={`notice small ${last.right ? 'ok' : 'err'}`}>
          {last.right ? `Right (${sec(last.ms)})` : `Not quite: ${last.expected ?? ''}`}{last.note ? ` · ${last.note}` : ''}
        </p>
      )}
      <Card className="stack">
        {item.section === 'verbs' || item.section === 'say' || item.section === 'sentences' ? <span className="muted small">Say it in Telugu</span> : null}
        <h2 className="prompt">{item.prompt}</h2>
        {item.section === 'understand' && item.givenRom && <Te rom={item.givenRom} te={item.givenTe} big />}
        {item.section === 'listening' && <button className="btn" onClick={() => item.givenTe && void say(item.givenTe)}>▶ Play again</button>}
        {item.options ? (
          <div className="choices">
            {item.options.map((o, n) => (
              <button key={o} className="choice" onClick={() => submit(n)}>{o}</button>
            ))}
          </div>
        ) : (
          <form className="stack" style={{ gap: '0.5rem' }} onSubmit={(e) => { e.preventDefault(); if (answer.trim()) submit(answer) }}>
            <input className="input answer" autoFocus value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="Type it (romanized or Telugu)" lang="te" autoComplete="off" spellCheck={false} />
            <div className="row">
              <button className="btn primary" type="submit" disabled={!answer.trim()}>Check</button>
              <button className="btn" type="button" onClick={() => submit('')}>Skip</button>
            </div>
          </form>
        )}
      </Card>
      <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={onQuit}>Abandon test</button>
    </div>
  )
}

function Results({ result, onSpeaking, onBack, onNew }: { result: Stored['results'][number]; onSpeaking: (s: number[]) => void; onBack: () => void; onNew: () => void }) {
  const results = summarize(result.answers)
  const md = resultMarkdown({ seed: result.seed, at: result.at, results, speaking: result.speaking })
  const [copied, setCopied] = useState(false)
  const download = () => {
    const blob = new Blob([JSON.stringify({ ...result, sections: results.map(({ misses, slow, ...r }) => ({ ...r, misses: misses.length, slow: slow.length })) }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `exit-test-${result.seed}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const allPass = results.every((r) => r.pass)
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="spread">
        <h1>Exit test results</h1>
        <button className="btn" onClick={onBack}>Back</button>
      </div>
      <Card className="stack">
        <p className={`notice ${allPass ? 'ok' : ''}`}>{allPass ? 'Every timed section passed.' : 'Some sections need more work; the misses below say where.'} Test {result.seed}, {result.at.slice(0, 10)}.</p>
        <table className="list">
          <thead><tr><th>Section</th><th>Right</th><th>Right and fast</th><th>Median time</th><th>Pass</th></tr></thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.id}><td>{r.title}</td><td>{r.right}/{r.n}</td><td>{r.fast}/{r.n}</td><td>{sec(r.medianMs)}</td><td>{r.pass ? '✓' : '✗'}</td></tr>
            ))}
          </tbody>
        </table>
        <div className="row">
          <button className="btn" onClick={() => void navigator.clipboard.writeText(md).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy results'}</button>
          <button className="btn" onClick={download}>Download (.json)</button>
          <button className="btn primary" onClick={onNew}>Start a new test</button>
        </div>
      </Card>
      <Card className="stack">
        <h2>Speaking (with your tutor, or from your recording)</h2>
        <p className="muted small">Record a 3-minute talk on: {POOL.speaking.monologue.join(' · ')}. Then the tutor asks the questions below at natural speed. Score each line 0 (couldn't), 1 (with effort or errors), 2 (easily).</p>
        <ol className="small">{POOL.speaking.questions.map((q) => <li key={q}>{q}</li>)}</ol>
        <table className="list">
          <tbody>
            {SPEAKING_RUBRIC.map((t, n) => (
              <tr key={t}>
                <td>{t}</td>
                <td>
                  <select value={result.speaking[n] ?? -1} onChange={(e) => onSpeaking(result.speaking.map((x, m) => (m === n ? Number(e.target.value) : x)))}>
                    <option value={-1}>–</option><option value={0}>0</option><option value={1}>1</option><option value={2}>2</option>
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {results.map((r) => (r.misses.length || r.slow.length ? (
        <Card key={r.id} className="stack">
          <h2>{r.title}: to work on</h2>
          <ul className="small">
            {r.misses.map((a) => <li key={a.id}>✗ <b>{a.label}</b>: “{a.given || '—'}” → {a.expected}</li>)}
            {r.slow.map((a) => <li key={a.id}>slow ({sec(a.ms)}): <b>{a.label}</b></li>)}
          </ul>
        </Card>
      ) : null))}
    </div>
  )
}
