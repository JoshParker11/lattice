import { useMemo } from 'react'
import { useAuth } from '../lib/google'
import { buildQueue } from '../lib/queue'
import { href } from '../lib/router'
import { todayStats, useStore, type State } from '../lib/store'
import type { ItemStatus } from '../lib/types'

const STATUS_ORDER: [ItemStatus, string, string][] = [
  ['mature', 'Mature', 'var(--good)'],
  ['review', 'Reviewing', 'var(--accent)'],
  ['learning', 'Learning', 'var(--warn)'],
  ['new', 'New', 'var(--info)'],
  ['suspended', 'Suspended', 'var(--faint)'],
]

function statusCounts(s: State, kind: 'word' | 'sentence') {
  const counts: Record<ItemStatus, number> = { new: 0, learning: 0, review: 0, mature: 0, suspended: 0 }
  let total = 0
  for (const i of Object.values(s.items)) {
    if (i.kind !== kind) continue
    counts[i.status] += 1
    total += 1
  }
  return { counts, total }
}

function Breakdown({ title, data }: { title: string; data: ReturnType<typeof statusCounts> }) {
  return (
    <div className="card stack" style={{ gap: '0.75rem' }}>
      <div className="spread">
        <h3>{title}</h3>
        <span className="muted small">{data.total}</span>
      </div>
      <div className="bar">
        {STATUS_ORDER.map(([k, , color]) =>
          data.counts[k] ? <div key={k} style={{ width: `${(data.counts[k] / data.total) * 100}%`, background: color }} /> : null,
        )}
      </div>
      <div className="row small muted" style={{ gap: '0.9rem' }}>
        {STATUS_ORDER.filter(([k]) => data.counts[k]).map(([k, label, color]) => (
          <span key={k} className="row" style={{ gap: '0.35rem' }}>
            <span className="dot" style={{ background: color }} />
            {label} {data.counts[k]}
          </span>
        ))}
      </div>
    </div>
  )
}

export default function Home() {
  const state = useStore((s) => s)
  const auth = useAuth()
  const { dueCount, newCount } = useMemo(() => buildQueue(state, { kind: 'all', dir: 'both' }), [state])
  const stats = useMemo(() => todayStats(state), [state])
  const words = useMemo(() => statusCounts(state, 'word'), [state])
  const sentences = useMemo(() => statusCounts(state, 'sentence'), [state])
  const empty = words.total + sentences.total === 0
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  if (empty) {
    return (
      <div className="stack" style={{ gap: '1.5rem' }}>
        <h1>Welcome to Lattice</h1>
        <p className="muted">Your hub for language study. Two steps to get going:</p>
        <div className="grid-2">
          <a className="card stack" href={href('settings')} style={{ textDecoration: 'none' }}>
            <span className="section-title">Step 1</span>
            <h2>Import your notebook</h2>
            <p className="muted small">Drop in the Telugu notebook export (.zip). Words, sentences and verb seed trees load straight away.</p>
          </a>
          <a className="card stack" href={href('settings')} style={{ textDecoration: 'none' }}>
            <span className="section-title">Step 2</span>
            <h2>Connect Google Sheets</h2>
            <p className="muted small">Your progress is saved to a sheet in your Drive that you, and any agent you share it with, can read and extend.</p>
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="stack" style={{ gap: '1.5rem' }}>
      <div className="spread">
        <h1>{greeting}</h1>
        <span className="pill">తెలుగు · Telugu</span>
      </div>

      <div className="card hero">
        <div className="spread" style={{ alignItems: 'flex-end' }}>
          <div className="stack" style={{ gap: '0.35rem' }}>
            <span className="section-title">Ready to review</span>
            <div className="row" style={{ alignItems: 'baseline', gap: '1rem' }}>
              <span className="hero-num">{dueCount + newCount}</span>
              <span className="muted">
                {dueCount} due · {newCount} new
              </span>
            </div>
          </div>
          <a className="btn primary big" href={href('review')}>
            {dueCount + newCount ? 'Start review' : 'Open review'}
          </a>
        </div>
        <div className="grid-4">
          <div className="stat">
            <b>{stats.streak}</b>
            <span>day streak</span>
          </div>
          <div className="stat">
            <b>{stats.reviewsToday}</b>
            <span>reviews today</span>
          </div>
          <div className="stat">
            <b>{stats.newToday}</b>
            <span>new cards today</span>
          </div>
          <div className="stat">
            <b>{state.pages.length}</b>
            <span>notebook pages</span>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <Breakdown title="Words" data={words} />
        <Breakdown title="Sentences" data={sentences} />
      </div>

      <div className="grid-2">
        <a className="card stack" href={href('notebook')} style={{ textDecoration: 'none', gap: '0.35rem' }}>
          <h3>Notebook →</h3>
          <p className="muted small">Verb seed trees, pronoun grids and conversation practice.</p>
        </a>
        {auth.status !== 'signed-in' && (
          <a className="card stack" href={href('settings')} style={{ textDecoration: 'none', gap: '0.35rem' }}>
            <h3>{auth.wasConnected ? 'Reconnect Google Sheets →' : 'Connect Google Sheets →'}</h3>
            <p className="muted small">Progress is only on this device until the sheet is connected.</p>
          </a>
        )}
      </div>
    </div>
  )
}
