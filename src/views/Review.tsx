import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { aheadQueue, buildQueue, type DirFilter, type KindFilter } from '../lib/queue'
import { href } from '../lib/router'
import { formatInterval, schedule } from '../lib/srs'
import { answerCard, getState, logDrill, useStore } from '../lib/store'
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

/** mode: "word" or "sentence" start on that kind; "ahead" is extra practice (drills, schedules untouched). */
export default function Review({ mode }: { mode?: string }) {
  const ahead = mode === 'ahead'
  const [kind, setKind] = useState<KindFilter>(mode === 'word' || mode === 'sentence' ? mode : 'all')
  const [dir, setDir] = useState<DirFilter>('both')
  const [queue, setQueue] = useState<string[]>([])
  const [total, setTotal] = useState(0)
  const [done, setDone] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const shownAt = useRef(Date.now())
  const showRom = useStore((s) => s.settings.showRomanOnFront)
  const hasItems = useStore((s) => Object.keys(s.items).length > 0)
  const signedIn = useAuth().status === 'signed-in'

  const start = useCallback(() => {
    const q = ahead ? aheadQueue(getState(), { kind, dir }) : buildQueue(getState(), { kind, dir }).queue
    setQueue(q)
    setTotal(q.length)
    setDone(0)
    setRevealed(false)
    shownAt.current = Date.now()
  }, [kind, dir, ahead])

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
      if (ahead) {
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
    [card, revealed, signedIn, queue, ahead],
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

  const header = (
    <div className="spread">
      {ahead && <span className="pill">Practise ahead · schedules don't change</span>}
      <Seg value={kind} onChange={setKind} options={[['all', 'Everything'], ['word', 'Words'], ['sentence', 'Sentences']]} />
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
          <h2>{done ? `Session done · ${done} ${ahead ? 'cards practised' : 'reviews'}` : 'All caught up'}</h2>
          <p className="muted">{ahead ? 'Nothing more to practise with these filters.' : 'Nothing else is due with these filters. New cards come again tomorrow, or add more from Today.'}</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <a className="btn primary" href={href('')}>
              Back to Today
            </a>
            <button className="btn ghost" onClick={start}>
              Check again
            </button>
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
                {ahead ? '' : previews?.[g - 1]} <kbd>{g}</kbd>
              </small>
            </button>
          ))}
        </div>
      ) : (
        <button className="btn primary big" onClick={() => setRevealed(true)}>
          Show answer
        </button>
      )}
    </div>
  )
}
