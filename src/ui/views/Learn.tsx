import { useEffect, useRef, useState } from 'react'
import { CURRICULUM, contentItems } from '../../core/content'
import { introducedEvents } from '../../core/evidence'
import { isFlashcardItem } from '../../core/packet'
import type { Item, Unit } from '../../core/types'
import { getState, recordLearning, startCards, useMastery } from '../../state/store'
import { Seg, Te } from '../kit'
import { go, href } from '../router'
import { useToday } from '../useToday'

function RuleCard({ unit, open = true }: { unit: Unit; open?: boolean }) {
  const [table, setTable] = useState(open)
  const t = unit.teach
  if (!t) return null
  return (
    <div className="stack" style={{ gap: '0.75rem' }}>
      <p className="rule">{t.rule}</p>
      {t.points.length > 0 && (
        <ul className="plain stack" style={{ gap: '0.35rem' }}>
          {t.points.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      {t.table && (
        <div className="stack" style={{ gap: '0.4rem' }}>
          <div className="spread">
            <span className="section-title">{t.contrast ?? 'Forms'}</span>
            <Seg value={table ? 'show' : 'hide'} options={[['show', 'Show table'], ['hide', 'Hide, test yourself']]} onChange={(v) => setTable(v === 'show')} />
          </div>
          <table className="grid forms">
            <thead>
              <tr>{t.table.columns.map((c) => <th key={c}>{c}</th>)}</tr>
            </thead>
            <tbody>
              {t.table.rows.map((r) => (
                <tr key={r.label}>
                  <td className="muted">{r.label}</td>
                  {r.cells.map((c, i) => (
                    <td key={i} className={table ? '' : 'hidden-cell'} tabIndex={0}>
                      {table ? <Te rom={c} /> : '·····'}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {t.exampleIds.length > 0 && (
        <div className="stack" style={{ gap: '0.5rem' }}>
          <span className="section-title">Examples</span>
          {t.exampleIds.map((id) => CURRICULUM.models[id]).filter(Boolean).map((e) => (
            <div key={e.id} className="example">
              <Te rom={e.rom} te={e.te} />
              <span className="muted small">{e.en}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

/** A unit's sentences: listened to and read here, then met in practice, speaking and shadowing (not flashcards). */
function UnitSentences({ items }: { items: Item[] }) {
  return (
    <div className="stack" style={{ gap: '0.5rem' }}>
      <span className="section-title">Sentences you'll meet in practice and speaking</span>
      {items.map((w) => (
        <div key={w.id} className="example">
          <Te rom={w.rom} te={w.target} />
          <span className="muted small">{w.en}</span>
        </div>
      ))}
    </div>
  )
}

/** Any unit you've reached, to look back at: its rule, examples, words and dialogues. */
function UnitPage({ unitId }: { unitId: string }) {
  const m = useMastery()
  const u = CURRICULUM.units.find((x) => x.id === unitId)
  const [items] = useState(() => contentItems())
  if (!u) return <p className="muted">That unit doesn't exist. <a href={href('learn')}>Back to Learn</a></p>
  const st = m.units[u.id]
  const status = st?.passedAt ? 'Passed' : st?.available ? 'Open' : 'Not open yet'
  const examples = u.modelIds.map((id) => CURRICULUM.models[id]).filter(Boolean)
  const more = examples.filter((e) => !u.teach?.exampleIds.includes(e.id))
  const words = u.newItemIds.map((id) => items[id]).filter(Boolean)
  const shownRoms = new Set(examples.map((e) => e.rom.toLowerCase()))
  const cards = words.filter((w) => !shownRoms.has(w.rom.toLowerCase()) && isFlashcardItem(CURRICULUM, { items }, w.id))
  const sentences = words.filter((w) => !shownRoms.has(w.rom.toLowerCase()) && !isFlashcardItem(CURRICULUM, { items }, w.id))
  const dialogues = u.inputIds.map((id) => CURRICULUM.inputs[id]).filter(Boolean)
  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="spread">
        <a className="btn ghost" href={href('learn')}>← Today's lesson</a>
        <a className="btn ghost" href={href('progress')}>Progress</a>
      </div>
      <div className="card stack" style={{ gap: '1rem' }}>
        <div className="stack" style={{ gap: '0.2rem' }}>
          <div className="spread">
            <span className="section-title">{u.gate ? `Unit ${u.code}` : 'Start here'}</span>
            <span className="muted small">{status}</span>
          </div>
          <h2>{u.title}</h2>
          <p className="muted small">{u.goal}</p>
        </div>
        {u.teach ? <RuleCard unit={u} /> : <p className="muted">{u.mission}</p>}
        {more.length > 0 && (
          <div className="stack" style={{ gap: '0.5rem' }}>
            <span className="section-title">{u.teach ? 'More model sentences' : 'Model sentences'}</span>
            {more.map((e) => (
              <div key={e.id} className="example">
                <Te rom={e.rom} te={e.te} />
                <span className="muted small">{e.en}</span>
              </div>
            ))}
          </div>
        )}
        {cards.length > 0 && (
          <div className="stack" style={{ gap: '0.5rem' }}>
            <span className="section-title">Words it starts</span>
            {cards.map((w) => (
              <div key={w.id} className="example">
                <Te rom={w.rom} te={w.target} />
                <span className="muted small">{w.en}</span>
              </div>
            ))}
          </div>
        )}
        {sentences.length > 0 && <UnitSentences items={sentences} />}
        {dialogues.length > 0 && (
          <div className="stack" style={{ gap: '0.4rem' }}>
            <span className="section-title">Dialogues</span>
            <div className="row">
              {dialogues.map((d) => <a key={d.id} className="btn" href={href('listen', 'clip', d.id)}>{d.title}</a>)}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export default function Learn({ unitId }: { unitId?: string }) {
  if (unitId) return <UnitPage key={unitId} unitId={unitId} />
  return <TodayLearn />
}

function TodayLearn() {
  const t = useToday()
  const m = useMastery()
  const [session] = useState(() => `teach:${Date.now().toString(36)}`)
  const pending = t ? t.units.filter((u) => (u.teach || !u.gate) && !m.units[u.id]?.taught) : []
  const u = pending[0]
  const st = getState()
  const unstarted = t ? t.packet.newItemIds.filter((id) => isFlashcardItem(CURRICULUM, st, id) && Object.values(st.cards).some((c) => c.itemId === id && c.state === 'new')) : []
  const learned = CURRICULUM.units.filter((x) => x.teach && m.units[x.id]?.taught && x.gate)

  const finish = (x: Unit) => {
    const at = new Date().toISOString()
    const ids = [...x.introduceLexemes, ...x.introduceTargets, ...(x.gate ? [] : CURRICULUM.survivalIds)]
    recordLearning([], [...introducedEvents(ids, at, 'app', session, x.id), { id: `intro-unit:${x.id}`, at, type: 'introduced', unitId: x.id, source: 'app', sessionId: session }])
  }
  /** Mark the pattern learned and go straight to reps; its new words start and come up inside the rounds. */
  const start = () => {
    if (u) finish(u)
    if (pending.length > 1) return window.scrollTo(0, 0)
    if (unstarted.length) startCards(unstarted)
    go('practice')
  }
  const keys = useRef(start)
  keys.current = start
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.metaKey || e.ctrlKey || (e.target as HTMLElement)?.tagName === 'INPUT') return
      e.preventDefault()
      keys.current()
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [])
  if (!t) return <p className="muted">Getting today ready…</p>

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="spread">
        <h1>Learn</h1>
        <a className="btn ghost" href={href('practice')}>Practise →</a>
      </div>
      {!u && (
        <div className="card stack" style={{ gap: '0.6rem' }}>
          <h2>Today's pattern is learned</h2>
          <p className="muted">Now get the reps in: practice mixes it with what you know, and passing the unit opens the next one.</p>
          <div className="row">
            <button className="btn primary big" onClick={start}>Start reps <span className="faint small">Enter</span></button>
          </div>
        </div>
      )}
      {u && (
        <div key={u.id} className="card stack" style={{ gap: '1rem' }}>
          <div className="stack" style={{ gap: '0.2rem' }}>
            <span className="section-title">{u.gate ? `Unit ${u.code}` : 'Start here'}</span>
            <h2>{u.title}</h2>
            <p className="muted small">{u.goal}</p>
          </div>
          <RuleCard unit={u} />
          {!u.gate && (
            <div className="stack" style={{ gap: '0.5rem' }}>
              <span className="section-title">Survival phrases (always allowed)</span>
              {CURRICULUM.survivalIds.map((id) => CURRICULUM.lexemes[id]).map((l) => (
                <div key={l.id} className="example">
                  <Te rom={l.rom} te={l.te} />
                  <span className="muted small">{l.gloss}</span>
                </div>
              ))}
              <p className="faint small">Draft: these four aren't from your tutor yet; they're on the review list.</p>
            </div>
          )}
          <div className="row">
            <button className="btn primary big" onClick={start}>
              {pending.length > 1 ? 'Got it, next' : 'Got it: start reps'} <span className="faint small">Enter</span>
            </button>
            {u.gate && <a className="btn ghost" href={href('learn', 'unit', u.id)}>Full unit page</a>}
          </div>
        </div>
      )}
      {learned.length > 0 && (
        <details className="card">
          <summary>Rule cards you've learned ({learned.length})</summary>
          <div className="stack" style={{ gap: '1.25rem', marginTop: '1rem' }}>
            {learned.map((x) => (
              <div key={x.id} className="stack" style={{ gap: '0.4rem' }}>
                <a href={href('learn', 'unit', x.id)}><b>Unit {x.code}: {x.title}</b></a>
                <RuleCard unit={x} open={false} />
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
