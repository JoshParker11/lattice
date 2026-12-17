import { useMemo, useState } from 'react'
import { CURRICULUM } from '../../core/content'
import { isPassed } from '../../core/curriculum'
import { computeMastery, levelRank, type Level, type Mastery, type TargetState } from '../../core/mastery'
import { formInventory } from '../../core/forms'
import { activeContrasts, attemptsOf, confusionProfiles, contrastState, taughtSet, topConfusions } from '../../core/interleave'
import { weeklyReport } from '../../core/reports'
import { addDays, DAY, localDate, weekStart } from '../../core/time'
import type { Cell, Person, Tense } from '../../core/types'
import { getState, timeZone, today, useMastery, useStore } from '../../state/store'
import { Seg, Te } from '../kit'
import { downloadSnapshot } from '../snapshotFile'
import { go, href } from '../router'

const PERSONS: [Person, string][] = [['1sg', 'I'], ['1pl', 'We'], ['2sg', 'You (informal)'], ['2resp', 'You (respectful)'], ['3m', 'He'], ['3f', 'She'], ['3pl', 'They']]
const TENSES: [Tense, string][] = [['progressive', 'Now'], ['past', 'Yesterday'], ['future', 'Tomorrow / habit']]
const GLYPH: Record<Level, string> = { unseen: '·', introduced: '○', developing: '◐', usable: '●', stable: '★' }

