// Where you are, at a glance: each lesson's units as a map (grouped by what they cover, each one
// passed, in progress or still ahead), how far into the current unit's check you are, and a bar of
// word forms you can use toward the next milestone.

import { CURRICULUM } from '../core/content'
import { isPassed } from '../core/curriculum'
import type { Mastery, UnitStatus } from '../core/mastery'
import type { Unit } from '../core/types'
import { href } from './router'

export const MILESTONES = [5, 10, 25, 50, 100, 250, 500, 1000, 2000, 4000, 7000] as const
export const nextMilestone = (n: number) => MILESTONES.find((m) => m > n) ?? n + 1000

/** Units by topic; any unit not listed falls into a "More" group of its own lesson. */
const GROUPS: [string, string[]][] = [
  ['Present', ['te.l01.u01', 'te.l01.u02', 'te.l01.u03', 'te.l01.u04', 'te.l01.u05']],
  ['Past', ['te.l01.u06', 'te.l01.u07', 'te.l01.u08']],
  ['Future', ['te.l01.u09', 'te.l01.u10', 'te.l01.u11a', 'te.l01.u11b']],
  ['To me, to us', ['te.l01.u12a', 'te.l01.u12b']],
  ['This, that', ['te.l01.u13a', 'te.l01.u13b', 'te.l01.u13c']],
  ['All together', ['te.l01.u14']],
  ['Likes and wants', ['te.l02.u01', 'te.l02.u02', 'te.l02.u03']],
  ['Where you are', ['te.l02.u04', 'te.l02.u05']],
  ['Saying no', ['te.l02.u06']],
  ['Watch, eat, he or she', ['te.l02.u07', 'te.l02.u08']],
  ['Questions, this and that', ['te.l02.u09', 'te.l02.u10']],
  ['-ga, and all together', ['te.l02.u11', 'te.l02.u12']],
]
const lessonOf = (u: Unit) => Number(u.id.split('.')[1].slice(1))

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
    state === 'passed' ? (st?.confirmedAt ? 'passed' : 'passed; getting it right again tomorrow confirms it') : state === 'locked' ? 'not open yet' : `${parts} of 4 parts to pass done`
  }`
  return (
    <a className={`unit-chip ${state}`} href={state === 'locked' ? undefined : state === 'current' ? href('learn') : href('learn', 'unit', u.id)} title={title} aria-label={title} style={state === 'current' ? ({ '--p': parts / 4 } as React.CSSProperties) : undefined}>
      {u.code.replace(/^\d+\./, '')}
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
  // Lesson 3 is one group of structures; Lesson 4's word units come in blocks of ten.
  const unlisted = (us: Unit[]): [string, Unit[]][] => {
    const rest = us.filter((u) => !listed.has(u.id))
    const words = rest.filter((u) => lessonOf(u) === 4)
    const blocks: [string, Unit[]][] = []
    for (let k = 0; k < words.length; k += 10) blocks.push([`Words ${k + 1}–${Math.min(k + 10, words.length)}`, words.slice(k, k + 10)])
    return [['Building sentences', rest.filter((u) => lessonOf(u) === 3)], ...blocks, ['More', rest.filter((u) => lessonOf(u) < 3)]]
  }
  const groupsOf = (us: Unit[]): [string, Unit[]][] =>
    [
      ...GROUPS.map(([label, ids]) => [label, ids.map((id) => us.find((u) => u.id === id)).filter((u): u is Unit => !!u)] as [string, Unit[]]),
      ...unlisted(us),
    ].filter(([, g]) => g.length)

  const stateOf = (u: Unit): ChipState => {
    const st = m.units[u.id]
    if (isPassed(st)) return 'passed'
    if (todayUnits.includes(u.id)) return 'current'
    return st?.available ? 'open' : 'locked'
  }
  const current = gated.filter((u) => stateOf(u) === 'current')
  const lessons = [...new Set(gated.map(lessonOf))].map((n) => {
    const us = gated.filter((u) => lessonOf(u) === n)
    return { n, us, passed: us.filter((u) => isPassed(m.units[u.id])).length }
  })
  // The lesson you're in: today's unit's, else the first not finished.
  const focus = current[0] ? lessonOf(current[0]) : (lessons.find((l) => l.passed < l.us.length) ?? lessons.at(-1))?.n
  const groupList = (us: Unit[]) => (
    <div className="pmap-groups">
      {groupsOf(us).map(([label, g]) => (
        <div key={label} className="pmap-group">
          <span className="pmap-label">{label}</span>
          <span className="pmap-chips">
            {g.map((u) => <Chip key={u.id} u={u} state={stateOf(u)} parts={checkParts(m.units[u.id])} st={m.units[u.id]} />)}
          </span>
        </div>
      ))}
    </div>
  )

  const next = nextMilestone(formsUsable)
  const scale = Math.max(next, formsMet)
  const pct = (n: number) => `${Math.min(100, (n / scale) * 100)}%`

  const keyAndNow = (
    <>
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
            <span className="pmap-steps" aria-label={`${parts} of 4 parts to pass done`}>
              {[0, 1, 2, 3].map((k) => <i key={k} className={k < parts ? 'on' : ''} />)}
              <span className="muted small">{parts}/4 to pass</span>
            </span>
          </div>
        )
      })}
    </>
  )

  return (
    <div className="pmap">
      {lessons.map((l) =>
        l.n === focus ? (
          <div key={l.n} className="pmap-lesson">
            <div className="spread">
              <span className="section-title">Lesson {l.n}</span>
              <span className="muted small">{l.passed} of {l.us.length} units passed</span>
            </div>
            {groupList(l.us)}
            {keyAndNow}
          </div>
        ) : (
          <details key={l.n} className="pmap-lesson pmap-other">
            <summary className="spread">
              <span className="section-title">Lesson {l.n}</span>
              <span className="muted small">{l.passed === l.us.length ? 'all passed' : l.passed ? `${l.passed} of ${l.us.length} units passed` : `${l.us.length} units ahead`}</span>
            </summary>
            {groupList(l.us)}
          </details>
        ),
      )}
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
