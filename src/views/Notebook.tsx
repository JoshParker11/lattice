import { Fragment, useMemo, useState } from 'react'
import { href } from '../lib/router'
import { useStore } from '../lib/store'
import type { Grid, LineSet, NotebookPage, Phrase, SeedTree, TaggedLine } from '../lib/types'

const TAG_HELP: Record<string, string> = {
  '1': 'Statement',
  '1N': 'Negative',
  '2': 'Yes/no question',
  '2N': 'Negative question',
  '3': 'Open question',
  UE: 'Useful expression',
}

function Tag({ tag }: { tag: string }) {
  return (
    <span className={`tag t${tag}`} title={TAG_HELP[tag] ?? tag}>
      {tag}
    </span>
  )
}

function Line({ line, hit }: { line: TaggedLine; hit?: boolean }) {
  return (
    <div className={`line ${hit ? 'hit' : ''}`}>
      <Tag tag={line.tag} />
      <span className="r">{line.rom}</span>
      {line.te && <span className="t">{line.te}</span>}
      {line.en && <span className="e">{line.en}</span>}
    </div>
  )
}

const norm = (s: string) => s.toLowerCase().replace(/[.,!?]/g, '').trim()
const stripPunct = (s: string) => s.replace(/[.?!]+$/, '')

// ── Seed tree: pick one branch from each bracket, then a seed ending ─────────

