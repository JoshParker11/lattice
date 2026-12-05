import { lazy, Suspense, useEffect } from 'react'
import { useAuth } from './lib/google'
import { href, useRoute } from './lib/router'
import { useStore } from './lib/store'
import { useAutoSync, useSyncStatus } from './lib/useSync'
import Home from './views/Home'
import Library from './views/Library'
import Notebook from './views/Notebook'
import Review from './views/Review'
import Settings from './views/Settings'

// The island is the app (#/ and #/isle/<island>), with the Ledger (#/ledger) and a 3D-free
// quick review (#/quick). They load lazily, so the engine stays out of the classic pages.
const IsleView = lazy(() => import('./isle/IsleView'))
const Ledger = lazy(() => import('./isle/screens/Ledger'))
const QuickReview = lazy(() => import('./isle/screens/QuickReview'))

// The classic Lattice pages, kept reachable while the island replaces them.
const NAV = [
  ['isle', 'Island'],
  ['today', 'Today'],
  ['review', 'Review'],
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
  } else if (auth.wasConnected) [cls, label] = ['err', 'Sign in to sync']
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

  if (section === '' || section === 'isle' || section === 'ledger' || section === 'quick') {
    return (
      <Suspense fallback={null}>
        {section === 'ledger' ? <Ledger tab={rest[0]} /> : section === 'quick' ? <QuickReview /> : <IsleView islandId={rest[0]} />}
      </Suspense>
    )
  }

  let view
  switch (section) {
    case 'review':
      view = <Review />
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
        <a className="brand" href={href('today')}>
          <span className="brand-mark">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="white" strokeWidth="1.8" strokeLinecap="round">
              <path d="M3 2v10M7 2v10M11 2v10M3 7h8" />
            </svg>
          </span>
          Lattice
        </a>
        <nav className="nav">
          {NAV.map(([path, label]) => (
            <a key={path} href={href(path)} className={section === path ? 'active' : ''}>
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
