import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { QUESTLINES } from '../lib/content'
import { aheadQueue, buildQueue, drillQueue, itemsDrill, poolQueue, type DirFilter, type KindFilter } from '../lib/queue'
import { poolOf } from '../lib/questline'
import { href } from '../lib/router'
import { formatInterval, schedule } from '../lib/srs'
import { answerCard, getState, logDrill, markKnown, useStore } from '../lib/store'
import { GRADE_LABELS, type Grade, type Item } from '../lib/types'
import { useAuth } from '../lib/google'
import { syncNow } from '../lib/useSync'

const REQUEUE_WITHIN_MS = 20 * 60_000

function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(([v, label]) => (
        <button key={v} className={v === value ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  )
}

function Details({ item }: { item: Item }) {
  return (
    <div className="detail">
      {item.gloss && (
        <p>
          <b>Gloss</b> · {item.gloss}
        </p>
      )}
      {item.pos && item.kind === 'word' && <p className="faint">{item.pos}</p>}
      {item.notes && <p>{item.notes}</p>}
      {item.group && <p className="faint small">{item.group}</p>}
    </div>
  )
}

/**
 * mode: "word" or "sentence" start on that kind; "drill" is a quick drill of words you're still
 * learning and "ahead" practises cards before they're due (both are drills: schedules don't
 * change); "step" studies one quest step's words or sentences (setId, stepId). With `items`,
 * it studies those items (due, then up to 10 new, else a drill), or only drills them with
 * `drillOnly` (e.g. the words a speaking task said you missed).
 */
export default function Review({
  mode,
  setId,
  stepId,
  items,
  drillOnly,
  title,
  back,
}: {
  mode?: string
  setId?: string
  stepId?: string
  items?: string[]
  drillOnly?: boolean
  title?: string
  back?: { label: string; to: string }
}) {
  const step = mode === 'step' && setId && stepId ? QUESTLINES[setId]?.steps.find((x) => x.id === stepId) : undefined
  const [kind, setKind] = useState<KindFilter>(mode === 'word' || mode === 'sentence' ? mode : mode === 'drill' ? 'word' : 'all')
  const [dir, setDir] = useState<DirFilter>('both')
  const [drill, setDrill] = useState(mode === 'ahead' || mode === 'drill')
  const [queue, setQueue] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [done, setDone] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const shownAt = useRef(Date.now())
  const showRom = useStore((s) => s.settings.showRomanOnFront)
  const hasItems = useStore((s) => Object.keys(s.items).length > 0)
  const signedIn = useAuth().status === 'signed-in'

  const start = useCallback(() => {
    const s = getState()
    let q: string[]
    let d = false
    if (items) {
      const r = drillOnly ? { queue: itemsDrill(s, items), drill: true } : poolQueue(s, items)
      q = r.queue.filter((id) => dir === 'both' || s.cards[id]?.direction === dir)
      d = r.drill
    } else if (step && setId) {
      const pool = poolOf(s, setId, step).map((i) => i.id)
      const r = poolQueue(s, pool)
      q = r.queue.filter((id) => dir === 'both' || s.cards[id]?.direction === dir)
      d = r.drill
    } else if (mode === 'drill') {
      q = drillQueue(s, { kind, dir })
      d = true
    } else if (mode === 'ahead') {
      q = aheadQueue(s, { kind, dir })
      d = true
    } else {
      q = buildQueue(s, { kind, dir }).queue
    }
    setDrill(d)
    setQueue(q)
    setTotal(q.length)
    setDone(0)
    setRevealed(false)
    shownAt.current = Date.now()
  }, [kind, dir, mode, step, setId, items?.join(','), drillOnly])

  useEffect(start, [start])

  const card = useStore((s) => (queue[0] ? s.cards[queue[0]] : undefined))
  const item = useStore((s) => (card ? s.items[card.itemId] : undefined))

  const previews = useMemo(() => {
    if (!card) return null
    const now = Date.now()
    return ([1, 2, 3, 4] as Grade[]).map((g) => formatInterval(schedule(card, g, now), now))
  }, [card])

  const grade = useCallback(
    (g: Grade) => {
      if (!card || !revealed) return
      setDone((d) => d + 1)
      const rest = queue.slice(1)
      if (drill) {
        logDrill(card.id, g, Date.now() - shownAt.current)
        if (g === 1) rest.splice(Math.min(rest.length, 4), 0, card.id)
      } else {
        const after = answerCard(card.id, g, Date.now() - shownAt.current)
        // Short learning steps come back later in this session.
        if (Date.parse(after.due) - Date.now() < REQUEUE_WITHIN_MS) {
          setTotal((t) => t + 1)
          rest.splice(Math.min(rest.length, 4), 0, after.id)
        }
      }
      if (rest.length === 0 && signedIn) void syncNow()
      setQueue(rest)
      setRevealed(false)
      shownAt.current = Date.now()
    },
    [card, revealed, signedIn, queue, drill],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      if ((e.key === ' ' || e.key === 'Enter') && !revealed) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) {
        grade(Number(e.key) as Grade)
      } else if (revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        grade(3)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, grade])

  const known = () => {
    if (!item) return
    markKnown([item.id])
    const rest = queue.filter((id) => !id.startsWith(`${item.id}:`))
    setDone((d) => d + 1)
    if (rest.length === 0 && signedIn) void syncNow()
    setQueue(rest)
    setRevealed(false)
    shownAt.current = Date.now()
  }

  const label = title ? `${title}${drill ? " · drill, schedules don't change" : ''}` : step ? `${step.title}${drill ? " · drill, schedules don't change" : ''}` : mode === 'drill' ? "Drill · learning words · schedules don't change" : mode === 'ahead' ? "Practise ahead · schedules don't change" : ''
  const header = (
    <div className="spread">
      {label && <span className="pill">{label}</span>}
      {!step && !items && <Seg value={kind} onChange={setKind} options={[['all', 'Everything'], ['word', 'Words'], ['sentence', 'Sentences']]} />}
      <Seg value={dir} onChange={setDir} options={[['both', 'Both ways'], ['recognize', 'తె → EN'], ['produce', 'EN → తె']]} />
    </div>
  )

  if (!hasItems) {
    return (
      <div className="review-wrap">
        <div className="card flash">
          <h2>Nothing to review yet</h2>
          <p className="muted">Import your notebook export or connect your Google Sheet in Settings.</p>
          <a className="btn primary" href={href('settings')}>
            Go to Settings
          </a>
        </div>
      </div>
    )
  }

  if (!card || !item) {
    return (
      <div className="review-wrap">
        {header}
        <div className="card flash">
          <div style={{ fontSize: '2.5rem' }}>✓</div>
          <h2>{done ? `Session done · ${done} ${drill ? 'cards practised' : 'reviews'}` : drill ? 'Nothing to drill' : 'All caught up'}</h2>
          <p className="muted">
            {drill
              ? 'Drills never move your schedule. Start another round whenever you like.'
              : 'Nothing else is due with these filters. New cards come again tomorrow, or add more from Today.'}
          </p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <a className="btn primary" href={href('')}>
              Back to Today
            </a>
            {drill || mode === 'drill' ? (
              <button className="btn" onClick={start}>
                Drill another round
              </button>
            ) : (
              <a className="btn" href={href('review', 'drill')}>
                Drill learning words
              </a>
            )}
            {step && setId && (
              <a className="btn ghost" href={href('quests', setId)}>
                Quest line
              </a>
            )}
            {back && (
              <a className="btn ghost" href={back.to}>
                {back.label}
              </a>
            )}
          </div>
        </div>
      </div>
    )
  }

  const recognize = card.direction === 'recognize'
  const isSentence = item.kind === 'sentence'
  const remaining = queue.length

  return (
    <div className="review-wrap">
      {header}
      <div className="stack" style={{ gap: '0.5rem' }}>
        <div className="spread small muted">
          <span>
            {recognize ? 'Telugu → English' : 'English → Telugu'} · {item.kind}
            {card.state === 'new' && <span className="pill new" style={{ marginLeft: 8 }}>new</span>}
          </span>
          <span>{remaining} left</span>
        </div>
        <div className="progress">
          <div style={{ width: `${total ? (done / (done + remaining)) * 100 : 0}%` }} />
        </div>
      </div>

      <div className="card flash" onClick={() => !revealed && setRevealed(true)} style={{ cursor: revealed ? 'default' : 'pointer' }}>
        {recognize ? (
          <>
            <div className={`prompt-te ${isSentence ? 'sentence' : ''}`}>{item.target || item.rom}</div>
            {(showRom || revealed) && item.target && <div className="rom">{item.rom}</div>}
          </>
        ) : (
          <>
            <div className="prompt-en">{item.en}</div>
            {item.hint && <div className="muted small">{item.hint}</div>}
            {item.kind === 'word' && (item.pos || item.group) && <div className="faint small">{item.pos || item.group}</div>}
          </>
        )}

        {revealed ? (
          <>
            <hr />
            <div className="answer">
              {recognize ? (
                <>
                  <div className="prompt-en" style={{ fontSize: '1.3rem' }}>{item.en}</div>
                  {item.hint && <div className="muted small">{item.hint}</div>}
                </>
              ) : (
                <>
                  <div className={`prompt-te ${isSentence ? 'sentence' : ''}`}>{item.target || item.rom}</div>
                  {item.target && <div className="rom">{item.rom}</div>}
                </>
              )}
              <Details item={item} />
            </div>
          </>
        ) : (
          <p className="faint small" style={{ marginTop: '1rem' }}>
            {recognize ? 'What does it mean?' : 'Say it in Telugu, out loud.'} <kbd>Space</kbd> to show
          </p>
        )}
      </div>

      {revealed ? (
        <div className="grades">
          {([1, 2, 3, 4] as Grade[]).map((g) => (
            <button key={g} className={`btn g${g}`} onClick={() => grade(g)}>
              {GRADE_LABELS[g]}
              <small>
                {drill ? '' : previews?.[g - 1]} <kbd>{g}</kbd>
              </small>
            </button>
          ))}
        </div>
      ) : (
        <button className="btn primary big" onClick={() => setRevealed(true)}>
          Show answer
        </button>
      )}
      {item.status !== 'mature' && (
        <button className="btn ghost small know-btn" onClick={known} title="Both directions jump to about a month out; it comes back for a normal review then">
          I know this already · see it again in a month
        </button>
      )}
    </div>
  )
}
