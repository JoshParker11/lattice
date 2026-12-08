// Quest lines: each lesson's steps as a short list. A step shows its status and grade; select it
// to see what it asks and to go and do it.

import { useState } from 'react'
import { QUESTLINES } from '../lib/content'
import { lessonGrade, questState, tickStep, type StepState } from '../lib/questline'
import { href } from '../lib/router'
import { useStore, type State } from '../lib/store'
import type { QuestLine } from '../lib/types'

/** Where a step is done: its own link, or a study session on its words or sentences. */
export function stepLink(setId: string, s: StepState) {
  if (s.step.speak) return href('speak', setId, s.step.speak)
  if (s.step.link) return href(...s.step.link.split('/'))
  if (s.step.pool) return href('study', setId, s.step.id)
  return ''
}

export function GradeBadge({ grade }: { grade: string }) {
  return <span className={`grade g-${grade === 'S+' ? 'Sp' : grade}`}>{grade}</span>
}

const LEVEL = { started: 'started', settled: 'settled (1+ day each way)', anchored: 'anchored (7+ days each way)', known: 'known (21+ days)' } as const

const STATUS = { done: 'Done', current: 'Up next', next: '' } as const

/** A quest line's steps, collapsed; one opens at a time. */
export function StepList({ setId, steps }: { setId: string; steps: StepState[] }) {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <ol className="step-list">
      {steps.map((s, i) => {
        const isOpen = open === s.step.id
        const link = stepLink(setId, s)
        return (
          <li key={s.step.id} className={`${s.status} ${isOpen ? 'open' : ''}`}>
            <button className="step-row" onClick={() => setOpen(isOpen ? null : s.step.id)} aria-expanded={isOpen}>
              <span className="qnum">{s.done ? '✓' : i + 1}</span>
              <span className="step-title">{s.step.title}</span>
              <span className="step-meta">
                {s.total > 0 ? (
                  <span className="muted small">
                    {s.have}/{Math.ceil((s.step.share ?? 1) * s.total)}
                  </span>
                ) : (
                  STATUS[s.status] && <span className="muted small">{STATUS[s.status]}</span>
                )}
                {s.total > 0 && <GradeBadge grade={s.grade} />}
                <span className="chev" aria-hidden>
                  ›
                </span>
              </span>
            </button>
            {isOpen && (
              <div className="step-body stack" style={{ gap: '0.5rem' }}>
                <p className="muted small">{s.step.text}</p>
                {s.total > 0 && (
                  <>
                    <div className="progress">
                      <div style={{ width: `${Math.min(100, (100 * s.share) / (s.step.share ?? 1))}%` }} />
                    </div>
                    <span className="small muted">
                      {s.have} of {s.total} {LEVEL[s.step.level!]} · need {Math.ceil((s.step.share ?? 1) * s.total)}
                    </span>
                  </>
                )}
                <div className="row">
                  {link && (
                    <a className="btn primary" href={link}>
                      {s.step.speak ? 'Speak' : s.step.pool ? 'Study these' : 'Open'}
                    </a>
                  )}
                  {s.step.manual && !s.done && (
                    <button className={`btn ${link ? '' : 'primary'}`} onClick={() => tickStep(setId, s.step.id)}>
                      Mark done
                    </button>
                  )}
                </div>
              </div>
            )}
          </li>
        )
      })}
    </ol>
  )
}

/**
 * One quest line: title, grade, progress to moving on, and its steps. `folded` starts it closed
 * (Today), showing only the step that's up next until you open it.
 */
export function QuestCard({ state, setId, line, folded }: { state: State; setId: string; line: QuestLine; folded?: boolean }) {
  const [open, setOpen] = useState(!folded)
  const steps = questState(state, setId, line)
  const g = lessonGrade(state, setId, line)
  const doneN = steps.filter((s) => s.done).length
  const cur = steps.find((s) => s.status === 'current')
  const bar = line.finish.by === 'coverage' ? g.share / line.finish.fairWinds : g.anchored / Math.max(1, g.words)
  return (
    <section className={`card stack quest-card ${open ? 'open' : ''}`} style={{ gap: '0.75rem' }}>
      <button className="quest-head" onClick={() => setOpen(!open)} aria-expanded={open}>
        <div className="stack" style={{ gap: '0.1rem', minWidth: 0 }}>
          <span className="section-title">{line.source ? `Quest line · ${line.source.kind}` : 'Quest line'}</span>
          <h3>{line.title}</h3>
          {!open && (
            <span className="muted small">
              {cur ? (
                <>
                  Up next: <b>{cur.step.title}</b>
                  {cur.total > 0 && ` · ${cur.have}/${Math.ceil((cur.step.share ?? 1) * cur.total)}`}
                </>
              ) : (
                'All steps done'
              )}
            </span>
          )}
        </div>
        <span className="step-meta">
          <span className="muted small">
            {doneN}/{steps.length}
          </span>
          <GradeBadge grade={g.grade} />
          <span className="chev" aria-hidden>
            ›
          </span>
        </span>
      </button>
      <div className="progress">
        <div style={{ width: `${Math.min(100, 100 * bar)}%` }} />
      </div>
      {open && (
        <>
          <span className="muted small">
            {doneN} of {steps.length} steps · {g.summary} · <b>{g.toGo || g.finish}</b>
            {line.source && (
              <>
                {' · '}
                <a href={href('source', setId)}>the {line.source.kind}</a>
                {' · '}
                <a href={href('input', setId)}>read it</a>
              </>
            )}
          </span>
          <StepList setId={setId} steps={steps} />
        </>
      )}
    </section>
  )
}

export default function Quests({ setId }: { setId?: string }) {
  const state = useStore((s) => s)
  const ids = Object.keys(QUESTLINES).filter((k) => state.sets[k] && (!setId || k === setId))
  if (!ids.length) {
    return (
      <div className="card">
        <h2>No quest line yet</h2>
        <p className="muted">Lessons get a quest line from content/sets/&lt;id&gt;/quests.json.</p>
      </div>
    )
  }
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <h1>Quests</h1>
      {ids.map((id) => (
        <QuestCard key={id} state={state} setId={id} line={QUESTLINES[id]} folded={!setId && ids.length > 1} />
      ))}
      <p className="muted small">
        Select a step to see it and go study it. Steps tick themselves as your reviews move words along. Grades: the share of the step's
        words at its level, S+ under 60%, S, A from 80%, B 90%, C 95%, D 98%.
      </p>
    </div>
  )
}
