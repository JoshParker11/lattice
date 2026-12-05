// The market: where new words arrive and are sorted (Known / Learn), where words are produced
// (English or picture → Telugu, on the SRS), and where any words can be drilled freely.

import { useMemo, useState } from 'react'
import { say } from '../../game/audio'
import { villagersOf, type Villager } from '../../game/ranks'
import { getState, introduce, markKnown, useStore } from '../../lib/store'
import type { Item } from '../../lib/types'
import { AudioButton, Corners, DeckTop, Head, Interlude, Seal, Telugu } from '../kit'
import { dueCards, ReviewCard, useSession } from '../review'

export const inSet = (item: Item, setId: string) => item.sets.split(';').some((x) => x.trim() === setId)

type View = { name: 'home' } | { name: 'sort' } | { name: 'produce' } | { name: 'drill'; scope: DrillScope } | { name: 'words' }
export type DrillScope = 'learning' | 'known' | 'all' | `tree:${string}`

export function Market({ setId, initial }: { setId: string; initial?: View['name'] }) {
  const [view, setView] = useState<View>(initial === 'sort' ? { name: 'sort' } : initial === 'produce' ? { name: 'produce' } : { name: 'home' })
  const home = () => setView({ name: 'home' })
  if (view.name === 'sort') return <Sort setId={setId} onDone={home} />
  if (view.name === 'produce') return <Produce setId={setId} onDone={home} />
  if (view.name === 'drill') return <Drill setId={setId} scope={view.scope} onDone={home} />
  if (view.name === 'words') return <Words setId={setId} onBack={home} />
  return <MarketHome setId={setId} go={setView} />
}

function useVillagers(setId: string) {
  const items = useStore((s) => s.items)
  const cards = useStore((s) => s.cards)
  return useMemo(() => villagersOf(setId), [setId, items, cards]) // eslint-disable-line react-hooks/exhaustive-deps
}

function MarketHome({ setId, go }: { setId: string; go: (v: View) => void }) {
  const villagers = useVillagers(setId)
  const unsorted = villagers.filter((v) => v.rank === 'Unmet').length
  const produceDue = useMemo(() => dueCards((c, i) => c.direction === 'produce' && i.kind === 'word' && inSet(i, setId)).length, [setId, villagers])
  const learning = villagers.filter((v) => v.rank !== 'Unmet' && v.rank !== 'Known').length
  const known = villagers.filter((v) => v.rank === 'Known').length
  return (
    <div>
      <Head title="The market" sub="where new words arrive" />
      <div className="rowx">
        <span>
          <b className="big-num" style={{ fontSize: 26 }}>
            {unsorted}
          </b>{' '}
          <span className="muted">new words to sort</span>
        </span>
        {unsorted ? <Seal glyph="⚖" label="Sort" cls="sea" onClick={() => go({ name: 'sort' })} /> : <button className="btn" disabled>Sorted</button>}
      </div>
      <p className="need">
        <b>I know it</b> makes the word Known now; it comes back for a check in about a month. <b>Learn it</b> starts it today: it
        washes up in the raid, and you say it here.
      </p>
      <h3 className="title">Say it in Telugu</h3>
      <div className="rowx">
        <span className="muted">{produceDue} words due to say from English{produceDue ? '' : ' · all done'}</span>
        <button className={produceDue ? 'btn sea' : 'btn'} disabled={!produceDue} onClick={() => go({ name: 'produce' })}>
          ✎ Say them
        </button>
      </div>
      <h3 className="title">Drill</h3>
      <p className="need">Practise any words, any time. Drills are logged but never change when a word is due.</p>
      <div className="chips">
        <button className="chip" disabled={!learning} onClick={() => go({ name: 'drill', scope: 'learning' })}>
          Learning ({learning})
        </button>
        <button className="chip" disabled={!known} onClick={() => go({ name: 'drill', scope: 'known' })}>
          Known ({known})
        </button>
        <button className="chip" disabled={!learning && !known} onClick={() => go({ name: 'drill', scope: 'all' })}>
          Every word ({learning + known})
        </button>
      </div>
      <h3 className="title">The villagers</h3>
      <div className="actions">
        <button className="btn" onClick={() => go({ name: 'words' })}>
          See every word ({villagers.length})
        </button>
      </div>
    </div>
  )
}

function Sort({ setId, onDone }: { setId: string; onDone: () => void }) {
  const [ids] = useState(() => villagersOf(setId).filter((v) => v.rank === 'Unmet').map((v) => v.item.id))
  const [i, setI] = useState(0)
  const [known, setKnown] = useState(0)
  const [shown, setShown] = useState(false)
  const autoplay = useStore((s) => s.settings.autoplay)
  const item = useStore((s) => s.items[ids[i]])
  if (i >= ids.length || !item)
    return (
      <Interlude title="All sorted" sub="the market is tidy" seal={<><span className="glyph">⚖</span>Sorted</>} sealClass="gold">
        <p>
          <b>{known}</b> words moved in as Known villagers. {ids.length - known} start learning today: in the raid and here.
        </p>
        <div className="actions">
          <button className="btn sea" onClick={onDone}>
            Back to the market
          </button>
        </div>
      </Interlude>
    )
  const sort = (asKnown: boolean) => {
    if (asKnown) {
      markKnown([item.id])
      setKnown((k) => k + 1)
    } else introduce([item.id], 'sorted: learn')
    setShown(false)
    setI(i + 1)
    const next = getState().items[ids[i + 1]]
    if (next && autoplay) void say(next.target || next.rom)
  }
  return (
    <div>
      <DeckTop kicker="Sorting new words" sub={`${i + 1} of ${ids.length}`} progress={i / ids.length} />
      <article className="parchment frame echo-card" key={item.id}>
        <Corners />
        <div className="prompt-kind">
          <span className="chip new-word">✦ New word</span>
          {item.pos && <span className="chip">{item.pos}</span>}
        </div>
        <div className="prompt word-head">
          {item.pic && <div className="pic">{item.pic}</div>}
          <Telugu item={item} size="big" />
          <AudioButton text={item.target || item.rom} />
          <div className="reveal" style={{ cursor: 'pointer' }} onClick={() => setShown(true)}>
            {shown ? (
              <>
                <div style={{ font: '400 24px var(--f-title)' }}>{item.en}</div>
                {item.hint && <div className="need">[{item.hint}]</div>}
                {item.notes && <div className="need">{item.notes}</div>}
              </>
            ) : (
              <span className="say">tap to see the meaning</span>
            )}
          </div>
        </div>
        <div className="grades" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <button className="stamp" onClick={() => sort(false)}>
            Learn it<small>start today</small>
          </button>
          <button className="stamp got" onClick={() => sort(true)}>
            I know it<small>Known now, checked in a month</small>
          </button>
        </div>
        <div className="actions" style={{ marginTop: 8 }}>
          <button className="btn sm ghost" onClick={onDone}>
            Stop here
          </button>
        </div>
      </article>
    </div>
  )
}

