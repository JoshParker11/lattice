// Sentence trees: the tree card, watering (the sentences' SRS reviews, both directions) and
// shadowing at the lumber camp (hear it, say it along, chop: timber, capped per sentence per day).

import { useMemo, useState } from 'react'
import type { IslandModel } from '../../game/islands'
import { addShadowRep, SHADOW_PAID_REPS, updateSave, useSave } from '../../game/save'
import { plantTree, recordPeaks, STAGES, treeKey, treesPlantedToday } from '../../game/trees'
import { isDue } from '../../lib/srs'
import { getState, useStore } from '../../lib/store'
import type { Item } from '../../lib/types'
import { AudioButton, Corners, DeckTop, Head, Interlude, Seal, Telugu } from '../kit'
import { dueCards, FORM_LABEL, ReviewCard, useSession } from '../review'

const FORM_ORDER = ['statement', 'negative', 'question', 'open-question']
const byForm = (a: Item, b: Item) => FORM_ORDER.indexOf(a.form) - FORM_ORDER.indexOf(b.form)

function useTreeItems(key: string) {
  const items = useStore((s) => s.items)
  return useMemo(() => Object.values(items).filter((i) => i.kind === 'sentence' && !i.suspended && treeKey(i.firstSet, i.group) === key).sort(byForm), [items, key])
}

export function TreeCard({ model, treeKey: key, go }: { model: IslandModel; treeKey: string; go: (screen: string, arg?: string) => void }) {
  const tree = model.trees.find((t) => t.key === key)
  const items = useTreeItems(key)
  const cards = useStore((s) => s.cards)
  const perDay = useStore((s) => s.settings.treesPerDay)
  const [note, setNote] = useState('')
  if (!tree) return <p>That tree is gone.</p>
  const plant = () => {
    const r = plantTree(key)
    if (r.ok) setNote('Planted: its sentences are ready to water.')
    else if (r.reason === 'daily-limit') setNote(`You've planted ${treesPlantedToday(getState())} trees today, the limit is ${perDay} (change it in the Ledger).`)
  }
  const now = Date.now()
  return (
    <div>
      <Head title={tree.group || 'Loose sentences'} sub={`${tree.species} tree · ${model.title}`} />
      <div className="rowx">
        <span className="sn" style={{ font: '400 15px var(--f-display)', color: 'var(--leaf)' }}>
          {tree.stageName.toUpperCase()}
          {tree.wilting ? ' · WILTING' : ''}
        </span>
        {tree.due > 0 ? <span className="chip due">💧 {tree.due} due</span> : tree.planted ? <span className="muted">watered</span> : null}
      </div>
      <div className="mini-stages">
        {STAGES.map((_, i) => (
          <i key={i} className={i < tree.stage ? 'done' : i === tree.stage ? 'now' : ''} />
        ))}
      </div>
      <p className="need">Trees grow as you remember every sentence for longer, in both directions. A tree never shrinks; neglect only makes it wilt.</p>
      <ul className="list">
        {items.map((i) => {
          const due = ['recognize', 'produce'].filter((d) => {
            const c = cards[`${i.id}:${d}`]
            return c && isDue(c, now)
          }).length
          return (
            <li key={i.id}>
              <div className="rowx">
                <Telugu item={i} size="small" />
                <span>
                  {due > 0 && <span className="chip due">{due}</span>} <AudioButton text={i.target || i.rom} small />
                </span>
              </div>
              <div className="need">
                <span className="chip rubric" style={{ fontSize: 11 }}>
                  {FORM_LABEL[i.form] ?? i.form}
                </span>{' '}
                {i.en}
              </div>
            </li>
          )
        })}
      </ul>
      <div className="actions">
        {!tree.planted ? (
          <Seal glyph="🌱" label="Plant" cls="sea" onClick={plant} />
        ) : (
          <button className={tree.due ? 'seal sea' : 'btn'} onClick={() => go('water', key)}>
            {tree.due ? (
              <span>
                <span className="glyph">💧</span>Water
              </span>
            ) : (
              'Nothing due'
            )}
          </button>
        )}
        <button className="btn" disabled={!tree.planted} onClick={() => go('shadow', key)}>
          🪓 Shadow
        </button>
        <button className="btn" disabled={!tree.planted} onClick={() => go('drill', `tree:${key}`)}>
          Drill
        </button>
      </div>
      {note && <p className="hand">{note}</p>}
    </div>
  )
}

