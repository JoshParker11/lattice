import { useEffect, useMemo } from 'react'
import { QUESTLINES } from '../lib/content'
import { calendar, daySummaries, ensureShadowSet, knownTrend, nextMilestone, noteComplete, streakOf, todayWork } from '../lib/daily'
import { useAuth } from '../lib/google'
import { lessonGrade, logMetSteps, questState } from '../lib/questline'
import { href } from '../lib/router'
import { dateKey, updateDay, useStore, type State } from '../lib/store'
import type { ItemStatus } from '../lib/types'

const STATUS_ORDER: [ItemStatus, string, string][] = [
  ['mature', 'Known', 'var(--good)'],
  ['review', 'Reviewing', 'var(--accent)'],
  ['learning', 'Learning', 'var(--warn)'],
  ['new', 'Not started', 'var(--border)'],
]

function statusCounts(s: State, kind: 'word' | 'sentence') {
  const counts: Record<ItemStatus, number> = { new: 0, learning: 0, review: 0, mature: 0, suspended: 0 }
  let total = 0
  for (const i of Object.values(s.items)) {
    if (i.kind !== kind || i.suspended) continue
    counts[i.status] += 1
    total += 1
  }
  return { counts, total }
}

function RankBar({ data }: { data: ReturnType<typeof statusCounts> }) {
  return (
    <>
      <div className="bar">
        {STATUS_ORDER.map(([k, , color]) =>
          data.counts[k] ? <div key={k} style={{ width: `${(data.counts[k] / data.total) * 100}%`, background: color }} title={`${k}: ${data.counts[k]}`} /> : null,
        )}
      </div>
      <div className="row small muted" style={{ gap: '0.9rem' }}>
        {STATUS_ORDER.map(([k, label, color]) => (
          <span key={k} className="row" style={{ gap: '0.35rem' }}>
            <span className="dot" style={{ background: color }} />
            {label} {data.counts[k]}
          </span>
        ))}
      </div>
    </>
  )
}

function Task({ done, title, detail, action, to }: { done: boolean; title: string; detail: string; action: string; to: string }) {
  return (
    <div className={`task ${done ? 'done' : ''}`}>
      <span className="tick" aria-hidden>{done ? '✓' : ''}</span>
      <div className="stack" style={{ gap: '0.1rem' }}>
        <b>{title}</b>
        <span className="muted small">{detail}</span>
      </div>
      {done ? <span className="muted small">Done</span> : <a className="btn primary" href={to}>{action}</a>}
    </div>
  )
}

export function GradeBadge({ grade }: { grade: string }) {
  return <span className={`grade g-${grade === 'S+' ? 'Sp' : grade}`}>{grade}</span>
}