function Series({ range }: { range: 7 | 30 | 90 }) {
  const s = useStore((x) => x)
  const points = useMemo(() => {
    const tz = timeZone(s)
    const end = today()
    const step = range === 90 ? 7 : 1
    const out: { date: string; recognized: number; productive: number; retained: number; met: number }[] = []
    for (let k = range; k >= 0; k -= step) {
      const date = addDays(end, -k)
      const asOf = Math.min(Date.now(), Date.parse(`${addDays(date, 1)}T00:00:00Z`) + 8 * 3_600_000)
      const m = computeMastery({ cur: CURRICULUM, evidence: Object.values(s.evidence), events: Object.values(s.events), cards: s.cards, items: s.items, packets: s.packets, explore: s.explore, asOf, timeZone: tz })
      out.push({ date, met: m.words.met.length, recognized: m.words.recognized.length, productive: m.words.productive.length, retained: m.words.retained.length })
    }
    return out
  }, [s.evidence, s.events, s.cards, s.packets, s.explore, range])
  const W = 600
  const H = 140
  const max = Math.max(5, ...points.map((p) => p.met))
  const x = (i: number) => 30 + (i * (W - 40)) / Math.max(1, points.length - 1)
  const y = (v: number) => H - 20 - (v / max) * (H - 30)
  const line = (k: keyof (typeof points)[number]) => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k] as number).toFixed(1)}`).join(' ')
  const keys: [keyof (typeof points)[number], string, string][] = [['met', 'met', 'var(--faint)'], ['recognized', 'recognized', 'var(--good)'], ['productive', 'can use', 'var(--accent)'], ['retained', 'retained', 'var(--info)']]
  return (
    <div className="stack" style={{ gap: '0.4rem' }}>
      <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label="Words over time">
        <line x1="30" x2={W - 10} y1={H - 20} y2={H - 20} className="axis" />
        <text x="2" y={y(max) + 4} className="tick">{max}</text>
        <text x="2" y={H - 16} className="tick">0</text>
        <text x={W - 10} y={H - 4} className="tick" textAnchor="end">{points.at(-1)?.date}</text>
        <text x="30" y={H - 4} className="tick">{points[0]?.date}</text>
        {keys.map(([k, , c]) => <path key={k} d={line(k)} fill="none" stroke={c} strokeWidth={k === 'met' ? 1.5 : 2.5} strokeDasharray={k === 'met' ? '4 4' : undefined} />)}
      </svg>
      <div className="row small muted" style={{ gap: '0.9rem' }}>
        {keys.map(([k, l, c]) => <span key={k} className="row" style={{ gap: '0.35rem' }}><span className="dot" style={{ background: c }} />{l} {points.at(-1)?.[k] as number}</span>)}
      </div>
    </div>
  )
}

function CellBox({ cell, t, onPick, picked }: { cell?: Cell; t?: TargetState; onPick: (id: string) => void; picked: boolean }) {
  if (!cell) return <td />
  const stage = t?.stage ?? 'unseen'
  const cls = `atlas-cell s-${stage} ${t?.fragile || t?.unresolved ? 'fragile' : ''} ${picked ? 'picked' : ''}`
  return (
    <td>
      <button className={cls} onClick={() => onPick(cell.id)} title={`${cell.label}: ${stage}${t?.fragile ? ', fragile' : ''}`}>
        {stage === 'unseen' ? (
          <span className="faint">—</span>
        ) : (
          <>
            <span>R {GLYPH[t!.rec.level]}</span>
            <span>P {GLYPH[t!.prod.level]}</span>
            <span>T {t!.transfer.n ? `${t!.transfer.correct}/${t!.transfer.n}` : '·'}</span>
            {(t!.fragile || t!.unresolved) && <span className="bad">!</span>}
          </>
        )}
      </button>
    </td>
  )
}

function CellDetail({ id, m }: { id: string; m: Mastery }) {
  const c = CURRICULUM.cells[id]
  const t = m.targets[id]
  const con = c && CURRICULUM.constructions[c.constructionId]
  if (!c) return null
  return (
    <div className="card stack" style={{ gap: '0.6rem' }}>
      <div className="spread">
        <h3>{c.label}</h3>
        <button className="btn primary" onClick={() => go('practice', 'focus', id)}>Practise this</button>
      </div>
      {con && <p className="rule small">{con.rule}</p>}
      <div className="row">{c.forms.map((f) => <span key={f.rom} className="chip"><Te rom={f.rom} te={f.te} /></span>)}</div>
      {t ? (
        <>
          <span className="small muted">
            Recognition {t.rec.level} ({t.rec.correct}/{t.rec.trials}) · production {t.prod.level} ({t.prod.correct}/{t.prod.trials}) · new sentences {t.transfer.correct}/{t.transfer.n} · listening {t.listening.correct}/{t.listening.n}
            {t.spoken ? ' · spoken ✓' : ''}
          </span>
          {t.schedule.due && <span className="small muted">Next check: {localDate(t.schedule.due, timeZone()) <= today() ? 'due now' : localDate(t.schedule.due, timeZone())}</span>}
          {t.recent.length > 0 && (
            <ul className="plain small">
              {t.recent.map((e) => (
                <li key={e.id}>
                  <span className={e.outcome === 'correct' ? 'good' : e.outcome === 'incorrect' ? 'bad' : 'muted'}>{e.outcome === 'correct' ? '✓' : e.outcome === 'incorrect' ? '✗' : '?'}</span> {e.source}{e.quote ? ` “${e.quote}”` : ''}
                  {e.assistance !== 'none' ? ` · help: ${e.assistance}` : ''} <span className="faint">{e.at.slice(0, 10)}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <span className="muted small">Not taught yet. It opens with its unit.</span>
      )}
    </div>
  )
}

function Atlas({ m }: { m: Mastery }) {
  const [picked, setPicked] = useState<string | null>(null)
  const cell = (id: string) => CURRICULUM.cells[id]
  const affirmative = Object.values(CURRICULUM.cells).filter((c) => c.constructionId.startsWith('te.form.'))
  const usable = affirmative.filter((c) => levelRank(m.targets[c.id]?.stage ?? 'unseen') >= levelRank('usable')).length
  const introduced = affirmative.filter((c) => m.targets[c.id]?.introducedAt).length
  const other = Object.values(CURRICULUM.cells).filter((c) => !c.constructionId.startsWith('te.form.') && !c.constructionId.startsWith('te.neg.'))
  return (
    <div className="stack" style={{ gap: '0.9rem' }}>
      <div className="spread">
        <h2>Grammar atlas</h2>
        <span className="muted small">{usable}/{affirmative.length} person × time forms usable · {introduced} introduced</span>
      </div>
      <p className="faint small">R recognition · P production · T new sentences right/tried. ○ introduced ◐ developing ● usable ★ stable · ! needs attention · — not yet taught (not a failure)</p>
      <div className="atlas-wrap">
        <table className="atlas">
          <thead>
            <tr><th />{TENSES.map(([, l]) => <th key={l}>{l}</th>)}</tr>
          </thead>
          <tbody>
            {PERSONS.map(([p, l]) => (
              <tr key={p}>
                <th>{l}</th>
                {TENSES.map(([tn]) => <CellBox key={tn} cell={cell(`te.form.${tn}.${p}`)} t={m.targets[`te.form.${tn}.${p}`]} onPick={setPicked} picked={picked === `te.form.${tn}.${p}`} />)}
              </tr>
            ))}
          </tbody>
        </table>
        <table className="atlas">
          <thead>
            <tr><th />{['Not now', "Didn't", "Won't"].map((l) => <th key={l}>{l}</th>)}</tr>
          </thead>
          <tbody>
            {PERSONS.map(([p, l], k) => (
              <tr key={p}>
                <th>{l}</th>
                {k === 0 ? <CellBox cell={cell('te.neg.progressive')} t={m.targets['te.neg.progressive']} onPick={setPicked} picked={picked === 'te.neg.progressive'} /> : <td className="faint small center">same</td>}
                {k === 0 ? <CellBox cell={cell('te.neg.past')} t={m.targets['te.neg.past']} onPick={setPicked} picked={picked === 'te.neg.past'} /> : <td className="faint small center">same</td>}
                <CellBox cell={cell(`te.neg.future.${p}`)} t={m.targets[`te.neg.future.${p}`]} onPick={setPicked} picked={picked === `te.neg.future.${p}`} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="other-cells">
        {other.map((c) => {
          const t = m.targets[c.id]
          return (
            <button key={c.id} className={`chip ${picked === c.id ? 'on' : ''}`} onClick={() => setPicked(c.id)}>
              <span className="r">{GLYPH[t?.stage ?? 'unseen']} {c.label}{t?.unresolved ? ' !' : ''}</span>
            </button>
          )
        })}
      </div>
      {picked && <CellDetail id={picked} m={m} />}
    </div>
  )
}

function milestones(m: Mastery) {
  const s = getState()
  const rec = m.words.recognized.length
  const exchange = Object.values(s.evidence).some((e) => e.skill === 'interaction' && e.first && e.assistance === 'none' && e.outcome === 'correct' && e.confidence === 'high')
  const contrast = isPassed(m.units['te.l01.u06'])
  const spoke = Object.values(s.events).some((e) => e.type === 'spoke') || Object.values(s.slots).some((x) => x.status === 'imported')
  return [
    ['First 5 words recognized', rec >= 5],
    ['First independent exchange (asked or answered, no model)', exchange],
    ['10 words recognized', rec >= 10],
    ['First speaking session', spoke],
    ['25 words recognized', rec >= 25],
    ['First time contrast: now vs yesterday', contrast],
    ['50 words recognized', rec >= 50],
    ['Lesson 1 integrated', isPassed(m.units['te.l01.u14'])],
    ['100 words recognized', rec >= 100],
    ['Lesson 2 integrated', isPassed(m.units['te.l02.u12'])],
  ] as [string, boolean][]
}

const STAGE_LABEL = { usable: 'can use', recognized: 'recognized', met: 'met' } as const
const STAGE_PILL = { usable: 'mature', recognized: 'review', met: 'new' } as const

/** Every word form met so far, grouped by headword, coloured by how far along it is. */
function FormList({ m }: { m: Mastery }) {
  const inv = formInventory(CURRICULUM)
  const f = m.forms
  const groups = new Map<string, string[]>()
  for (const k of f.met) {
    const id = inv.get(k)!.lexemeId
    groups.set(id, [...(groups.get(id) ?? []), k])
  }
  const rank = { usable: 0, recognized: 1, met: 2 }
  return (
    <div className="stack" style={{ gap: '0.75rem' }}>
      <div className="spread">
        <h2>Your word forms</h2>
        <span className="muted small">
          {f.productive.length} can use · {f.recognized.length} recognized · {f.met.length} met
        </span>
      </div>
      {groups.size === 0 && <span className="muted">Forms appear here as you learn them.</span>}
      {[...groups].map(([id, keys]) => {
        const lex = CURRICULUM.lexemes[id]
        keys.sort((a, b) => rank[f.stages[a]] - rank[f.stages[b]])
        return (
          <div key={id} className="form-group">
            <span className="small muted form-head">{lex.rom} · {lex.gloss}</span>
            <div className="form-pills">
              {keys.map((k) => (
                <span key={k} className={`pill ${STAGE_PILL[f.stages[k]]}`} title={STAGE_LABEL[f.stages[k]]}>
                  {f.stages[k] === 'usable' ? '✓ ' : ''}{inv.get(k)!.rom}
                </span>
              ))}
            </div>
          </div>
        )
      })}
      <span className="faint small">
        A form is a word as you'd say it. <span className="pill mature">✓ can use</span> typed or said unaided in two sessions · <span className="pill review">recognized</span> understood in two sessions · <span className="pill new">met</span> taught or seen, not yet shown twice.
      </span>
    </div>
  )
}

export default function Progress() {
  const m = useMastery()
  const s = useStore((x) => x)
  const [range, setRange] = useState<7 | 30 | 90>(30)
  const passedRecently = CURRICULUM.units.filter((u) => m.units[u.id]?.passedAt && Date.parse(m.units[u.id].passedAt!) > Date.now() - 14 * DAY).length
  const ahead = CURRICULUM.units.filter((u) => u.gate && !isPassed(m.units[u.id])).length
  const pace = Math.max(0.5, passedRecently / 14)
  const drafts = Object.values(CURRICULUM.probes).filter((p) => p.validation === 'draft').length
  const report = useMemo(() => weeklyReport(CURRICULUM, s, weekStart(today()), Date.now(), timeZone(s)), [s])
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="spread">
        <h1>Progress</h1>
        <Seg value={range} options={[[7, '7 days'], [30, '30 days'], [90, '90 days']]} onChange={setRange} />
      </div>
      <div className="card stack">
        <div className="grid-4">
          <div className="stat" title="Introduced headwords; never decreases"><b>{m.words.met.length}</b><span>words met</span></div>
          <div className="stat" title="Two unaided recognitions in different sessions"><b>{m.words.recognized.length}</b><span>recognized</span></div>
          <div className="stat" title="Recognized, plus produced unaided in two sessions"><b>{m.words.productive.length}</b><span>can use</span></div>
          <div className="stat" title="Can use, and still right 7+ days later"><b>{m.words.retained.length}</b><span>retained</span></div>
        </div>
        <Series range={range} />
        <span className="faint small">
          Counts here are headwords (a verb and all its forms count once; Today counts forms). Words can dip when one slips; that is honest, and earned milestones stay. Legacy: {m.legacy.matureEntries}/{m.legacy.studyEntries} study entries mature (21+ days).
        </span>
      </div>
      <div className="card"><FormList m={m} /></div>
      <div className="card"><Atlas m={m} /></div>
      <div className="card stack" style={{ gap: '0.5rem' }}>
        <div className="spread">
          <h2>Baseline exit test</h2>
          <a className="btn" href={href('exit-test')}>Open</a>
        </div>
        <span className="muted small">A long, timed test across Lessons 1–4: verb forms, words, new sentences, listening, and a speaking part with your tutor. Each test is new.</span>
      </div>
      <div className="card stack" style={{ gap: '0.5rem' }}>
        <h2>What you can do</h2>
        {Object.values(CURRICULUM.capabilities).map((c) => {
          const st = m.capabilities[c.id]
          return (
            <div key={c.id} className={`task ${st.demonstratedAt ? 'done' : ''}`}>
              <span className="tick">{st.demonstratedAt ? '✓' : ''}</span>
              <span>{c.text}</span>
              <span className="muted small">{st.demonstratedAt ? `${st.demonstratedAt.slice(0, 10)}${st.solid ? '' : ' · needs a refresh'}` : 'not yet shown'}</span>
            </div>
          )
        })}
      </div>
      <div className="card stack" style={{ gap: '0.75rem' }}>
        <div className="spread">
          <h2>Journey</h2>
          <span className="muted small">{ahead} units of approved material ahead · roughly {Math.ceil(ahead / pace)} study days at your pace</span>
        </div>
        <div className="journey">
          {CURRICULUM.units.map((u) => {
            const st = m.units[u.id]
            const cls = st.state === 'confirmed' ? 'confirmed' : st.state === 'passed' ? 'passed' : st.available ? 'open' : 'locked'
            return (
              <a key={u.id} className={`dock ${cls} ${st.blocked ? 'blocked' : ''}`} href={href('learn')} title={`${u.title}: ${u.goal}`}>
                <span className="dock-mark">{cls === 'confirmed' ? '★' : cls === 'passed' ? '✓' : cls === 'open' ? '●' : '○'}</span>
                <span className="dock-code">{u.gate ? u.code : '·'}</span>
              </a>
            )
          })}
        </div>
        <div className="milestones">
          {milestones(m).map(([label, ok]) => <span key={label} className={`pill ${ok ? 'mature' : ''}`}>{ok ? '✓' : '○'} {label}</span>)}
        </div>
        <span className="faint small">Draft content: {drafts} draft prompts built from your tutor's words await a tutor check (content/curriculum/te/REVIEW.md).</span>
      </div>
      <Mixing m={m} />
      <div className="card stack" style={{ gap: '0.5rem' }}>
        <h2>Snapshot</h2>
        <p className="muted small">
          One file with where you are right now: every word and grammar form you've met and how well you know it, every sentence you've seen
          and how familiar it is, your units, weak spots and mix-ups. Useful for a tutor, or for an AI writing material at your level.
        </p>
        <div className="row">
          <button className="btn" onClick={() => downloadSnapshot(m)}>Download snapshot</button>
        </div>
      </div>
      <details className="card">
        <summary>This week's report</summary>
        <pre className="prompt-md" style={{ marginTop: '0.75rem' }}>{report}</pre>
        <p className="faint small">Also written to Reports/this-week.md and Reports/tutor-handoff.md in your Lattice folder.</p>
      </details>
    </div>
  )
}

const MIX_STAGE = { model: 'not taught yet', targeted: 'learning on its own', contrast: 'mixing with one other', mixed: 'mixed freely' } as const

/** Which related forms practice mixes, and how choosing between them is going (a schedule, not a grade). */
function Mixing({ m }: { m: Mastery }) {
  const s = useStore((x) => x)
  const rows = useMemo(() => {
    const taught = taughtSet(CURRICULUM, m)
    const attempts = attemptsOf(CURRICULUM, s.evidence)
    return activeContrasts(CURRICULUM, taught).map((c) => contrastState(c, taught, attempts))
  }, [m, s.evidence])
  const mixups = useMemo(() => topConfusions(CURRICULUM, confusionProfiles(CURRICULUM, s, Date.now()), 3), [s])
  if (!rows.length) return null
  return (
    <details className="card">
      <summary>Mixing related forms</summary>
      <p className="muted small" style={{ marginTop: '0.5rem' }}>
        Each form is practised on its own until it comes without help (4 of your last 5), then mixed with one other, then mixed freely once you choose right 8 times in 10. This only decides what practice shows; it never locks a unit.
      </p>
      <ul className="plain stack small" style={{ gap: '0.4rem' }}>
        {rows.map((r) => (
          <li key={r.contrast.id}>
            <b>{r.contrast.label}</b>
            {r.ready.production ? <span className="pill mature" style={{ marginLeft: '0.4rem' }}>choosing well</span> : null}
            <div className="muted">
              {r.members.map((id) => {
                const mb = r.contrast.members.find((x) => x.id === id)
                return `${mb?.label}: ${MIX_STAGE[r.stage[id]?.production ?? 'model']}`
              }).join(' · ')}
            </div>
          </li>
        ))}
      </ul>
      {mixups.length > 0 && (
        <>
          <span className="section-title">Most common mix-ups (30 days)</span>
          <ul className="plain small">
            {mixups.map((x, k) => <li key={k}>{x.contrast.label}: said {x.observed.label} for {x.expected.label} ({x.count} of {x.of})</li>)}
          </ul>
        </>
      )}
    </details>
  )
}
