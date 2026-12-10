// What it takes to pass a unit, shown as four requirements with your recent answers as ticks and
// crosses, plus the one next step. Used on Today, after a practice round and in the check.

import { CURRICULUM } from '../core/content'
import { focusTargets, isPassed, probesFor } from '../core/curriculum'
import type { GateWindow, Mastery, UnitStatus } from '../core/mastery'
import type { Unit } from '../core/types'
import { getState } from '../state/store'
import { href } from './router'

/** The unit whose gate today's work is aiming at: the first of today's gated units not yet passed. */
export function openGateUnit(units: Unit[], m: Mastery): Unit | undefined {
  const gated = units.filter((u) => u.gate)
  return gated.find((u) => !isPassed(m.units[u.id])) ?? gated.at(-1)
}

/** Check sentences for this unit you haven't answered yet. */
export function checksLeft(unit: Unit): number {
  const answered = new Set(Object.values(getState().evidence).map((e) => e.promptId))
  return probesFor(CURRICULUM, unit, focusTargets(unit), 'holdout').filter((p) => p.unitId === unit.id && !answered.has(p.id)).length
}

function Dots({ w }: { w: GateWindow }) {
  const empty = Math.max(0, w.window - w.recent.length)
  return (
    <span className="gate-dots" aria-label={`${w.correct} of the last ${w.recent.length} right; ${w.need} of ${w.window} needed`}>
      {w.recent.map((ok, k) => (
        <span key={k} className={`gate-dot ${ok ? 'ok' : 'no'}`}>{ok ? '✓' : '✗'}</span>
      ))}
      {Array.from({ length: empty }, (_, k) => (
        <span key={`e${k}`} className="gate-dot empty" />
      ))}
    </span>
  )
}

function Row({ ok, title, sub, children }: { ok: boolean; title: string; sub: string; children?: React.ReactNode }) {
  return (
    <div className={`gate-row ${ok ? 'done' : ''}`}>
      <span className="gate-tick" aria-hidden>{ok ? '✓' : ''}</span>
      <span className="stack" style={{ gap: 0, minWidth: 0 }}>
        <b>{title}</b>
        <span className="muted small">{sub}</span>
      </span>
      {children}
    </div>
  )
}

export default function GateCard({ unit, status, actions = true }: { unit: Unit; status: UnitStatus | undefined; actions?: boolean }) {
  const g = status?.gate
  if (!g || !unit.gate) return null
  if (isPassed(status)) return <div className="notice ok">Unit {unit.code} passed{status?.confirmedAt ? ' and confirmed' : '; a quick check tomorrow confirms it'}.</div>
  const cellsOk = g.cells.every((c) => c.success && !c.unresolved && c.covered)
  const parts = [g.recognition.ok, g.production.ok, g.transfer.ok, cellsOk]
  const left = checksLeft(unit)
  return (
    <div className="gate-card">
      <div className="spread">
        <b>To pass Unit {unit.code}</b>
        <span className="muted small">{parts.filter(Boolean).length} of 4 done</span>
      </div>
      <p className="muted small">Counts answers you type without hints, in Practise or the check. Hints, “I said it aloud” and speaking sessions (you mark those yourself) don't count.</p>
      <Row ok={g.recognition.ok} title="Understand it" sub={`Meaning or listening: ${g.recognition.need} of your last ${g.recognition.window} right`}>
        <Dots w={g.recognition} />
      </Row>
      <Row
        ok={g.production.ok}
        title="Say it"
        sub={`Typed Telugu answers: ${g.production.need} of your last ${g.production.window} right${g.production.shapes < g.production.needShapes ? ', from two kinds of prompt' : ''}`}
      >
        <Dots w={g.production} />
      </Row>
      <Row ok={g.transfer.ok} title="New sentences" sub={`Sentences you haven't practised: ${g.transfer.need} of your last ${g.transfer.window} right`}>
        <Dots w={g.transfer} />
      </Row>
      <Row ok={cellsOk} title="Each new form" sub={g.cells.map((c) => `${CURRICULUM.cells[c.id]?.label ?? c.id} ${c.success && !c.unresolved && c.covered ? '✓' : '○'}`).join(' · ')} />
      {g.missing[0] && (
        <div className="notice small">
          <b>Next:</b> {g.missing[0]}.
        </div>
      )}
      {actions && (
        <div className="row">
          <a className="btn primary" href={href('practice', 'gate', unit.id)}>Practise what's left</a>
          {left > 0 && <a className="btn" href={href('practice', 'check')}>Take the check ({left} left)</a>}
        </div>
      )}
    </div>
  )
}
