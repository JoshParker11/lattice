import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { freshEligible, heldBack } from '../../core/curriculum'
import { CURRICULUM } from '../../core/content'
import { isFlashcardItem } from '../../core/packet'
import { formatInterval, insertSpaced, isDue, orderQueue, schedule } from '../../core/srs'
import { GRADE_LABELS, type Grade, type Item } from '../../core/types'
import { say } from '../../io/audio'
import { answerCard, getState, markKnown, startCards, today, useStore } from '../../state/store'
import { Seg, SayButton } from '../kit'
import { href } from '../router'
import { useToday } from '../useToday'

const REQUEUE_WITHIN_MS = 20 * 60_000
/** A missed card comes back after a few other cards; one still in its learning steps waits longer (a longer gap makes the next recall count for more). */
const AGAIN_AFTER = 5
const LATER_AFTER = (left: number) => Math.max(8, Math.ceil(left / 2))
type Dir = 'both' | 'recognize' | 'produce'

/** Due cards, shuffled, with a word's two sides kept apart (see orderQueue). */
function dueQueue(dir: Dir, only?: Set<string>): string[] {
  const s = getState()
  const now = Date.now()
  const held = heldBack(CURRICULUM, Object.values(s.packets), s.explore)
  const ids = Object.values(s.cards)
    .filter((c) => isDue(c, now) && !s.items[c.itemId]?.suspended && !held(c.itemId) && isFlashcardItem(CURRICULUM, s, c.itemId) && (dir === 'both' || c.direction === dir) && (!only || only.has(c.itemId)))
    .map((c) => c.id)
  return orderQueue(ids, `${today(now)}|${dir}|${only ? 'new' : 'all'}`)
}

