import { useState } from 'react'
import { CURRICULUM, contentItems } from '../../core/content'
import { introducedEvents } from '../../core/evidence'
import { isFlashcardItem } from '../../core/packet'
import type { Item, Probe, Unit } from '../../core/types'
import { getState, recordLearning, startCards, useMastery } from '../../state/store'
import { Seg, Te } from '../kit'
import { go, href } from '../router'
import { useToday } from '../useToday'

function MeaningCheck({ probes, sessionId }: { probes: Probe[]; sessionId: string }) {
  const [picked, setPicked] = useState<Record<string, number>>({})
  return (
    <div className="stack" style={{ gap: '0.75rem' }}>
      {probes.map((p) => {
        const got = picked[p.id]
        return (
          <div key={p.id} className="stack" style={{ gap: '0.4rem' }}>
            <span className="small muted">{p.prompt}</span>
            {p.givenRom && <Te rom={p.givenRom} te={p.givenTe} />}
            <div className="choices">
              {p.options!.map((o, i) => (
                <button
                  key={o}
                  disabled={got !== undefined}
                  className={`choice ${got === undefined ? '' : i === p.answer ? 'right' : i === got ? 'wrong' : ''}`}
                  onClick={() => {
                    setPicked({ ...picked, [p.id]: i })
                    // Right after the examples, this is supported practice (assistance: model), not independent recall.
                    recordLearning(
                      p.targetIds.map((t) => ({
                        id: `${sessionId}:${p.id}:${t}`, sessionId, promptId: p.id, targetId: t, skill: 'recognition', modality: 'text', outcome: i === p.answer ? 'correct' : 'incorrect',
                        assistance: 'model', novel: false, errorTags: i === p.answer ? [] : ['meaning'], confidence: 'high', at: new Date().toISOString(), source: 'drill', trust: 'planned', first: true, shape: 'meaning',
                      })),
                    )
                  }}
                >
                  {o}
                </button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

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
  if (!t) return <p className="muted">Getting today ready…</p>
  const { packet, units } = t
  const pending = units.filter((u) => (u.teach || !u.gate) && !m.units[u.id]?.taught)
  const st = getState()
  const unstarted = packet.newItemIds.filter((id) => isFlashcardItem(CURRICULUM, st, id) && Object.values(st.cards).some((c) => c.itemId === id && c.state === 'new'))
  const sentencesOf = (u: Unit) => {
    const shown = new Set((u.teach?.exampleIds ?? []).map((id) => CURRICULUM.models[id]?.rom.toLowerCase()))
    return u.newItemIds.map((id) => st.items[id]).filter((it): it is Item => !!it && !isFlashcardItem(CURRICULUM, st, it.id) && !shown.has(it.rom.toLowerCase()))
  }
  const learned = CURRICULUM.units.filter((u) => u.teach && m.units[u.id]?.taught && u.gate)

  const finish = (u: Unit) => {
    const at = new Date().toISOString()
    const ids = [...u.introduceLexemes, ...u.introduceTargets, ...(u.gate ? [] : CURRICULUM.survivalIds)]
    recordLearning([], [...introducedEvents(ids, at, 'app', session, u.id), { id: `intro-unit:${u.id}`, at, type: 'introduced', unitId: u.id, source: 'app', sessionId: session }])
  }

  return (
    <div className="stack" style={{ gap: '1.25rem' }}>
      <div className="spread">
        <h1>Learn</h1>
        <a className="btn ghost" href={href('practice')}>Practise →</a>
      </div>
      {pending.length === 0 && (
        <div className="card stack" style={{ gap: '0.6rem' }}>
          <h2>Today's pattern is taught</h2>
          <p className="muted">Now use it: practise the transformations, then the independent check decides whether the next unit opens.</p>
          <div className="row">
            {unstarted.length > 0 && <button className="btn primary" onClick={() => { startCards(unstarted); go('review', 'new') }}>Start today's {unstarted.length} new words</button>}
            <a className={`btn ${unstarted.length ? '' : 'primary'}`} href={href('practice')}>Practise</a>
            <a className="btn ghost" href={href('listen')}>Listen</a>
          </div>
        </div>
      )}
      {pending.map((u) => (
        <div key={u.id} className="card stack" style={{ gap: '1rem' }}>
          <div className="stack" style={{ gap: '0.2rem' }}>
            <span className="section-title">{u.gate ? `Unit ${u.code}` : 'Start here'}</span>
            <h2>{u.title}</h2>
            <p className="muted small">{u.goal}</p>
          </div>
          <RuleCard unit={u} />
          {u.gate && sentencesOf(u).length > 0 && <UnitSentences items={sentencesOf(u)} />}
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
          {u.gate && (
            <div className="stack" style={{ gap: '0.5rem' }}>
              <span className="section-title">Quick meaning check</span>
              <MeaningCheck sessionId={session} probes={u.probeIds.map((id) => CURRICULUM.probes[id]).filter((p) => p.options && p.shape === 'meaning' && p.givenTe).slice(0, 2)} />
            </div>
          )}
          <div className="row">
            <button
              className="btn primary"
              onClick={() => {
                finish(u)
                if (u === pending.at(-1) && unstarted.length) {
                  startCards(unstarted)
                  go('review', 'new')
                }
              }}
            >
              {u.gate ? (u === pending.at(-1) && unstarted.length ? `Got it: start today's ${unstarted.length} new words` : 'Got it') : 'Got it, next'}
            </button>
          </div>
        </div>
      ))}
      {learned.length > 0 && (
        <details className="card">
          <summary>Rule cards you've learned ({learned.length})</summary>
          <div className="stack" style={{ gap: '1.25rem', marginTop: '1rem' }}>
            {learned.map((u) => (
              <div key={u.id} className="stack" style={{ gap: '0.4rem' }}>
                <a href={href('learn', 'unit', u.id)}><b>Unit {u.code}: {u.title}</b></a>
                <RuleCard unit={u} open={false} />
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}