/** Water one tree, or (no key) every due tree on the island in turn. */
export function Water({ model, treeKey: key, go }: { model: IslandModel; treeKey?: string; go: (screen: string, arg?: string) => void }) {
  const order = useMemo(() => new Map(model.trees.map((t, i) => [t.key, i])), [model.id]) // eslint-disable-line react-hooks/exhaustive-deps
  const s = useSession(() => {
    const ids = dueCards((_, i) => i.kind === 'sentence' && (key ? treeKey(i.firstSet, i.group) === key : order.has(treeKey(i.firstSet, i.group))))
    const st = getState()
    const tk = (id: string) => {
      const it = st.items[st.cards[id].itemId]
      return order.get(treeKey(it.firstSet, it.group)) ?? 0
    }
    // Tree by tree, so a watering round finishes one tree before the next.
    return key ? ids : ids.sort((a, b) => tk(a) - tk(b))
  }, 'srs', () => recordPeaks())
  const tree = key ? model.trees.find((t) => t.key === key) : s.item && model.trees.find((t) => t.key === treeKey(s.item!.firstSet, s.item!.group))
  if (!s.card || !s.item) {
    const next = model.trees.find((t) => t.due > 0 && t.key !== key)
    return (
      <Interlude title={s.done ? (key && tree ? `${tree.group} is watered` : 'The orchards are watered') : 'Nothing thirsty'} sub={tree ? tree.stageName : model.title} seal={<><span className="glyph">💧</span>{s.done || '—'}</>}>
        <p>{s.done ? `${s.done} answers, ${s.again} to see again soon.` : 'No sentences are due here right now.'}</p>
        <div className="actions">
          {next && <Seal glyph="💧" label="Next tree" cls="sea" onClick={() => go('water', next.key)} />}
          {key && (
            <button className="btn" onClick={() => go('tree', key)}>
              The tree
            </button>
          )}
          <button className="btn" onClick={() => go('shadow', key)}>
            🪓 Shadow
          </button>
        </div>
      </Interlude>
    )
  }
  return (
    <div>
      <DeckTop kicker={`Watering · ${tree?.group ?? ''}`} sub={`${s.left} left`} progress={s.done / Math.max(1, s.total)} />
      <ReviewCard key={s.turn} card={s.card} item={s.item} mode="srs" chip={<span className="chip">{tree?.species ?? 'Sentence'}</span>} onGrade={s.grade} />
    </div>
  )
}

/** Shadowing: hear the sentence, say it along, chop. Timber up to SHADOW_PAID_REPS per sentence per day. */
export function Shadow({ model, treeKey: key, onChop }: { model: IslandModel; treeKey?: string; onChop: () => void }) {
  const items = useStore((s) => s.items)
  const cards = useStore((s) => s.cards)
  const pool = useMemo(() => {
    const planted = new Set(model.trees.filter((t) => t.planted && (!key || t.key === key)).map((t) => t.key))
    return Object.values(items).filter((i) => i.kind === 'sentence' && !i.suspended && planted.has(treeKey(i.firstSet, i.group))).sort(byForm)
  }, [items, cards, model.trees, key]) // eslint-disable-line react-hooks/exhaustive-deps
  const [idx, setIdx] = useState(0)
  const [pop, setPop] = useState<{ n: number; text: string } | null>(null)
  const item = pool[idx % Math.max(1, pool.length)]
  const day = new Date()
  const ledgerId = item ? `shadow:${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}:${item.id}` : ''
  const reps = useSave((s) => s.ledger[ledgerId]?.reps ?? 0)
  if (!item)
    return (
      <Interlude title="The lumber camp" sub="shadowing">
        <p>Plant a tree first: shadowing works on the sentences of planted trees.</p>
      </Interlude>
    )
  const chop = () => {
    let got = 0
    updateSave((s) => {
      const [next, earned] = addShadowRep(s, item.id)
      got = earned
      return next
    })
    onChop()
    setPop((p) => ({ n: (p?.n ?? 0) + 1, text: got ? `+${got} timber` : 'practice' }))
  }
  const tree = model.trees.find((t) => t.key === treeKey(item.firstSet, item.group))
  return (
    <div>
      <DeckTop kicker="The lumber camp" sub="shadow: hear it, say it along, chop" />
      <article className="parchment frame echo-card">
        <Corners />
        <div className="prompt-kind">
          <span className="chip rubric">{FORM_LABEL[item.form] ?? item.form}</span>
          <span className="chip">{tree?.group}</span>
        </div>
        <div className="prompt answer">
          <Telugu item={item} size="mid" />
          <AudioButton text={item.target || item.rom} />
          <div className="en-line">{item.en}</div>
          {item.gloss && <div className="need">{item.gloss}</div>}
        </div>
        <div className="rowx">
          <span className="echo-count">{reps} reps today</span>
          <span className="need">{reps < SHADOW_PAID_REPS ? `${SHADOW_PAID_REPS - reps} more pay timber today` : 'timber paid for today · practice on'}</span>
        </div>
        <div className="ink-bar" style={{ margin: '4px 0 10px' }}>
          <i style={{ width: `${Math.min(100, (reps / SHADOW_PAID_REPS) * 100)}%` }} />
        </div>
        <div className="actions" style={{ position: 'relative' }}>
          <button className="btn" onClick={() => setIdx(idx + 1)}>
            Next sentence
          </button>
          <Seal glyph="🪓" label="Chop" onClick={chop} />
          {pop && (
            <span key={pop.n} className="pop-float">
              {pop.text}
            </span>
          )}
        </div>
        <div className="pay-note">1 timber per rep, {SHADOW_PAID_REPS} per sentence per day</div>
      </article>
    </div>
  )
}
