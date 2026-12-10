// Where you are, at a glance: the lesson's units as a map (grouped by what they cover, each one
// passed, in progress or still ahead), how far into the current unit's check you are, and a bar of
// word forms you can use toward the next milestone.

import { CURRICULUM } from '../core/content'
import { isPassed } from '../core/curriculum'
import type { Mastery, UnitStatus } from '../core/mastery'
import type { Unit } from '../core/types'
import { href } from './router'

export const MILESTONES = [5, 10, 25, 50, 100, 250, 500, 1000, 2000, 4000, 7000] as const
export const nextMilestone = (n: number) => MILESTONES.find((m) => m > n) ?? n + 1000

/** Lesson 1's units by topic; any unit not listed falls into a group of its own lesson. */
const GROUPS: [string, string[]][] = [
  ['Present', ['te.l01.u01', 'te.l01.u02', 'te.l01.u03', 'te.l01.u04', 'te.l01.u05']],
  ['Past', ['te.l01.u06', 'te.l01.u07', 'te.l01.u08']],
  ['Future', ['te.l01.u09', 'te.l01.u10', 'te.l01.u11a', 'te.l01.u11b']],
  ['To me, to us', ['te.l01.u12a', 'te.l01.u12b']],
  ['This, that', ['te.l01.u13a', 'te.l01.u13b', 'te.l01.u13c']],
  ['All together', ['te.l01.u14']],
]

/** Parts of a unit's check done (of 4): understand, say, new sentences, each new form. */
export function checkParts(st: UnitStatus | undefined): number {
  const g = st?.gate
  if (!g) return 0
  if (isPassed(st)) return 4
  const cells = g.cells.every((c) => c.success && !c.unresolved && c.covered)
  return [g.recognition.ok, g.production.ok, g.transfer.ok, cells].filter(Boolean).length
}

type ChipState = 'passed' | 'current' | 'open' | 'locked'

function Chip({ u, state, parts, st }: { u: Unit; state: ChipState; parts: number; st?: UnitStatus }) {
  const title = `Unit ${u.code}: ${u.title} · ${
    state === 'passed' ? (st?.confirmedAt ? 'passed' : 'passed, confirmed by a quick check tomorrow') : state === 'locked' ? 'not open yet' : `${parts} of 4 check parts done`
  }`
  return (
    <a className={`unit-chip ${state}`} href={state === 'locked' ? undefined : href('learn')} title={title} aria-label={title} style={state === 'current' ? ({ '--p': parts / 4 } as React.CSSProperties) : undefined}>
      {u.code}
    </a>
  )
}

export default function ProgressMap({ m, todayUnits, formsUsable, formsRecognized, formsMet }: {
  m: Mastery
  /** Today's units (bonus included): the ones shown as current. */
  todayUnits: string[]
  formsUsable: number
  formsRecognized: number
  formsMet: number
}) {
  const gated = CURRICULUM.units.filter((u) => u.gate)
  const listed = new Set(GROUPS.flatMap(([, ids]) => ids))
  const groups: [string, Unit[]][] = [
    ...GROUPS.map(([label, ids]) => [label, ids.map((id) => gated.find((u) => u.id === id)).filter((u): u is Unit => !!u)] as [string, Unit[]]),
    ['More', gated.filter((u) => !listed.has(u.id))] as [string, Unit[]],
  ].filter(([, us]) => us.length)

  const stateOf = (u: Unit): ChipState => {
    const st = m.units[u.id]
    if (isPassed(st)) return 'passed'
    if (todayUnits.includes(u.id)) return 'current'
    return st?.available ? 'open' : 'locked'
  }
  const passed = gated.filter((u) => isPassed(m.units[u.id])).length
  const current = gated.filter((u) => stateOf(u) === 'current')

  const next = nextMilestone(formsUsable)
  const scale = Math.max(next, formsMet)
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`

  return (
    <div className="pmap">
      <div className="spread">
        <span className="section-title">Lesson 1</span>
        <span className="muted small">{passed} of {gated.length} units passed</span>
      </div>
      <div className="pmap-groups">
        {groups.map(([label, us]) => (
          <div key={label} className="pmap-group">
            <span className="pmap-label">{label}</span>
            <span className="pmap-chips">
              {us.map((u) => <Chip key={u.id} u={u} state={stateOf(u)} parts={checkParts(m.units[u.id])} st={m.units[u.id]} />)}
            </span>
          </div>
        ))}
      </div>
      <div className="unit-key small muted">
        <span><i className="unit-chip passed" />passed</span>
        <span><i className="unit-chip current" style={{ '--p': 0.5 } as React.CSSProperties} />in progress</span>
        <span><i className="unit-chip open" />open</span>
        <span><i className="unit-chip locked" />ahead</span>
      </div>
      {current.map((u) => {
        const parts = checkParts(m.units[u.id])
        return (
          <div key={u.id} className="pmap-now">
            <span><b>Unit {u.code}</b> · {u.title}</span>
            <span className="pmap-steps" aria-label={`${parts} of 4 check parts done`}>
              {[0, 1, 2, 3].map((k) => <i key={k} className={k < parts ? 'on' : ''} />)}
              <span className="muted small">{parts}/4 of the check</span>
            </span>
          </div>
        )
      })}
      <div className="pmap-forms">
        <div className="spread small">
          <span className="muted">Word forms</span>
          <span className="muted">{next - formsUsable} more to use for {next}</span>
        </div>
        <div className="forms-bar" role="img" aria-label={`${formsUsable} forms you can use, ${formsRecognized} recognized, ${formsMet} met; next milestone ${next}`}>
          <i className="met" style={{ width: pct(formsMet) }} />
          <i className="rec" style={{ width: pct(formsRecognized) }} />
          <i className="use" style={{ width: pct(formsUsable) }} />
        </div>
        <div className="forms-key small muted">
          <span><i className="use" />can use</span>
          <span><i className="rec" />recognize</span>
          <span><i className="met" />met</span>
        </div>
      </div>
    </div>
  )
}
