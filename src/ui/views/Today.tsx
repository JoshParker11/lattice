import { useMemo } from 'react'
import { CURRICULUM, targetLabel } from '../../core/content'
import { isPassed, nextAfter } from '../../core/curriculum'
import { levelRank } from '../../core/mastery'
import type { Objective } from '../../core/packet'
import { reconcile, replanToday, useLoopStatus } from '../../io/orchestrator'
import { connectGoogle, usesGoogle } from '../connect'
import { resolveCredits, today, updateSettings } from '../../state/store'
import { Bar, plural, Seg, Stat } from '../kit'
import { href } from '../router'
import { calendar, daySummaries, streakOf, useToday } from '../useToday'
import Vine, { nextMilestone } from '../Vine'
import { formInventory } from '../../core/forms'
import GateCard, { openGateUnit } from '../GateCard'

const ACTION: Record<Objective['kind'], string> = {
  repair: 'Repair', review: 'Review', teach: 'Learn', cards: 'Start', practice: 'Practise', check: 'Check', listen: 'Listen', speak: 'Talk', shadow: 'Shadow',
}

function Task({ o, n }: { o: Objective; n: number }) {
  return (
    <div className={`task ${o.done ? 'done' : ''}`}>
      <span className="tick" aria-hidden>{o.done ? '✓' : n}</span>
      <div className="stack" style={{ gap: '0.1rem' }}>
        <b>
          {o.title}
          {!o.required && !o.bonus && <span className="faint small"> · optional</span>}
        </b>
        <span className="muted small">
          {o.detail}
          {o.minutes ? ` · ~${o.minutes} min` : ''}
        </span>
        {o.progress[1] > 1 && !o.done && o.kind !== 'teach' && <Bar value={o.progress[0]} max={o.progress[1]} tone="good" />}
      </div>
      {o.done ? <span className="muted small">Done</span> : <a className="btn" href={href(...o.route.split('/'))}>{ACTION[o.kind]}</a>}
    </div>
  )
}

