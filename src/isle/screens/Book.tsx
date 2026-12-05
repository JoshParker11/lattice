// The lesson book (from the island file), the quest board, and the puzzles: building a word from
// tiles, and the signpost quests (pick the right form, a few rounds).

import { useEffect, useState } from 'react'
import type { IslandModel } from '../../game/islands'
import { DOCK_COST, markFlag, onwardOpen, type QuestStatus } from '../../game/quests'
import { balance, setFlag, spend, updateSave, useSave } from '../../game/save'
import { say } from '../../game/audio'
import { buildRequest, resultOf, taskFor } from '../../game/agent'
import { isSignedIn } from '../../lib/google'
import { addAgentTask, cancelAgentTask, useStore } from '../../lib/store'
import { syncNow } from '../../lib/useSync'
import type { BookPage, BuildPuzzle, QuestDef } from '../../lib/types'
import { AudioButton, Head, Seal } from '../kit'

const ROLE_LABEL = { stem: 'what', tense: 'when', person: 'who', neg: 'not' } as const

function Tip({ text }: { text?: string }) {
  return text ? (
    <div className="tip">
      {text}
      <span className="who">from your tutor</span>
    </div>
  ) : null
}

function Page({ page }: { page: BookPage }) {
  const head = <Head title={page.title} sub={page.kicker} />
  switch (page.kind) {
    case 'title':
      return (
        <>
          {head}
          <p className="dropcap">{page.intro}</p>
          {page.learn && (
            <>
              <h3 className="title">In this lesson</h3>
              <ol>
                {page.learn.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ol>
            </>
          )}
          <Tip text={page.tip} />
        </>
      )
    case 'text':
      return (
        <>
          {head}
          {page.paragraphs.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <Tip text={page.tip} />
        </>
      )
    case 'morpheme':
      return (
        <>
          {head}
          {page.text && <p>{page.text}</p>}
          {page.examples.map((ex, i) => (
            <div key={i} style={{ marginBottom: 14 }}>
              <div className="morph">
                {ex.parts.map(([rom, role, lab], j) => (
                  <span key={j} style={{ display: 'contents' }}>
                    {j > 0 && <span className="plus">+</span>}
                    <div className={`mb ${role}`}>
                      <span className="ro">{rom}</span>
                      <span className="lab">{lab || ROLE_LABEL[role]}</span>
                    </div>
                  </span>
                ))}
              </div>
              <div className="brace" />
              <div className="equals">
                <span className="ro" style={{ fontSize: 26 }}>
                  {ex.parts.map(([rom, role], j) => (
                    <b key={j} className={role[0]}>
                      {rom}
                    </b>
                  ))}
                </span>{' '}
                {ex.te && <AudioButton text={ex.te} small />}
                <div className="muted">{ex.en}</div>
              </div>
            </div>
          ))}
          {page.note && <p className="muted">{page.note}</p>}
          <Tip text={page.tip} />
        </>
      )
    case 'table':
      return (
        <>
          {head}
          {page.text && <p>{page.text}</p>}
          <div style={{ overflowX: 'auto' }}>
            <table className="ledger">
              <thead>
                <tr>
                  <th />
                  {page.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {page.rows.map((r, i) => (
                  <tr key={i} className={page.highlight?.includes(i) ? 'hl' : ''}>
                    <td>
                      <span className="ro" style={{ fontSize: 16 }}>
                        {r.label}
                      </span>
                      {r.sub && (
                        <>
                          <br />
                          <span className="muted" style={{ fontSize: 13 }}>
                            {r.sub}
                          </span>
                        </>
                      )}
                    </td>
                    {r.cells.map((c, j) => (
                      <td key={j}>
                        {typeof c === 'string' ? (
                          <span className="ro" style={{ fontSize: 17 }}>
                            {c}
                          </span>
                        ) : (
                          <span className="ro" style={{ fontSize: 17 }}>
                            {c[0]}
                            <span className="tm">{c[1]}</span>
                            <span className="end">{c[2]}</span>
                          </span>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Tip text={page.tip} />
        </>
      )
    case 'branches':
      return (
        <>
          {head}
          {page.text && <p>{page.text}</p>}
          <div className="branches">
            {page.branches.map((b) => (
              <div key={b.rom} className="branch">
                <span className="ro" style={{ fontSize: 20, color: 'var(--m-neg)' }}>
                  {b.rom}
                </span>{' '}
                {b.te && <AudioButton text={b.te} small />}
                <div className="meaning">{b.meaning}</div>
                <div className="how">{b.how}</div>
              </div>
            ))}
          </div>
          <Tip text={page.tip} />
        </>
      )
    case 'try':
      return (
        <>
          {head}
          {page.text && <p className="muted">{page.text}</p>}
          <BuildTry puzzle={page.puzzle} />
          <Tip text={page.tip} />
        </>
      )
  }
}

/** Build a word from tiles in order: what, when, who. */
export function BuildTry({ puzzle, onSolved }: { puzzle: BuildPuzzle; onSolved?: () => void }) {
  const [picked, setPicked] = useState<number[]>([])
  const [state, setState] = useState<'' | 'ok' | 'no'>('')
  const pick = (i: number) => {
    if (picked.length >= puzzle.answer.length || picked.includes(i)) return
    const next = [...picked, i]
    setPicked(next)
    if (next.length === puzzle.answer.length) {
      if (next.map((k) => puzzle.tiles[k][0]).join('|') === puzzle.answer.join('|')) {
        setState('ok')
        if (puzzle.te) void say(puzzle.te)
        onSolved?.()
      } else {
        setState('no')
        setTimeout(() => {
          setPicked([])
          setState('')
        }, 1100)
      }
    }
  }
  return (
    <div className="build">
      <div className={`slots ${state === 'no' ? 'shake' : ''}`}>
        {puzzle.answer.map((_, i) => {
          const t = picked[i] != null ? puzzle.tiles[picked[i]] : null
          return (
            <div key={i} className={`slot ${t ? 'filled' : ''}`}>
              {t && (
                <div className={`mb ${t[1]}`} style={{ minWidth: 0, border: 0, background: 'none' }}>
                  <span className="ro">{t[0]}</span>
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className={`feedback ${state}`}>
        {state === 'ok' ? (
          <>
            <b className="ro" style={{ fontSize: 26 }}>
              {puzzle.result}
            </b>{' '}
            · just right!
          </>
        ) : state === 'no' ? (
          (puzzle.wrong ?? 'Not quite: what, then when, then who.')
        ) : null}
      </div>
      <div className="tiles">
        {puzzle.tiles.map(([rom, role], i) => (
          <button key={i} className={`tile ${role} ${picked.includes(i) ? 'used' : ''}`} onClick={() => pick(i)}>
            <span className="ro">{rom}</span>
          </button>
        ))}
      </div>
      <div className="actions" style={{ marginTop: 14 }}>
        <button
          className="btn ghost sm"
          onClick={() => {
            setPicked([])
            setState('')
          }}
        >
          Start over
        </button>
      </div>
    </div>
  )
}

export function LessonBook({ model, onDone }: { model: IslandModel; onDone: () => void }) {
  const book = useStore((s) => s.islands[model.id]?.book) ?? []
  const read = useSave((s) => !!s.flags[`book:${model.id}`])
  const [p, setP] = useState(0)
  if (!book.length)
    return (
      <>
        <Head title="The teacher's house" sub={model.title} />
        <p>This island has no lesson book yet. An island file in the repo adds one (docs/ISLAND_FORMAT.md).</p>
      </>
    )
  const last = book.length
  const page = Math.min(p, last)
  return (
    <article className="lesson-page">
      {page < last ? (
        <Page page={book[page]} />
      ) : (
        <div className="reward">
          <div className="kicker">{read ? 'Lesson read' : 'Lesson complete'}</div>
          <h2 className="title">Well walked</h2>
          <div className="rule" />
          <div className="seal gold">
            <span>
              <span className="glyph">❦</span>Read
            </span>
          </div>
          <p style={{ font: 'italic 19px var(--f-title)' }}>Now its words wait at the market, and its sentences grow on the trees.</p>
          <div className="actions">
            <button
              className="btn sea"
              onClick={() => {
                markFlag(`book:${model.id}`)
                onDone()
              }}
            >
              Close the book
            </button>
          </div>
        </div>
      )}
      <div className="page-foot">
        <button className="btn sm" disabled={page === 0} onClick={() => setP(page - 1)}>
          ‹ Back
        </button>
        <div className="folio">
          — {page + 1} of {last + 1} —
        </div>
        <button className="btn sm" disabled={page === last} onClick={() => setP(page + 1)}>
          Next ›
        </button>
      </div>
    </article>
  )
}

/** A signpost quest: a few rounds of picking the right form. Solved when every round is right in a row. */
export function Signpost({ model, quest, onDone }: { model: IslandModel; quest: QuestDef; onDone: () => void }) {
  const rounds = quest.puzzle?.rounds ?? []
  const [i, setI] = useState(0)
  const [chosen, setChosen] = useState<number | null>(null)
  const [misses, setMisses] = useState(0)
  const solved = useSave((s) => !!s.flags[`puzzle:${model.id}:${quest.id}`])
  const finished = rounds.length > 0 && i >= rounds.length
  useEffect(() => {
    if (finished && !misses) markFlag(`puzzle:${model.id}:${quest.id}`)
  }, [finished, misses, model.id, quest.id])
  if (!rounds.length) return <p>This puzzle has no rounds.</p>
  if (finished) {
    return (
      <div className="interlude">
        <Head title={misses ? 'Nearly' : 'Every sign fixed'} sub={quest.title} />
        <p>{misses ? `${misses} wrong this time. Solve them all in one go to finish the quest.` : 'The signposts point the right way again.'}</p>
        <div className="actions">
          {misses > 0 && (
            <button
              className="btn sea"
              onClick={() => {
                setI(0)
                setMisses(0)
                setChosen(null)
              }}
            >
              Try again
            </button>
          )}
          <button className="btn" onClick={onDone}>
            The quest board
          </button>
        </div>
      </div>
    )
  }
  const r = rounds[i]
  return (
    <div>
      <Head title={quest.title} sub={`sign ${i + 1} of ${rounds.length}${solved ? ' · solved before' : ''}`} />
      {quest.text && <p className="need">{quest.text}</p>}
      <article className="parchment frame echo-card">
        <p style={{ font: '400 24px var(--f-title)' }}>{r.prompt}</p>
        <div className="tiles">
          {r.options.map((o, k) => (
            <button
              key={k}
              className={`tile ${chosen == null ? '' : k === r.answer ? 'person' : k === chosen ? 'neg' : 'used'}`}
              onClick={() => {
                if (chosen != null) return
                setChosen(k)
                if (k !== r.answer) setMisses((m) => m + 1)
              }}
            >
              <span className="ro">{o}</span>
            </button>
          ))}
        </div>
        {chosen != null && (
          <>
            <p className={`feedback ${chosen === r.answer ? 'ok' : 'no'}`}>{chosen === r.answer ? 'Right!' : `It's ${r.options[r.answer]}.`}</p>
            {r.explain && <p className="need">{r.explain}</p>}
            <div className="actions">
              <button
                className="btn sea"
                onClick={() => {
                  setI(i + 1)
                  setChosen(null)
                }}
              >
                Next sign
              </button>
            </div>
          </>
        )}
      </article>
    </div>
  )
}

/** Send a speaking quest to the conversation agent, or report a session with your tutor. */
function SpeakActions({ model, quest, onSelfReport }: { model: IslandModel; quest: QuestDef; onSelfReport: () => void }) {
  const task = useStore((s) => taskFor(model.id, quest.id, s))
  const ask = () => {
    addAgentTask(model.id, quest.id, buildRequest(model, quest))
    if (isSignedIn()) void syncNow()
  }
  return (
    <span className="speak-actions">
      {task?.status === 'open' ? (
        <>
          <span className="chip due">waiting for your partner</span>
          <button className="btn sm ghost" onClick={() => cancelAgentTask(task.id)}>
            Cancel
          </button>
        </>
      ) : (
        <button className="btn sm sea" onClick={ask} title="Writes this task to your sheet for the conversation agent">
          Ask my speaking partner
        </button>
      )}
      <button className="btn sm" onClick={onSelfReport} title="You had this conversation with your tutor">
        I spoke with my tutor
      </button>
    </span>
  )
}

/** What the agent wrote back for the latest task. */
function AgentOutcome({ islandId, questId }: { islandId: string; questId: string }) {
  const task = useStore((s) => taskFor(islandId, questId, s))
  const r = task && resultOf(task)
  if (!r) return null
  return (
    <div className="agent-outcome">
      <div className="hand">
        {r.passed ? '✓ Passed' : 'Not yet'}: {r.summary}
      </div>
      {r.mistakes?.length ? (
        <ul className="need">
          {r.mistakes.map((m, i) => (
            <li key={i}>
              <s>{m.said}</s> → <b>{m.better}</b>
              {m.note ? ` (${m.note})` : ''}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function QuestBoard({ model, statuses, go }: { model: IslandModel; statuses: QuestStatus[]; go: (screen: string, arg?: string) => void }) {
  const timber = useSave((s) => balance(s, 'timber'))
  const open = onwardOpen(statuses)
  const doneN = statuses.filter((q) => q.done).length
  const build = (q: QuestDef) =>
    updateSave((s) => {
      const [next, ok] = spend(s, `${q.build ?? 'dock'}:${model.id}`, 'timber', q.cost ?? DOCK_COST)
      return ok ? setFlag(next, `built:${q.build ?? 'dock'}:${model.id}`) : s
    })
  const speak = (q: QuestDef) => {
    // A speaking session also counts toward each tree's Grand stage.
    updateSave((s) => model.trees.reduce((acc, t) => setFlag(acc, `spoke:${t.key}`), setFlag(s, `spoke:${model.id}:${q.id}`)))
  }
  const action = (q: QuestStatus) => {
    if (q.done) return <span className="chip sea">✓ done</span>
    switch (q.def.kind) {
      case 'book':
        return <button className="btn sm" onClick={() => go('book')}>Open the book</button>
      case 'sort':
        return <button className="btn sm" onClick={() => go('market', 'sort')}>Sort</button>
      case 'produce':
        return <button className="btn sm" onClick={() => go('market', 'produce')}>Say them</button>
      case 'raid':
        return <button className="btn sm" onClick={() => go('raid')}>To the shore</button>
      case 'plant': {
        const next = model.trees.find((t) => !t.planted)
        return next ? <button className="btn sm" onClick={() => go('tree', next.key)}>Next tree</button> : null
      }
      case 'grow':
        return <button className="btn sm" onClick={() => go('water')}>Water</button>
      case 'timber':
        return <button className="btn sm" onClick={() => go('shadow')}>Shadow</button>
      case 'build':
        return (
          <button className="btn sm sea" disabled={timber < (q.def.cost ?? DOCK_COST)} onClick={() => build(q.def)}>
            Build ({q.def.cost ?? DOCK_COST} timber)
          </button>
        )
      case 'puzzle':
        return <button className="btn sm" onClick={() => go('puzzle', q.def.id)}>Solve</button>
      case 'speak':
        return <SpeakActions model={model} quest={q.def} onSelfReport={() => speak(q.def)} />
    }
  }
  return (
    <div>
      <Head title="The quest board" sub={`${model.title} · ${doneN} of ${statuses.length}`} />
      <ul className="list">
        {statuses.map((q) => (
          <li key={q.def.id}>
            <div className="rowx">
              <span>
                <b className="sc" style={{ fontSize: 17 }}>
                  {q.def.title}
                </b>
                <br />
                <span className="need">{q.def.text}</span>
              </span>
              {action(q)}
            </div>
            {q.need > 1 && (
              <div className="ink-bar" style={{ margin: '6px 0 2px' }}>
                <i style={{ width: `${Math.round((q.have / q.need) * 100)}%` }} />
              </div>
            )}
            <div className="need">{q.label}</div>
            {q.def.kind === 'speak' && <AgentOutcome islandId={model.id} questId={q.def.id} />}
          </li>
        ))}
      </ul>
      <div className="interlude" style={{ paddingTop: 0 }}>
        {open ? (
          <>
            <Seal glyph="⛵" label="Onward" cls="gold" onClick={() => go('dock')} />
            <p className="need">The route onward is open.</p>
          </>
        ) : (
          <p className="need">Finish every quest to open the route onward.</p>
        )}
      </div>
    </div>
  )
}