function Details({ item }: { item: Item }) {
  return (
    <div className="detail">
      {item.gloss && <p><b>Gloss</b> · {item.gloss}</p>}
      {item.notes && <p>{item.notes}</p>}
      {item.validation === 'draft' && <p className="faint small">Draft sentence, built from your tutor's words; awaiting a tutor check.</p>}
    </div>
  )
}

export default function Review({ mode }: { mode?: string }) {
  const t = useToday()
  const [dir, setDir] = useState<Dir>('both')
  const [queue, setQueue] = useState<string[]>([])
  const [done, setDone] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const shownAt = useRef(Date.now())
  const showRom = useStore((s) => s.settings.showRomanOnFront)
  const showScript = useStore((s) => s.settings.showScript)
  const autoplay = useStore((s) => s.settings.autoplay)
  const packet = t?.packet
  const unstarted = useMemo(() => (packet ? packet.newItemIds.filter((id) => freshEligible(id, packet) && isFlashcardItem(CURRICULUM, getState(), id) && Object.values(getState().cards).some((c) => c.itemId === id && c.state === 'new')) : []), [packet])

  const start = useCallback(() => {
    const only = mode === 'new' && packet ? new Set(packet.newItemIds) : undefined
    setQueue(dueQueue(dir, only))
    setDone(0)
    setRevealed(false)
    shownAt.current = Date.now()
    // A sync hands back an equal plan as a new object: only a different plan (replan, bonus) restarts the queue.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dir, mode, packet?.packetId])
  useEffect(() => {
    start()
  }, [start])

  const card = useStore((s) => (queue[0] ? s.cards[queue[0]] : undefined))
  const item = useStore((s) => (card ? s.items[card.itemId] : undefined))
  const previews = useMemo(() => {
    if (!card) return null
    const now = Date.now()
    return ([1, 2, 3, 4] as Grade[]).map((g) => formatInterval(schedule(card, g, now), now))
  }, [card])

  useEffect(() => {
    if (card && item && autoplay && (card.direction === 'recognize' || revealed)) void say(item.target)
  }, [card?.id, revealed])

  const grade = useCallback(
    (g: Grade) => {
      if (!card || !revealed) return
      setDone((d) => d + 1)
      let rest = queue.slice(1)
      const after = answerCard(card.id, g, Date.now() - shownAt.current)
      if (Date.parse(after.due) - Date.now() < REQUEUE_WITHIN_MS) rest = insertSpaced(rest, after.id, g === 1 ? AGAIN_AFTER : LATER_AFTER(rest.length))
      setQueue(rest)
      setRevealed(false)
      shownAt.current = Date.now()
    },
    [card, revealed, queue],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      if ((e.key === ' ' || e.key === 'Enter') && !revealed) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed && ['1', '2', '3', '4'].includes(e.key)) grade(Number(e.key) as Grade)
      else if (revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        grade(3)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, grade])

  const header = (
    <div className="spread">
      <h1>{mode === 'new' ? "Today's new cards" : 'Review'}</h1>
      <Seg value={dir} onChange={setDir} options={[['both', 'Both ways'], ['recognize', 'తె → EN'], ['produce', 'EN → తె']]} />
    </div>
  )
  const startBanner = unstarted.length > 0 && (
    <div className="notice row" style={{ justifyContent: 'space-between' }}>
      <span className="small">{unstarted.length} new cards are planned for today.</span>
      <button className="btn primary" onClick={() => { startCards(unstarted); setTimeout(start, 0) }}>Start them</button>
    </div>
  )

  if (!card || !item)
    return (
      <div className="review-wrap">
        {header}
        {startBanner}
        <div className="card flash">
          <div style={{ fontSize: '2.5rem' }}>✓</div>
          <h2>{done ? `Session done · ${done} reviews` : 'All caught up'}</h2>
          <p className="muted">Nothing else is due. New cards only come from today's plan, so nothing piles up behind your back.</p>
          <div className="row" style={{ justifyContent: 'center' }}>
            <a className="btn primary" href={href('')}>Back to Today</a>
            <a className="btn" href={href('practice')}>Practise grammar</a>
          </div>
        </div>
      </div>
    )

  const recognize = card.direction === 'recognize'
  const sentence = item.kind === 'sentence'
  const teBlock = (
    <>
      <div className={`prompt-te ${sentence ? 'sentence' : ''}`}>{showScript ? item.target : item.rom}</div>
      {showScript && (showRom || revealed || !recognize) && <div className="rom">{item.rom}</div>}
    </>
  )
  return (
    <div className="review-wrap">
      {header}
      {startBanner}
      <div className="stack" style={{ gap: '0.5rem' }}>
        <div className="spread small muted">
          <span>
            {recognize ? 'Telugu → English' : 'English → Telugu, out loud'} · {item.kind}
            {card.reps === 0 && <span className="pill new" style={{ marginLeft: 8 }}>new</span>}
          </span>
          <span>{queue.length} left</span>
        </div>
        <div className="progress">
          <div style={{ width: `${(done / Math.max(1, done + queue.length)) * 100}%` }} />
        </div>
      </div>
      <div className="card flash" onClick={() => !revealed && setRevealed(true)} style={{ cursor: revealed ? 'default' : 'pointer' }}>
        {recognize ? (
          <>
            {teBlock}
            <SayButton text={item.target} />
          </>
        ) : (
          <>
            <div className="prompt-en">{item.en}</div>
            {item.hint && <div className="muted small">{item.hint}</div>}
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
                  {teBlock}
                  <SayButton text={item.target} />
                </>
              )}
              <Details item={item} />
            </div>
          </>
        ) : (
          <p className="faint small" style={{ marginTop: '1rem' }}>
            {recognize ? 'What does it mean?' : 'Say it in Telugu, out loud.'}<span className="keys-only"> <kbd>Space</kbd> to show</span>
          </p>
        )}
      </div>
      {revealed ? (
        <div className="grades">
          {([1, 2, 3, 4] as Grade[]).map((g) => (
            <button key={g} className={`btn g${g}`} onClick={() => grade(g)}>
              {GRADE_LABELS[g]}
              <small>{previews?.[g - 1]} <kbd>{g}</kbd></small>
            </button>
          ))}
        </div>
      ) : (
        <button className="btn primary big" onClick={() => setRevealed(true)}>Show answer</button>
      )}
      {item.status !== 'mature' && (
        <button
          className="btn ghost small know-btn"
          title="Self-reported: both directions jump about a month out. It doesn't count as tested knowledge."
          onClick={() => {
            markKnown([item.id])
            setQueue(queue.filter((id) => !id.startsWith(`${item.id}:`)))
            setRevealed(false)
          }}
        >
          I know this already · see it again in a month
        </button>
      )}
    </div>
  )
}
