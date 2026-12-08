// The lesson walkthrough (the "book" in content/sets/<id>/island.json), as a plain page.

import { useState } from 'react'
import { href } from '../lib/router'
import { useStore } from '../lib/store'
import type { BookPage, BuildPuzzle, Morph } from '../lib/types'

const ROLE = { stem: 'what', tense: 'when', person: 'who', neg: 'not' } as const

const Part = ({ text, role }: { text: string; role: Morph | string }) => <span className={`morph m-${role}`}>{text}</span>

function Cell({ c }: { c: string | [string, string, string] }) {
  if (typeof c === 'string') return <>{c}</>
  return (
    <>
      <Part text={c[0]} role="stem" />
      <Part text={c[1]} role="tense" />
      <Part text={c[2]} role="person" />
    </>
  )
}

function Try({ puzzle }: { puzzle: BuildPuzzle }) {
  const [picked, setPicked] = useState<number[]>([])
  const built = picked.map((i) => puzzle.tiles[i][0])
  const full = built.length === puzzle.answer.length
  const right = full && built.every((t, i) => t === puzzle.answer[i])
  return (
    <div className="stack" style={{ gap: '0.6rem' }}>
      <div className="row" style={{ gap: '0.4rem', flexWrap: 'wrap' }}>
        {puzzle.tiles.map(([t, role], i) => (
          <button key={i} className={`btn morph-btn m-${role}`} disabled={picked.includes(i) || full} onClick={() => setPicked([...picked, i])}>
            {t}
          </button>
        ))}
      </div>
      <div className="row" style={{ gap: '0.6rem', alignItems: 'center' }}>
        <b className="te-big">{built.join('') || '…'}</b>
        {full && (right ? <span className="good">✓ {puzzle.result}</span> : <span className="bad">{puzzle.wrong ?? 'Not quite: what, then when, then who.'}</span>)}
        {picked.length > 0 && (
          <button className="btn ghost" onClick={() => setPicked([])}>
            Again
          </button>
        )}
      </div>
    </div>
  )
}

function Page({ page }: { page: BookPage }) {
  const body = (() => {
    switch (page.kind) {
      case 'title':
        return (
          <>
            <p>{page.intro}</p>
            {page.learn && (
              <ol>
                {page.learn.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ol>
            )}
          </>
        )
      case 'text':
        return page.paragraphs.map((p) => <p key={p}>{p}</p>)
      case 'morpheme':
        return (
          <>
            {page.text && <p>{page.text}</p>}
            {page.examples.map((ex) => (
              <div key={ex.en} className="morph-row">
                <span className="te-big">
                  {ex.parts.map(([t, role], i) => (
                    <Part key={i} text={t} role={role} />
                  ))}
                </span>
                <span className="muted small">{ex.parts.map(([, role, g]) => `${ROLE[role]}: ${g}`).join(' · ')}</span>
                <span>{ex.en}</span>
              </div>
            ))}
            {page.note && <p className="muted">{page.note}</p>}
          </>
        )
      case 'table':
        return (
          <>
            {page.text && <p>{page.text}</p>}
            <div style={{ overflowX: 'auto' }}>
              <table className="grid">
                <thead>
                  <tr>
                    <th />
                    {page.columns.map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.rows.map((r) => (
                    <tr key={r.label}>
                      <th>
                        {r.label}
                        {r.sub && <div className="muted small">{r.sub}</div>}
                      </th>
                      {r.cells.map((c, i) => (
                        <td key={i}>
                          <Cell c={c} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )
      case 'branches':
        return (
          <>
            {page.text && <p>{page.text}</p>}
            {page.branches.map((b) => (
              <div key={b.rom} className="card flat stack" style={{ gap: '0.2rem' }}>
                <b>{b.rom}</b>
                {b.te && <span className="te">{b.te}</span>}
                <span>{b.meaning}</span>
                <span className="muted small">{b.how}</span>
              </div>
            ))}
          </>
        )
      case 'try':
        return (
          <>
            {page.text && <p>{page.text}</p>}
            <Try puzzle={page.puzzle} />
          </>
        )
    }
  })()
  return (
    <section className="card stack lesson-page" style={{ gap: '0.6rem' }}>
      {page.kicker && <span className="section-title">{page.kicker}</span>}
      <h2>{page.title}</h2>
      {body}
      {page.tip && <p className="notice">{page.tip}</p>}
    </section>
  )
}

export default function Lesson({ setId }: { setId?: string }) {
  const island = useStore((s) => (setId ? s.islands[setId] : undefined))
  const title = useStore((s) => (setId ? s.sets[setId]?.title : undefined))
  if (!island?.book?.length) {
    return (
      <div className="card">
        <h2>No lesson notes here</h2>
        <p className="muted">This lesson has no walkthrough yet.</p>
      </div>
    )
  }
  return (
    <div className="stack" style={{ gap: '1rem' }}>
      <div className="spread">
        <h1>{island.title ?? title}</h1>
        <a className="btn ghost" href={href('quests', setId!)}>
          Quest line →
        </a>
      </div>
      {island.book.map((p, i) => (
        <Page key={i} page={p} />
      ))}
    </div>
  )
}
