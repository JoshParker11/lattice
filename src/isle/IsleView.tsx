// The island screen, the heart of the app. One island is loaded at a time (src/scene/region.js);
// sailing shows a sea chart while the next island is built behind it, then the old one is
// dropped. Everything shown comes from Lattice data through src/game/islands.ts, and every study
// screen opens in the parchment panel beside the world (full screen on a phone, with the 3D
// paused).

import { useEffect, useMemo, useRef, useState } from 'react'
import { HOME, islandModel, listIslands, type IslandModel } from '../game/islands'
import { islandQuests, LIGHTHOUSE_COST, onwardOpen, recordQuests, type QuestStatus } from '../game/quests'
import { TOTEM_TIERS } from '../game/ranks'
import { balance, setFlag, spend, updateSave, useSave } from '../game/save'
import { recordPeaks } from '../game/trees'
import { href } from '../lib/router'
import { useStore } from '../lib/store'
import { useSyncStatus } from '../lib/useSync'
import { createRegion } from '../scene/region.js'
import { Head, SvgDefs, useParchment } from './kit'
import { LessonBook, QuestBoard, Signpost } from './screens/Book'
import { Drill, Market, type DrillScope } from './screens/Market'
import { Raid } from './screens/Raid'
import { Shadow, TreeCard, Water } from './screens/Trees'

type Region = ReturnType<typeof createRegion>
type ScreenName = 'dock' | 'totem' | 'tree' | 'water' | 'shadow' | 'market' | 'raid' | 'drill' | 'book' | 'quests' | 'puzzle'
type Screen = { name: ScreenName; arg?: string; n: number }

/** Screens that are a study session: full screen on phones, with the island paused behind. */
const STUDY: ScreenName[] = ['water', 'shadow', 'market', 'raid', 'drill', 'book', 'puzzle']
const quality = () => (window.matchMedia('(pointer: coarse)').matches ? 'mobile' : 'high')
const portrait = () => window.innerWidth <= window.innerHeight