function Produce({ setId, onDone }: { setId: string; onDone: () => void }) {
  const s = useSession(() => dueCards((c, i) => c.direction === 'produce' && i.kind === 'word' && inSet(i, setId)), 'srs')
  if (!s.card || !s.item)
    return (
      <Interlude title={s.done ? 'Every word said' : 'Nothing to say yet'} sub="the market" seal={<><span className="glyph">✎</span>{s.done || '—'}</>}>
        <p>{s.done ? `${s.done} answers, ${s.again} to see again soon.` : 'No words are due to say from English right now.'}</p>
        <div className="actions">
          <button className="btn sea" onClick={onDone}>
            Back to the market
          </button>
        </div>
      </Interlude>
    )
  return (
    <div>
      <DeckTop kicker="Say it in Telugu" sub={`${s.left} left`} progress={s.done / Math.max(1, s.total)} />
      <ReviewCard key={s.turn} card={s.card} item={s.item} mode="srs" chip={<span className="chip sea">✎ Say it</span>} onGrade={s.grade} />
    </div>
  )
}

function drillIds(setId: string, scope: DrillScope): string[] {
  const s = getState()
  let items: Item[]
  if (scope.startsWith('tree:')) {
    const key = scope.slice(5)
    items = Object.values(s.items).filter((i) => i.kind === 'sentence' && `${i.firstSet}::${i.group}` === key)
  } else {
    const vs: Villager[] = villagersOf(setId, s).filter((v) => v.rank !== 'Unmet')
    items = vs.filter((v) => scope === 'all' || (scope === 'known' ? v.rank === 'Known' : v.rank !== 'Known')).map((v) => v.item)
  }
  const ids = items.flatMap((i) => [`${i.id}:recognize`, `${i.id}:produce`])
  for (let k = ids.length - 1; k > 0; k--) {
    const j = Math.floor(Math.random() * (k + 1))
    ;[ids[k], ids[j]] = [ids[j], ids[k]]
  }
  return ids.slice(0, 40)
}

export function Drill({ setId, scope, onDone }: { setId: string; scope: DrillScope; onDone: () => void }) {
  const s = useSession(() => drillIds(setId, scope), 'drill')
  const name = scope.startsWith('tree:') ? 'One tree' : { learning: 'Words still learning', known: 'Known words', all: 'Every word' }[scope as 'all']
  if (!s.card || !s.item)
    return (
      <Interlude title={s.done ? 'Drill finished' : 'Nothing to drill'} sub={name}>
        <p>{s.done ? `${s.done} answers, ${s.again} to look at again. Nothing was rescheduled.` : 'No words in that group yet.'}</p>
        <div className="actions">
          <button className="btn" onClick={onDone}>
            Back
          </button>
        </div>
      </Interlude>
    )
  return (
    <div>
      <DeckTop kicker={`Drill · ${name}`} sub={`${s.left} left`} progress={s.done / Math.max(1, s.total)} />
      <ReviewCard key={s.turn} card={s.card} item={s.item} mode="drill" chip={<span className="chip">Drill</span>} note="free practice · no schedule changes" onGrade={s.grade} />
    </div>
  )
}

function Words({ setId, onBack }: { setId: string; onBack: () => void }) {
  const villagers = useVillagers(setId)
  const [q, setQ] = useState('')
  const needle = q.trim().toLowerCase()
  const list = villagers.filter((v) => !needle || `${v.item.rom} ${v.item.target} ${v.item.en}`.toLowerCase().includes(needle))
  return (
    <div>
      <Head title="The villagers" sub="every word on this island" />
      <div className="rowx">
        <input className="pick" style={{ flex: 1 }} placeholder="Search…" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn sm" onClick={onBack}>
          Back
        </button>
      </div>
      <ul className="list">
        {list.map((v) => (
          <li key={v.item.id} className="rowx">
            <span>
              <span className="ro" style={{ fontSize: 18 }}>
                {v.item.rom}
              </span>{' '}
              <span className="muted">{v.item.en}</span>
              <br />
              <span className="villager-rank">
                {v.rank.toUpperCase()}
                {v.napping ? ' · NAPPING' : ''}
              </span>
            </span>
            {v.rank !== 'Known' && (
              <button className="btn sm" onClick={() => markKnown([v.item.id])}>
                Mark known
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
