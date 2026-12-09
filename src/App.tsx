import { useEffect } from 'react'
import { useAuth } from './io/google'
import { useLoop, useLoopStatus } from './io/orchestrator'
import { connectGoogle, usesGoogle } from './ui/connect'
import { useStore } from './state/store'
import Boundary from './ui/Boundary'
import { href, useRoute } from './ui/router'
import Learn from './ui/views/Learn'
import Listen from './ui/views/Listen'
import Practice from './ui/views/Practice'
import Progress from './ui/views/Progress'
import Review from './ui/views/Review'
import Settings from './ui/views/Settings'
import Speak from './ui/views/Speak'
import Today from './ui/views/Today'

const NAV = [
  ['', 'Today'],
  ['learn', 'Learn'],
  ['review', 'Review'],
  ['listen', 'Listen'],
  ['speak', 'Speak'],
  ['progress', 'Progress'],
  ['settings', 'Settings'],
] as const

function SyncPill() {
  const loop = useLoopStatus()
  const dirty = useStore((s) => s.dirty)
  const ready = useStore((s) => Object.values(s.slots).filter((x) => x.status === 'ready' && x.kind !== 'maintenance').length)
  const auth = useAuth()
  if (loop.state === 'offline' && usesGoogle()) {
    // One tap signs in again (Google skips the consent screen after the first time).
    return (
      <button className="sync-pill" onClick={() => void connectGoogle()} title={loop.message}>
        <span className="dot err" />
        {auth.status === 'signing-in' ? 'Connecting…' : auth.wasConnected ? 'Tap to reconnect' : 'Connect Google Drive'}
      </button>
    )
  }
  const [cls, label] =
    loop.state === 'working' ? ['busy', 'Syncing…']
    : loop.state === 'offline' ? ['err', 'Offline']
    : loop.state === 'error' ? ['err', 'Sync problem']
    : [ready ? 'ok' : '', ready ? `Muse: ${ready} ready` : dirty ? 'Changes pending' : 'Synced']
  return (
    <a className="sync-pill" href={href(loop.state === 'idle' ? 'speak' : 'settings')} title={loop.message || 'Data folder and Muse sessions'}>
      <span className={`dot ${cls}`} />
      {label}
    </a>
  )
}

export default function App() {
  const route = useRoute()
  const [section = '', ...rest] = route
  useLoop(section === 'speak')
  const key = route.join('/')
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [key])

  let view
  switch (section) {
    case 'learn':
      view = <Learn />
      break
    case 'practice':
      view = <Practice key={key} mode={rest[0] === 'focus' ? 'practice' : rest[0]} target={rest[0] === 'focus' ? rest[1] : undefined} />
      break
    case 'review':
      view = <Review key={key} mode={rest[0]} />
      break
    case 'listen':
      view = <Listen key={key} tab={rest[0]} assetId={rest[0] === 'clip' ? rest[1] : undefined} />
      break
    case 'speak':
      view = <Speak />
      break
    case 'progress':
      view = <Progress />
      break
    case 'settings':
      view = <Settings />
      break
    default:
      view = <Today />
  }
  const active = section === 'practice' ? 'learn' : section

  return (
    <>
      <header className="topbar">
        <a className="brand" href={href('')}>
          <span className="brand-mark">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round">
              <path d="M3 2v10M7 2v10M11 2v10M3 7h8" />
            </svg>
          </span>
          Lattice
        </a>
        <nav className="nav">
          {NAV.map(([path, label]) => (
            <a key={path} href={href(path)} className={active === path ? 'active' : ''}>
              {label}
            </a>
          ))}
        </nav>
        <SyncPill />
      </header>
      <main className="page">
        <Boundary resetKey={key}>{view}</Boundary>
      </main>
    </>
  )
}
