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

// Line icons for the phone tab bar (24×24, drawn with currentColor).
const ICONS: Record<string, string> = {
  '': 'M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z',
  learn: 'M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5zM12 6v13.5',
  review: 'M5 12a7 7 0 0 1 12-4.9L19 9M19 4v5h-5M19 12a7 7 0 0 1-12 4.9L5 15M5 20v-5h5',
  listen: 'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z',
  speak: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3zM6 11a6 6 0 0 0 12 0M12 17v4M9 21h6',
  progress: 'M5 20V13M10 20V8M15 20v-5M20 20V4',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM19.4 13.5l1.6 1.2-2 3.4-1.9-.7a7 7 0 0 1-1.7 1L15 20.5h-4l-.4-2.1a7 7 0 0 1-1.7-1l-1.9.7-2-3.4 1.6-1.2a7 7 0 0 1 0-3L5 9.3l2-3.4 1.9.7a7 7 0 0 1 1.7-1L11 3.5h4l.4 2.1a7 7 0 0 1 1.7 1l1.9-.7 2 3.4-1.6 1.2a7 7 0 0 1 0 3z',
}

function Icon({ name }: { name: string }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}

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
      view = <Practice key={key} mode={rest[0] === 'focus' ? 'practice' : rest[0]} target={rest[0] === 'focus' ? rest[1] : undefined} unitId={rest[0] === 'gate' ? rest[1] : undefined} />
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
        <a className={`topbar-settings ${active === 'settings' ? 'active' : ''}`} href={href('settings')} aria-label="Settings">
          <Icon name="settings" />
        </a>
      </header>
      <main className="page">
        <Boundary resetKey={key}>{view}</Boundary>
      </main>
      {/* Phones: the sections move to a tab bar along the bottom (Settings stays in the header). */}
      <nav className="tabbar" aria-label="Sections">
        {NAV.filter(([path]) => path !== 'settings').map(([path, label]) => (
          <a key={path} href={href(path)} className={active === path ? 'active' : ''} aria-current={active === path ? 'page' : undefined}>
            <Icon name={path} />
            <span>{label}</span>
          </a>
        ))}
      </nav>
    </>
  )
}