export default function IsleView({ islandId }: { islandId?: string }) {
  useParchment()
  const host = useRef<HTMLDivElement>(null)
  const labels = useRef<HTMLDivElement>(null)
  const region = useRef<Region | null>(null)
  const savedIsland = useSave((s) => s.prefs.island)
  const sets = useStore((s) => s.sets)
  const id = islandId && (islandId === HOME || sets[islandId]) ? islandId : savedIsland === HOME || sets[savedIsland] ? savedIsland : HOME

  const items = useStore((s) => s.items)
  const cards = useStore((s) => s.cards)
  const peaks = useSave((s) => s.peaks)
  const flags = useSave((s) => s.flags)
  const ledger = useSave((s) => s.ledger)
  const islands = useStore((s) => s.islands)
  const log = useStore((s) => s.log)
  const agentTasks = useStore((s) => s.agent)
  const timber = useSave((s) => balance(s, 'timber'))
  const model = useMemo(() => islandModel(id), [id, items, cards, sets, peaks, flags, islands]) // eslint-disable-line react-hooks/exhaustive-deps
  // The island's quests, measured from the data; completions go to the quest log (and a toast).
  const quests: QuestStatus[] = useMemo(() => (model.kind === 'lesson' ? islandQuests(id, model) : []), [model, flags, ledger, log, agentTasks]) // eslint-disable-line react-hooks/exhaustive-deps
  const [toast, setToast] = useState('')
  useEffect(() => {
    if (model.kind !== 'lesson') return
    const fresh = recordQuests(id, quests, model.trees.map((t) => t.key))
    if (fresh.length) setToast(`Quest complete: ${fresh.map((q) => q.title).join(', ')}`)
  }, [quests]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(t)
  }, [toast])
  const modelRef = useRef(model)
  modelRef.current = model

  const [screen, setScreen] = useState<Screen | null>(null)
  const [voyage, setVoyage] = useState<{ from: string; to: string } | null>(null)
  const [error, setError] = useState('')
  const open = (name: ScreenName, arg?: string) => setScreen((s) => ({ name, arg, n: (s?.n ?? 0) + 1 }))
  const close = () => setScreen(null)

  useEffect(() => {
    recordPeaks()
  }, [cards])

  // One region per island: switching islands (under the voyage chart) drops the old one and
  // builds the next. Leaving the island screen drops it too, freeing its WebGL context.
  useEffect(() => {
    if (!host.current || !labels.current) return
    let r: Region
    try {
      r = createRegion({
        host: host.current,
        labels: labels.current,
        model: modelRef.current,
        timber,
        quality: quality(),
        onTap: (t: { type: string; key?: string }) => {
          if (t.type === 'tree') open('tree', t.key)
          else if (t.type === 'dock') open('dock')
          else if (t.type === 'market') open('market')
          else if (t.type === 'raid') open('raid')
          else if (t.type === 'camp') open('shadow')
          else if (t.type === 'totem') open('totem')
          else if (t.type === 'book') open('book')
        },
      })
    } catch (e) {
      console.error(e)
      setError(String((e as Error)?.message ?? e))
      return
    }
    region.current = r
    ;(window as unknown as { isle?: Region }).isle = r // for debugging and performance checks
    setScreen(null)
    if (savedIsland !== id) updateSave((s) => ({ ...s, prefs: { island: id, updated: new Date().toISOString() } }))
    return () => {
      r.dispose()
      if (region.current === r) region.current = null
    }
  }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    region.current?.update(model, timber)
  }, [model, timber])

  // The panel, and on phones a full-screen study session with the 3D paused.
  const studying = !!screen && STUDY.includes(screen.name)
  useEffect(() => {
    document.body.classList.toggle('panel-on', !!screen)
    region.current?.setPanel(!!screen && !(studying && portrait()))
    document.body.classList.toggle('study', studying)
    const pause = () => region.current?.setPaused(studying && portrait())
    pause()
    window.addEventListener('resize', pause)
    return () => window.removeEventListener('resize', pause)
  }, [screen, studying])
  useEffect(() => {
    if (screen?.name === 'tree' && screen.arg) region.current?.focusTree(screen.arg)
    if (!screen) region.current?.overview()
  }, [screen])

  function sail(to: string) {
    if (to === id) return close()
    close()
    setVoyage({ from: model.title, to: to === HOME ? 'Home' : (sets[to]?.title ?? to) })
    setTimeout(() => {
      window.location.hash = href('isle', to)
    }, 700)
    setTimeout(() => setVoyage(null), 2600)
  }

  let body = null
  if (screen) {
    const go = (name: string, arg?: string) => open(name as ScreenName, arg)
    switch (screen.name) {
      case 'dock':
        body = <Dock model={model} quests={quests} timber={timber} onSail={sail} go={go} />
        break
      case 'totem':
        body = <Totem model={model} />
        break
      case 'tree':
        body = <TreeCard model={model} treeKey={screen.arg!} go={go} />
        break
      case 'water':
        body = <Water key={screen.n} model={model} treeKey={screen.arg} go={go} />
        break
      case 'shadow':
        body = <Shadow key={screen.n} model={model} treeKey={screen.arg} onChop={() => region.current?.chop()} />
        break
      case 'market':
        body = model.kind === 'lesson' ? <Market key={screen.n} setId={model.id} initial={screen.arg as 'sort'} /> : <AtHome what="The market" />
        break
      case 'drill':
        body = <Drill key={screen.n} setId={model.id} scope={screen.arg as DrillScope} onDone={() => (screen.arg?.startsWith('tree:') ? open('tree', screen.arg.slice(5)) : open('market'))} />
        break
      case 'book':
        body = <LessonBook key={screen.n} model={model} onDone={() => open('quests')} />
        break
      case 'quests':
        body = <QuestBoard model={model} statuses={quests} go={go} />
        break
      case 'puzzle': {
        const q = quests.find((x) => x.def.id === screen.arg)?.def
        body = q ? <Signpost key={screen.n} model={model} quest={q} onDone={() => open('quests')} /> : null
        break
      }
      case 'raid':
        body = model.kind === 'lesson' ? <Raid key={screen.n} setId={model.id} onClose={close} onMarket={() => open('market')} /> : <AtHome what="The raid" />
        break
    }
  }

  return (
    <>
      <SvgDefs />
      <div ref={host} className="isle-host" />
      <div ref={labels} id="labels" />
      <Hud model={model} timber={timber} quests={quests} open={open} />
      <aside id="panel" className={`parchment ${screen ? 'on' : ''}`} aria-live="polite">
        <button className="close" aria-label="Close" onClick={close}>
          ×
        </button>
        <div id="panelBody">{body}</div>
      </aside>
      {toast && <div className="isle-toast parchment smooth">{toast}</div>}
      {voyage && <Voyage from={voyage.from} to={voyage.to} />}
      {error && <div className="isle-error">The island couldn't be drawn: {error}</div>}
    </>
  )
}

