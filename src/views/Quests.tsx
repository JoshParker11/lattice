// A lesson's quest line: the steps in order, each with its progress and grade.

import { QUESTLINES } from '../lib/content'
import { lessonGrade, questState, tickStep } from '../lib/questline'
import { href } from '../lib/router'
import { useStore } from '../lib/store'
import { GradeBadge } from './Home'

const LEVEL = { started: 'started', settled: 'settled (1+ day each way)', anchored: 'anchored (7+ days each way)', known: 'known (21+ days)' } as const

export default function Quests({ setId }: { setId?: string }) {
  const state = useStore((s) => s)
  const id = setId ?? Object.keys(QUESTLINES).find((k) => state.sets[k])
  const line = id ? QUESTLINES[id] : undefined
  if (!id || !line) {
    return (
      <div className="card">
        <h2>No quest line yet</h2>
        <p className="muted">Lessons get a quest line from content/sets/&lt;id&gt;/quests.json.</p>
      </div>
    )
  }
  const steps = questState(state, id, line)
  const g = lessonGrade(state, id, line)
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="card hero">
        <div className="spread">
          <div className="stack" style={{ gap: '0.2rem' }}>
            <span className="section-title">Quest line</span>
            <h1>{line.title}</h1>
          </div>
          <GradeBadge grade={g.grade} />
        </div>
        <div className="progress">
          <div style={{ width: `${(100 * g.anchored) / Math.max(1, g.words)}%` }} />
        </div>
        <span className="muted small">
          {g.anchored} of {g.words} words anchored ({Math.round(100 * g.share)}%). Move on at {line.finish.anchored}, Fair winds at {line.finish.fairWinds}.{' '}
          <b>{g.finish === 'Not yet' ? `${g.toFinish} to go.` : g.finish + '.'}</b>
        </span>
      </div>

      <ol className="quest-list">
        {steps.map((s, i) => (
          <li key={s.step.id} className={`card ${s.status}`}>
            <span className="qnum">{s.done ? '✓' : i + 1}</span>
            <div className="stack" style={{ gap: '0.3rem' }}>
              <div className="spread">
                <h3>{s.step.title}</h3>
                {s.total > 0 && <GradeBadge grade={s.grade} />}
              </div>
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
              {(s.step.link || (s.step.manual && !s.done)) && (
                <div className="row">
                  {s.step.link && (
                    <a className="btn" href={href(...s.step.link.split('/'))}>
                      Open
                    </a>
                  )}
                  {s.step.manual && !s.done && (
                    <button className="btn primary" onClick={() => tickStep(id, s.step.id)}>
                      Mark done
                    </button>
                  )}
                </div>
              )}
            </div>
          </li>
        ))}
      </ol>
      <p className="muted small">
        Steps tick themselves as your reviews move words along; there's nothing extra to do for them beyond Today's work. Grades: the share of
        the step's words at its level, S+ under 60%, S, A from 80%, B 90%, C 95%, D 98%.
      </p>
    </div>
  )
}