export default function Home() {
  const state = useStore((s) => s)
  const auth = useAuth()
  const work = useMemo(() => todayWork(state), [state])
  const days = useMemo(() => daySummaries(state), [state])
  const streak = useMemo(() => streakOf(days), [days])
  const cells = useMemo(() => calendar(days), [days])
  const trend = useMemo(() => knownTrend(state), [state])
  const words = useMemo(() => statusCounts(state, 'word'), [state])
  const sentences = useMemo(() => statusCounts(state, 'sentence'), [state])
  const lines = Object.entries(QUESTLINES).filter(([id]) => state.sets[id])

  useEffect(() => {
    ensureShadowSet()
    noteComplete(work)
    for (const [id, line] of lines) logMetSteps(id, line)
  })

  if (words.total + sentences.total === 0) {
    return (
      <div className="stack" style={{ gap: '1.5rem' }}>
        <h1>Lattice</h1>
        <p className="muted">Loading your lessons…</p>
      </div>
    )
  }

  const next = nextMilestone(trend.known)
  const wordsLeft = work.words.due + work.words.fresh
  const sentLeft = work.sentences.due + work.sentences.fresh
  const shadowDone = work.shadow.done >= work.shadow.target

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="card hero">
        <div className="spread" style={{ alignItems: 'flex-end' }}>
          <div className="stack" style={{ gap: '0.2rem' }}>
            <span className="section-title">Known words</span>
            <div className="row" style={{ alignItems: 'baseline', gap: '0.8rem' }}>
              <span className="hero-num">{trend.known}</span>
              {trend.week > 0 && <span className="good">+{trend.week} this week</span>}
            </div>
            <span className="muted small">
              {next - trend.known} more to reach {next} known
            </span>
          </div>
          <div className="stack streak" style={{ gap: '0.1rem', alignItems: 'flex-end' }}>
            <span className="hero-num small-num">{streak.current}</span>
            <span className="muted small">day streak</span>
          </div>
        </div>
        <RankBar data={words} />
        <span className="muted small">
          Sentences: {sentences.counts.mature} known, {sentences.counts.review} reviewing, {sentences.counts.learning} learning, {sentences.counts.new} not started
        </span>
      </div>

      <div className="card stack" style={{ gap: '0.5rem' }}>
        <div className="spread">
          <h2>Today</h2>
          {work.complete ? <span className="pill mature">All done ✓</span> : <span className="muted small">{[wordsLeft > 0, sentLeft > 0, !shadowDone].filter(Boolean).length} to go</span>}
        </div>
        <Task done={wordsLeft === 0} title="Words" detail={`${work.words.due} due · ${work.words.fresh} new`} action="Review" to={href('review', 'word')} />
        <Task done={sentLeft === 0} title="Sentences, active recall" detail={`${work.sentences.due} due · ${work.sentences.fresh} new · say them out loud`} action="Recall" to={href('review', 'sentence')} />
        <Task
          done={shadowDone}
          title="Shadowing"
          detail={`${Math.min(work.shadow.done, work.shadow.target)} of ${work.shadow.target} reps · ${work.shadow.ids.length} sentences × ${work.shadow.repsEach}`}
          action="Shadow"
          to={href('shadow')}
        />
        <div className="more">
          <span className="muted small">More, when you have time:</span>
          <button className="btn ghost" onClick={() => updateDay(dateKey(), (d) => ({ extraNew: d.extraNew + 5 }))}>
            +5 new words
          </button>
          <a className="btn ghost" href={href('review', 'ahead')}>
            Practise ahead
          </a>
          <a className="btn ghost" href={href('shadow', 'more')}>
            Shadow more
          </a>
        </div>
      </div>

      {lines.map(([id, line]) => {
        const steps = questState(state, id, line)
        const g = lessonGrade(state, id, line)
        const cur = steps.find((s) => s.status === 'current')
        const doneN = steps.filter((s) => s.done).length
        return (
          <a key={id} className="card stack quest-card" href={href('quests', id)} style={{ gap: '0.6rem', textDecoration: 'none' }}>
            <div className="spread">
              <div className="stack" style={{ gap: '0.1rem' }}>
                <span className="section-title">Quest line</span>
                <h3>{line.title}</h3>
              </div>
              <GradeBadge grade={g.grade} />
            </div>
            <div className="steps-mini">
              {steps.map((s) => (
                <span key={s.step.id} className={s.status} title={s.step.title} />
              ))}
            </div>
            {cur ? (
              <div className="stack" style={{ gap: '0.2rem' }}>
                <span>
                  <b>Next:</b> {cur.step.title}
                  {cur.total > 0 && (
                    <span className="muted small">
                      {' '}
                      · {cur.have}/{cur.total}
                    </span>
                  )}
                </span>
                {cur.total > 0 && (
                  <div className="progress">
                    <div style={{ width: `${Math.min(100, (100 * cur.share) / (cur.step.share ?? 1))}%` }} />
                  </div>
                )}
              </div>
            ) : (
              <span>
                <b>Quest line complete.</b>
              </span>
            )}
            <span className="muted small">
              {doneN} of {steps.length} steps · {g.anchored} of {g.words} words anchored ·{' '}
              {g.finish === 'Not yet' ? `${g.toFinish} more to move on` : g.finish}
            </span>
          </a>
        )
      })}

      <div className="card stack" style={{ gap: '0.6rem' }}>
        <div className="spread">
          <h3>Streak</h3>
          <span className="muted small">
            {streak.current} now · longest {streak.longest} · {streak.total} days studied · {streak.complete} complete
          </span>
        </div>
        <div className="cal" role="img" aria-label={`Study calendar, last 12 weeks. ${streak.total} days studied.`}>
          {cells.map((c) => (
            <i
              key={c.date}
              className={`l${c.level} ${c.future ? 'future' : ''} ${c.date === dateKey() ? 'today' : ''}`}
              title={c.summary?.studied ? `${c.date}: ${c.summary.reviews} reviews, ${c.summary.shadow} shadow reps${c.summary.done ? ', all done' : ''}` : c.date}
            />
          ))}
        </div>
        <div className="row small muted" style={{ gap: '0.9rem' }}>
          <span className="row" style={{ gap: '0.35rem' }}>
            <i className="cal-key l1" /> studied
          </span>
          <span className="row" style={{ gap: '0.35rem' }}>
            <i className="cal-key l2" /> a big day
          </span>
          <span className="row" style={{ gap: '0.35rem' }}>
            <i className="cal-key l3" /> everything done
          </span>
        </div>
      </div>

      {auth.status !== 'signed-in' && (
        <a className="card stack" href={href('settings')} style={{ textDecoration: 'none', gap: '0.35rem' }}>
          <h3>{auth.wasConnected ? 'Reconnect Google Sheets →' : 'Connect Google Sheets →'}</h3>
          <p className="muted small">Progress is only on this device until the sheet is connected.</p>
        </a>
      )}
    </div>
  )
}