export default function Today() {
  const t = useToday()
  const loop = useLoopStatus()
  const cal = useMemo(() => {
    if (!t) return null
    const days = daySummaries(t.s)
    return { cells: calendar(days, t.date), streak: streakOf(days, t.date) }
  }, [t])
  if (!t || !cal) return <p className="muted">Getting today ready…</p>
  const { s, m, packet, work, rec, units } = t
  const own = units.filter((u) => !packet.bonus?.unitIds.includes(u.id))
  const unit = own.filter((u) => u.gate).at(-1) ?? own.at(-1)
  const bonusUnit = units.find((u) => packet.bonus?.unitIds.includes(u.id))
  const tasks = work.objectives.filter((o) => !o.bonus)
  const bonusTasks = work.objectives.filter((o) => o.bonus)
  const bonusLeft = bonusTasks.filter((o) => !o.done).reduce((a, o) => a + o.minutes, 0)
  const words = m.words
  const weekStart = new Date(Date.now() - 7 * 86_400_000).toISOString()
  const forms = m.forms
  const formsThisWeek = Object.values(forms.usableSince).filter((at) => at >= weekStart).length
  const cellsUsable = Object.values(m.targets).filter((x) => CURRICULUM.cells[x.id] && levelRank(x.prod.level) >= levelRank('usable')).length
  const unitNo = unit ? `Unit ${unit.code}` : 'Review'
  const next = unit ? nextAfter(CURRICULUM, m, unit) : null
  const unitStatus = unit ? m.units[unit.id] : null
  const aim = openGateUnit(units, m)
  const aimStatus = aim ? m.units[aim.id] : undefined
  const aimStarted = !!aimStatus?.gate && (aimStatus.taught || aimStatus.gate.recognition.n + aimStatus.gate.production.n + aimStatus.gate.transfer.n > 0)
  const pendingCredits = Object.values(s.credits).filter((c) => c.status === 'pending')
  const slotsToday = Object.values(s.slots).filter((x) => x.studyDate === t.date && x.kind !== 'maintenance' && x.status !== 'cancelled')
  const ready = slotsToday.filter((x) => x.status === 'ready').length
  const attention = Object.values(s.slots).filter((x) => x.status === 'needs_attention' || (x.status === 'imported' && x.problems.length)).length
  const minimum = s.settings.minimumDay === today()
  const weak = m.weaknesses.filter((w) => CURRICULUM.cells[w.targetId]).slice(0, 2)
  const r = rec.objective

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="card hero">
        <div className="spread" style={{ alignItems: 'flex-start' }}>
          <span className="section-title">Your Telugu</span>
          <span className="muted small">
            Today · {unitNo}
            {unit ? `: ${unit.title}` : ''}
          </span>
        </div>
        <div className="hero-stats">
          <div className="stack" style={{ gap: '0.1rem' }}>
            <span className="hero-num">
              {forms.productive.length}
              <span className="hero-of">/{nextMilestone(forms.productive.length)}</span>
            </span>
            <span className="muted small">forms you can use{formsThisWeek ? <span className="good"> · +{formsThisWeek} this week</span> : null}</span>
          </div>
          <Stat n={forms.recognized.length} label="forms recognized" hint="Each word form (velthunnaanu, velthunnaavu…) understood unaided in two sessions" />
          <Stat n={words.recognized.length} label="words recognized" hint="Headwords: go, I, now… however many forms of each you know" />
          <Stat n={cellsUsable} label="endings usable" hint="Grammar endings you produce unaided (see Progress for the atlas)" />
        </div>
        <Vine known={forms.productive.length} coming={forms.met.length - forms.productive.length} noun="forms you can use" />
        <span className="muted small">
          Met {plural(forms.met.length, 'form')} of {plural(new Set(forms.met.map((k) => formInventory(CURRICULUM).get(k)!.lexemeId)).size, 'word')} · a form is a word as you'd say it: velthunnaanu and velthunnaavu are two forms of "go" ·{' '}
          <a href={href('progress')}>progress</a>
        </span>
      </div>

      <div className="card stack mission" style={{ gap: '0.75rem' }}>
        <div className="spread">
          <span className="section-title">{unit ? `Unit ${unit.code} · ` : ''}Today's mission</span>
          <span className="muted small">
            {work.complete ? 'All required work done ✓' : `~${work.remainingMinutes} min left`} · {packet.budgetMinutes} min day
            {packet.mode !== 'full' && <span className="pill learning" style={{ marginLeft: 6 }}>{packet.mode === 'maintenance' ? 'review day' : 'lighter day'}</span>}
          </span>
        </div>
        <h2>{unit?.mission ?? 'Keep it warm: review and conversation'}</h2>
        {unit && <p className="muted small">Goal: {unit.goal}.</p>}
        {packet.reasons.slice(0, 2).map((x) => (
          <p key={x} className="small">{x}</p>
        ))}
        {r ? (
          <a className="next-action" href={href(...r.route.split('/'))}>
            <span className="stack" style={{ gap: '0.15rem' }}>
              <span className="section-title" style={{ color: 'inherit', opacity: 0.85 }}>Next</span>
              <b>{r.title}</b>
              <span className="small">{rec.reason}</span>
            </span>
            <span className="btn primary big">{ACTION[r.kind]} →</span>
          </a>
        ) : (
          <div className="notice ok">{rec.reason}</div>
        )}
        <div className="objectives">
          {tasks.map((o, i) => <Task key={o.id} o={o} n={i + 1} />)}
        </div>
        {bonusUnit && bonusTasks.length > 0 && (
          <div className="bonus stack" style={{ gap: '0.35rem' }}>
            <div className="spread">
              <span className="section-title">Bonus · optional</span>
              <span className="muted small">{bonusLeft ? `~${bonusLeft} min` : 'Done ✓'}</span>
            </div>
            <b>Unit {bonusUnit.code}: {bonusUnit.title}</b>
            <span className="muted small">{packet.bonus?.reason}</span>
            <div className="objectives">
              {bonusTasks.map((o, i) => <Task key={o.id} o={o} n={i + 1} />)}
            </div>
          </div>
        )}
        {aim && aimStarted && !isPassed(aimStatus) && <GateCard unit={aim} status={aimStatus} />}
        {(weak.length > 0 || next) && (
          <div className="stack small" style={{ gap: '0.3rem', borderTop: '1px dashed var(--border)', paddingTop: '0.75rem' }}>
            {weak.length > 0 && (
              <span>
                <b>Needs attention:</b> {weak.map((w) => `${targetLabel(w.targetId)}${w.quote ? ` (“${w.quote}”)` : ''}`).join(' · ')}
              </span>
            )}
            {unitStatus?.passedAt && !unitStatus.confirmedAt && <span className="muted">Passed; a quick check tomorrow confirms it.</span>}
            {next && !bonusUnit && <span className="muted">Next: {next.title}</span>}
          </div>
        )}
        <div className="more">
          <button className={`btn ${minimum ? 'primary' : 'ghost'}`} onClick={() => { updateSettings({ minimumDay: minimum ? '' : today() }); replanToday() }}>
            {minimum ? '10-minute day on' : '10-minute minimum day'}
          </button>
          <span className="muted small" style={{ marginLeft: 'auto' }}>Time today</span>
          <Seg value={s.settings.budgetMinutes} options={[[60, '60'], [90, '90'], [120, '120']]} onChange={(v) => { updateSettings({ budgetMinutes: v, minimumDay: '' }); replanToday() }} />
        </div>
      </div>

      <div className="card stack" style={{ gap: '0.5rem' }}>
        <div className="spread">
          <h3>Muse</h3>
          <span className="muted small">
            {loop.state === 'offline' ? (usesGoogle() ? 'not connected to Google Drive' : 'data folder offline') : loop.lastRun ? `checked ${new Date(loop.lastRun).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}
          </span>
        </div>
        {loop.state === 'offline' && usesGoogle() && (
          <div className="notice small row" style={{ justifyContent: 'space-between' }}>
            <span>Connect Google Drive so Muse can find today's sessions and your progress syncs.</span>
            <button className="btn small primary" onClick={() => void connectGoogle()}>Connect</button>
          </div>
        )}
        <p className="small">
          {ready
            ? `${plural(ready, 'voice session')} ready. Open Muse and say “Let's continue my Telugu.” Results come back here on their own.`
            : slotsToday.length
              ? 'Today\'s sessions are used. Opening Lattice prepares another; untracked chat with familiar words is always fine.'
              : 'Preparing today\'s sessions…'}
        </p>
        {attention > 0 && <a className="notice err small" href={href('speak')}>{plural(attention, 'result needs', 'results need')} a look →</a>}
        {pendingCredits.length > 0 && (
          <div className="notice row" style={{ justifyContent: 'space-between' }}>
            <span className="small">Muse heard {plural(pendingCredits.length, 'due card')} answered unaided. Count them as reviews?</span>
            <span className="row" style={{ gap: '0.4rem' }}>
              <button className="btn primary" onClick={() => resolveCredits(pendingCredits.map((c) => c.key), true)}>Apply</button>
              <button className="btn ghost" onClick={() => resolveCredits(pendingCredits.map((c) => c.key), false)}>Not now</button>
            </span>
          </div>
        )}
        <div className="row">
          <a className="btn" href={href('speak')}>Sessions & results</a>
          <button className="btn ghost" onClick={() => void reconcile('manual')}>Check for results</button>
        </div>
      </div>

      <div className="card stack" style={{ gap: '0.6rem' }}>
        <div className="spread">
          <h3>Streak</h3>
          <span className="muted small">
            {cal.streak.current} now · longest {cal.streak.longest} · {cal.streak.total} days studied · missed days are fine: nothing piles up
          </span>
        </div>
        <div className="cal-wrap">
          <div className="cal-days" aria-hidden>
            {['M', '', 'W', '', 'F', '', 'S'].map((d, i) => (
              <span key={i}>{d}</span>
            ))}
          </div>
          <div className="cal" role="img" aria-label={`Study calendar, last 12 weeks. ${cal.streak.total} days studied.`}>
            {cal.cells.map((c) => (
              <i key={c.date} className={`l${c.level} ${c.future ? 'future' : ''} ${c.date === t.date ? 'today' : ''}`} title={c.summary?.studied ? `${c.date}: ${Math.round(c.summary.minutes)} min, ${c.summary.reviews} reviews, ${c.summary.muse} Muse` : c.date} />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