function Hud({ model, timber, quests, open }: { model: IslandModel; timber: number; quests: QuestStatus[]; open: (name: ScreenName, arg?: string) => void }) {
  const sync = useSyncStatus()
  const dirty = useStore((s) => s.dirty)
  const syncLabel = sync.state === 'syncing' ? 'Syncing…' : sync.state === 'error' ? 'Sync error' : dirty ? 'Changes pending' : 'Synced'
  const waterDue = model.trees.reduce((n, t) => n + t.due, 0)
  return (
    <header id="hud">
      <div className="hud-left">
        <div className="wood parchment smooth" title="Timber">
          <svg className="plank">
            <use href="#plank" />
          </svg>
          <div>
            <b>{timber}</b>
            <small>timber</small>
          </div>
        </div>
        <div className="isle-title parchment smooth">
          <div className="kicker">{model.kind === 'home' ? 'Home port' : 'Island'}</div>
          <div className="sc">{model.title}</div>
          <small className="muted">
            {model.known} known words · {syncLabel}
          </small>
        </div>
        {model.kind === 'lesson' && (
          <div className="hud-due">
            <button className="chip" disabled={!model.raidDue} onClick={() => open('raid')} title="Raid: words due to recognise">
              ⚔ {model.raidDue}
            </button>
            <button className="chip" disabled={!waterDue} onClick={() => open('water')} title="Water: sentences due">
              💧 {waterDue}
            </button>
            <button className="chip" onClick={() => open('market', model.unsorted ? 'sort' : undefined)} title="Market: words to sort and to say">
              ⚖ {model.unsorted + model.marketDue}
            </button>
            {model.hasBook && (
              <button className="chip" onClick={() => open('book')} title="The lesson book">
                📖
              </button>
            )}
            <button className="chip" onClick={() => open('quests')} title="The quest board">
              📜 {quests.filter((q) => q.done).length}/{quests.length}
            </button>
          </div>
        )}
      </div>
      <div className="hud-right">
        <div className="hud-btns">
          <button className="btn sm sea" onClick={() => open('dock')}>
            ⛵ Sail
          </button>
          <a className="btn sm" href={href('quick')}>
            Quick review
          </a>
          <a className="btn sm" href={href('ledger')}>
            Ledger
          </a>
        </div>
      </div>
    </header>
  )
}

function Dock({ model, quests, timber, onSail, go }: { model: IslandModel; quests: QuestStatus[]; timber: number; onSail: (id: string) => void; go: (name: string, arg?: string) => void }) {
  const islands = listIslands()
  const open = model.kind === 'home' || onwardOpen(quests)
  const lighthouse = () =>
    updateSave((s) => {
      const [next, ok] = spend(s, 'lighthouse', 'timber', LIGHTHOUSE_COST)
      return ok ? setFlag(next, 'built:lighthouse') : s
    })
  return (
    <>
      <Head title="Set sail" sub="the harbour" />
      <ul className="isle-list">
        {islands.map((i) => (
          <li key={i.id}>
            <button className="btn block" disabled={i.id === model.id} onClick={() => onSail(i.id)}>
              {i.title}
              {i.due ? <span className="chip due">{i.due} due</span> : null}
              {i.id === model.id ? <span className="muted"> · you are here</span> : null}
            </button>
          </li>
        ))}
      </ul>
      <h3 className="title">Onward</h3>
      {open ? (
        <p className="need">
          Uncharted water. The next island rises when your next lesson is added to the app.
        </p>
      ) : (
        <p className="need">
          The route onward opens when every quest on this island is done ({quests.filter((q) => q.done).length} of {quests.length}).{' '}
          <button className="btn sm" onClick={() => go('quests')}>
            The quest board
          </button>
        </p>
      )}
      {model.kind === 'home' && !model.builds.lighthouse && (
        <>
          <h3 className="title">The lighthouse</h3>
          <p className="need">A lighthouse for the home port, so your ships find their way back.</p>
          <button className="btn sea" disabled={timber < LIGHTHOUSE_COST} onClick={lighthouse}>
            Build it ({LIGHTHOUSE_COST} timber)
          </button>
        </>
      )}
    </>
  )
}

function Totem({ model }: { model: IslandModel }) {
  const next = TOTEM_TIERS.find((t) => t > model.known)
  return (
    <>
      <Head title="The totem" sub="home port" />
      <p>
        <b className="big-num">{model.known}</b> known words · tier {model.tier} of {TOTEM_TIERS.length}
      </p>
      {next && <p className="need">Next tier at {next} known words.</p>}
    </>
  )
}

function AtHome({ what }: { what: string }) {
  return (
    <>
      <Head title={what} sub="home port" />
      <p>Sail to a lesson island: each one has its own market and shore.</p>
    </>
  )
}

function Voyage({ from, to }: { from: string; to: string }) {
  return (
    <div className="voyage" role="status">
      <div className="voyage-chart parchment">
        <div className="kicker">Under sail</div>
        <div className="voyage-route">
          <span className="sc">{from}</span>
          <span className="voyage-sea">
            <span className="voyage-ship">⛵</span>
          </span>
          <span className="sc">{to}</span>
        </div>
      </div>
    </div>
  )
}
