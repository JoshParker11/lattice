import { useMemo, useState } from 'react'
import { formatInterval } from '../lib/srs'
import { cardsFor, markKnown, setSuspended, useStore } from '../lib/store'
import type { Item, ItemStatus } from '../lib/types'

const STATUSES: ('all' | ItemStatus)[] = ['all', 'new', 'learning', 'review', 'mature', 'suspended']
const PAGE = 100

function Detail({ item }: { item: Item }) {
  const state = useStore((s) => s)
  const cards = cardsFor(item.id, state)
  const setTitle = (id: string) => state.sets[id]?.title ?? id
  const sets = item.sets.split(';').map((x) => x.trim()).filter(Boolean)
  const path = state.history
    .filter((h) => h.itemId === item.id)
    .map((h) => `${h.ts.slice(0, 10)}  ${h.event === 'status' ? h.detail : `${h.event} · ${setTitle(h.setId)}`}`)
  const rows: [string, string][] = [
    ['Hint', item.hint],
    ['Part of speech', item.pos],
    ['Group', [item.group, item.form].filter(Boolean).join(' · ')],
    ['Gloss', item.gloss],
    [item.kind === 'word' ? 'Definition' : 'Grammar', item.notes],
    [item.kind === 'word' ? 'Forms' : 'Words', item.forms],
    ['Examples', item.examples.split(' | ').join('\n')],
    ['First met', [item.added, item.firstSet && setTitle(item.firstSet)].filter(Boolean).join(' · ')],
    ['Also in', sets.filter((s) => s !== item.firstSet).map(setTitle).join('\n')],
    ['History', path.join('\n')],
  ]
  return (
    <div className="lib-detail">
      <dl className="kv">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <Fragment2 key={k} k={k} v={v} />
          ))}
        {cards.map((c) => (
          <Fragment2
            key={c.id}
            k={c.direction === 'recognize' ? 'తె → EN' : 'EN → తె'}
            v={
              c.state === 'new'
                ? 'not started'
                : `${c.state} · ${c.reps} reviews · ${c.lapses} lapses · next in ${formatInterval(c)}`
            }
          />
        ))}
      </dl>
      <div className="row">
        {item.status !== 'mature' && !item.suspended && (
          <button className="btn small" onClick={() => markKnown([item.id])} title="Both directions jump to about a month out; it comes back for a normal review then">
            Mark known
          </button>
        )}
        <button className="btn ghost small" onClick={() => setSuspended(item.id, !item.suspended)}>
          {item.suspended ? 'Unsuspend' : 'Suspend from reviews'}
        </button>
      </div>
    </div>
  )
}

function Fragment2({ k, v }: { k: string; v: string }) {
  return (
    <>
      <dt>{k}</dt>
      <dd style={{ whiteSpace: 'pre-line' }}>{v}</dd>
    </>
  )
}

export default function Library() {
  const items = useStore((s) => s.items)
  const sets = useStore((s) => s.sets)
  const [setId, setSetId] = useState('')
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<'all' | 'word' | 'sentence'>('all')
  const [status, setStatus] = useState<'all' | ItemStatus>('all')
  const [open, setOpen] = useState<string | null>(null)
  const [limit, setLimit] = useState(PAGE)

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return Object.values(items)
      .filter((i) => kind === 'all' || i.kind === kind)
      .filter((i) => status === 'all' || i.status === status)
      .filter((i) => !setId || i.sets.split(';').some((x) => x.trim() === setId))
      .filter((i) => !needle || `${i.target} ${i.rom} ${i.en}`.toLowerCase().includes(needle))
      .sort((a, b) => a.rom.localeCompare(b.rom))
  }, [items, q, kind, status, setId])
  const setList = Object.values(sets).sort((a, b) => a.imported.localeCompare(b.imported))

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="spread">
        <h1>Library</h1>
        <span className="muted small">{list.length} shown</span>
      </div>
      <div className="row">
        <input className="input" style={{ flex: '1 1 14rem' }} placeholder="Search Telugu, romanization or English…" value={q} onChange={(e) => setQ(e.target.value)} />
        {setList.length > 0 && (
          <select className="input" style={{ flex: '0 1 16rem' }} value={setId} onChange={(e) => setSetId(e.target.value)}>
            <option value="">All sets</option>
            {setList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.imported.slice(0, 10)} · {s.title}
              </option>
            ))}
          </select>
        )}
      </div>
      <div className="spread">
        <div className="seg">
          {(['all', 'word', 'sentence'] as const).map((k) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'all' ? 'All' : k === 'word' ? 'Words' : 'Sentences'}
            </button>
          ))}
        </div>
        <div className="seg">
          {STATUSES.map((s) => (
            <button key={s} className={status === s ? 'on' : ''} onClick={() => setStatus(s)}>
              {s === 'all' ? 'Any status' : s}
            </button>
          ))}
        </div>
      </div>
      <div className="card flat" style={{ padding: '0.25rem 0.75rem' }}>
        {list.slice(0, limit).map((i) => (
          <div key={i.id}>
            <div className="lib-row" onClick={() => setOpen(open === i.id ? null : i.id)} style={{ borderTop: 0 }}>
              <div style={{ minWidth: 0 }}>
                <div className="t">{i.target}</div>
                <div className="muted small">{i.rom}</div>
              </div>
              <div className="en small">{i.en}</div>
              <span className={`pill ${i.status}`}>{i.status === 'mature' ? 'known' : i.status}</span>
            </div>
            {open === i.id && <Detail item={i} />}
          </div>
        ))}
        {!list.length && <p className="muted" style={{ padding: '1.5rem', textAlign: 'center' }}>Nothing matches.</p>}
      </div>
      {list.length > limit && (
        <button className="btn" onClick={() => setLimit((l) => l + PAGE)}>
          Show more
        </button>
      )}
    </div>
  )
}
