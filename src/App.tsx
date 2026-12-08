import { useEffect } from 'react'
import { signIn, useAuth } from './lib/google'
import { href, useRoute } from './lib/router'
import { useStore } from './lib/store'
import { useAutoSync, useSyncStatus } from './lib/useSync'
import Home from './views/Home'
import Lesson from './views/Lesson'
import Library from './views/Library'
import Notebook from './views/Notebook'
import Quests from './views/Quests'
import InputLibrary from './views/Input'
import ReaderPage from './views/Reader'
import Review from './views/Review'
import Settings from './views/Settings'
import Shadow from './views/Shadow'
import Source from './views/Source'
import { SpeakRoute } from './views/Speak'

// Lattice: Today (#/), reviews, shadowing, the quest line, input (stories to read and hear) and the lessons. The 3D island that
// briefly replaced these pages is retired (its code is in git history; docs/game/).
const NAV = [
  ['', 'Today'],
  ['review', 'Review'],
  ['shadow', 'Shadow'],
  ['quests', 'Quests'],
  ['input', 'Input'],
  ['notebook', 'Notebook'],
  ['library', 'Library'],
  ['settings', 'Settings'],
] as const

function SyncPill() {
  const auth = useAuth()
  const sync = useSyncStatus()
  const dirty = useStore((s) => s.dirty)
  let cls = ''
  let label = 'Not connected'
  if (auth.status === 'signed-in') {
    if (sync.state === 'syncing') [cls, label] = ['busy', 'Syncing…']
    else if (sync.state === 'error') [cls, label] = ['err', 'Sync error']
    else if (sync.state === 'needs-sheet') [cls, label] = ['err', 'Create your sheet']
    else [cls, label] = ['ok', dirty ? 'Changes pending' : 'Synced']
  } else if (auth.wasConnected) {
    // One tap reconnects without leaving the page; Google skips the consent screen.
    return (
      <button className="sync-pill" onClick={() => void signIn()} title="Reconnect Google Sheets">
        <span className="dot err" />
        {auth.status === 'signing-in' ? 'Connecting…' : 'Tap to reconnect'}
      </button>
    )
  }
  return (
    <a className="sync-pill" href={href('settings')} title="Google Sheets sync">
      <span className={`dot ${cls}`} />
      {label}
    </a>
  )
}

export default function App() {
  useAutoSync()
  const route = useRoute()
  const [section = '', ...rest] = route
  const routeKey = route.join('/')
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [routeKey])

  let view
  switch (section) {
    case 'review':
      view = <Review key={routeKey} mode={rest[0]} />
      break
    case 'study':
      view = <Review key={routeKey} mode="step" setId={rest[0]} stepId={rest[1]} />
      break
    case 'shadow':
      view = <Shadow key={routeKey} more={rest[0] === 'more'} />
      break
    case 'quests':
      view = <Quests setId={rest[0]} />
      break
    case 'speak':
      view = <SpeakRoute key={routeKey} rest={rest} />
      break
    case 'source':
      view = <Source setId={rest[0]} />
      break
    case 'input':
      view = rest[0] ? <ReaderPage key={rest[0]} id={rest[0]} at={rest[1]} /> : <InputLibrary />
      break
    case 'lesson':
      view = <Lesson setId={rest[0]} />
      break
    case 'notebook':
      view = <Notebook pageId={rest[0]} />
      break
    case 'library':
      view = <Library />
      break
    case 'settings':
      view = <Settings />
      break
    default:
      view = <Home />
  }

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
            <a key={path} href={href(path)} className={section === path || (path === '' && section === 'today') ? 'active' : ''}>
              {label}
            </a>
          ))}
        </nav>
        <SyncPill />
      </header>
      <main className={`page ${section === 'notebook' ? 'wide' : ''}`}>{view}</main>
    </>
  )
}