function Tree({ tree }: { tree: SeedTree }) {
  const seeds: TaggedLine[] = [...tree.lines, ...(tree.open ? [tree.open.line] : [])]
  const [picks, setPicks] = useState<number[]>(() => tree.columns.map(() => 0))
  const [seedIdx, setSeedIdx] = useState(0)

  const chosen = tree.columns.map((c, i) => c.options[picks[i]]).filter(Boolean) as Phrase[]
  const seed = seeds[seedIdx]
  const isOpen = tree.open && seed === tree.open.line
  const built = isOpen
    ? `${tree.open!.who} ${tree.open!.question.split(/[ ?]/)[0]} ${stripPunct(seed.seed ?? '')}?`
    : `${chosen.map((p) => p.rom).join(' ')} ${seed?.seed ?? ''}`
  const builtSentence = built.charAt(0).toUpperCase() + built.slice(1)

  // Examples that use the picked branches light up.
  const hits = (line: TaggedLine) => {
    const r = norm(line.rom)
    return chosen.slice(1).some((p) => p.rom && r.includes(norm(p.rom)))
  }

  return (
    <div className="card stack">
      <div className="spread">
        <h3>
          <span className="faint">Verb seed ·</span> {tree.verbSeed}
        </h3>
      </div>

      <div className="tree">
        {tree.columns.map((col, ci) => (
          <Fragment key={ci}>
            <div className="tree-col">
              <span className="section-title">{col.heading}</span>
              <div className="bracket">
                {col.options.map((o, oi) => (
                  <button
                    key={oi}
                    className={`chip ${picks[ci] === oi ? 'on' : ''}`}
                    onClick={() => setPicks((p) => p.map((v, i) => (i === ci ? oi : v)))}
                  >
                    <span className="r">{o.rom}</span>
                    {o.te && <span className="t">{o.te}</span>}
                    {(o.en || o.note) && <span className="e">{o.en || o.note}</span>}
                  </button>
                ))}
              </div>
            </div>
            <span className="arrow">→</span>
          </Fragment>
        ))}
        <div className="tree-col">
          <span className="section-title">Seed</span>
          <div className="bracket">
            {seeds.map((l, i) => (
              <button key={i} className={`chip seed ${seedIdx === i ? 'on' : ''}`} onClick={() => setSeedIdx(i)}>
                <Tag tag={l.tag} />
                <span className="r">{l.seed}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="built">
        <Tag tag={seed?.tag ?? '1'} />
        <span>{builtSentence}</span>
        <span className="muted">{TAG_HELP[seed?.tag ?? ''] ?? ''} · built from the parts above</span>
      </div>

      <div>
        <span className="section-title">Examples</span>
        <div className="lines">
          {seeds.map((l, i) => (
            <Line key={i} line={l} hit={hits(l)} />
          ))}
        </div>
      </div>
    </div>
  )
}

function GridView({ grid }: { grid: Grid }) {
  return (
    <div className="card stack">
      <h3>{grid.heading}</h3>
      <div style={{ overflowX: 'auto' }}>
        <table className="grid">
          <thead>
            <tr>
              <th>Who</th>
              {grid.columns.map((c) => (
                <th key={c}>{c}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.rows.map((row, i) => (
              <tr key={i}>
                <td>
                  <b>{row.who.rom}</b>
                  <div className="t">{row.who.te}</div>
                  <div className="e">{row.who.note}</div>
                </td>
                {row.cells.map((c, j) => (
                  <td key={j}>
                    <div>{c.rom}</div>
                    <div className="t">{c.te}</div>
                    <div className="e">{c.en}</div>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function SetView({ set }: { set: LineSet }) {
  return (
    <div className="card stack">
      {set.heading && <h3>{set.heading}</h3>}
      <div className="lines">
        {set.rows.map((l, i) => (
          <Line key={i} line={l} />
        ))}
      </div>
    </div>
  )
}

// ── Conversation: read it, or practice one side ─────────────────────────────

function Conversation({ convo }: { convo: LineSet }) {
  const [role, setRole] = useState<'' | 'A' | 'B'>('')
  const [step, setStep] = useState(0)
  const [shown, setShown] = useState<Set<number>>(new Set())
  const practicing = role !== ''
  const visible = practicing ? convo.rows.slice(0, step + 1) : convo.rows

  const begin = (r: 'A' | 'B') => {
    setRole(r)
    setStep(0)
    setShown(new Set())
  }

  return (
    <div className="card stack">
      <div className="spread">
        <h3>{convo.heading || 'Conversation'}</h3>
        <div className="seg">
          <button className={!practicing ? 'on' : ''} onClick={() => setRole('')}>
            Read
          </button>
          <button className={role === 'A' ? 'on' : ''} onClick={() => begin('A')}>
            Practice as A
          </button>
          <button className={role === 'B' ? 'on' : ''} onClick={() => begin('B')}>
            Practice as B
          </button>
        </div>
      </div>
      <div className="convo">
        {visible.map((l, i) => {
          const mine = practicing && l.tag === role
          const hidden = mine && !shown.has(i)
          return hidden ? (
            <div key={i} className={`bubble ${l.tag} hidden`} onClick={() => setShown((s) => new Set(s).add(i))}>
              <span className="who">You ({l.tag}) · say it, then tap to check</span>
              <span className="e">{l.en}</span>
            </div>
          ) : (
            <div key={i} className={`bubble ${l.tag === 'B' ? 'B' : 'A'}`}>
              <span className="who">{mine ? `You (${l.tag})` : l.tag}</span>
              <span className="r">{l.rom}</span>
              {l.te && <span className="t">{l.te}</span>}
              {l.en && <span className="e">{l.en}</span>}
            </div>
          )
        })}
      </div>
      {practicing && (
        <div className="row">
          {step < convo.rows.length - 1 ? (
            <button className="btn primary" onClick={() => setStep((s) => s + 1)}>
              Next line
            </button>
          ) : (
            <button className="btn" onClick={() => begin(role as 'A' | 'B')}>
              Start over
            </button>
          )}
          <span className="muted small">
            Line {step + 1} of {convo.rows.length}
          </span>
        </div>
      )}
    </div>
  )
}

function PageView({ page }: { page: NotebookPage }) {
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="stack" style={{ gap: '0.35rem' }}>
        <span className="section-title">{page.notebook}</span>
        <h1>{page.title}</h1>
        {page.seed && <p className="muted">{page.seed.replace(/^Seed:\s*/, '')}</p>}
      </div>
      {page.trees.map((t, i) => (
        <Tree key={`${page.id}-t${i}`} tree={t} />
      ))}
      {page.grids.map((g, i) => (
        <GridView key={`${page.id}-g${i}`} grid={g} />
      ))}
      {page.sets.map((s, i) => (
        <SetView key={`${page.id}-s${i}`} set={s} />
      ))}
      {page.conversations.map((c, i) => (
        <Conversation key={`${page.id}-c${i}`} convo={c} />
      ))}
    </div>
  )
}

export default function Notebook({ pageId }: { pageId?: string }) {
  const pages = useStore((s) => s.pages)
  const groups = useMemo(() => {
    const m = new Map<string, NotebookPage[]>()
    for (const p of pages) m.set(p.notebook, [...(m.get(p.notebook) ?? []), p])
    return [...m.entries()]
  }, [pages])

  if (!pages.length) {
    return (
      <div className="card flash">
        <h2>No notebook pages yet</h2>
        <p className="muted">Import verb-seed-trees.json (or the whole export .zip) in Settings.</p>
        <a className="btn primary" href={href('settings')}>
          Go to Settings
        </a>
      </div>
    )
  }

  const page = pages.find((p) => p.id === pageId) ?? pages[0]

  return (
    <div className="nb">
      <aside className="nb-side">
        {groups.map(([nb, ps]) => (
          <div key={nb} className="stack" style={{ gap: '0.2rem' }}>
            <span className="section-title" style={{ padding: '0 0.6rem' }}>{nb}</span>
            {ps.map((p) => (
              <a key={p.id} href={href('notebook', p.id)} className={p.id === page.id ? 'active' : ''}>
                {p.title}
              </a>
            ))}
          </div>
        ))}
      </aside>
      <PageView key={page.id} page={page} />
    </div>
  )
}
