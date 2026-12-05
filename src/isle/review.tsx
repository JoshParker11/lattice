// Reviewing on the island: a session over a fixed list of cards, and the card faces for words
// and sentences in both directions. Every screen (raid, market, watering, quick review) uses these.
//
// mode "srs": answers go through Lattice's scheduler (answerCard), and cards still in their
// short learning steps come back later in the same session.
// mode "drill": free practice. logDrill records it; nothing is rescheduled. Again brings the
// card back a few cards later.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { say } from '../game/audio'
import { formatInterval, isDue, schedule } from '../lib/srs'
import { answerCard, getState, logDrill, useStore, type State } from '../lib/store'
import type { Card, Grade, Item } from '../lib/types'
import { AudioButton, FlipCard, Telugu } from './kit'

const REQUEUE_WITHIN_MS = 20 * 60_000

export const FORM_LABEL: Record<string, string> = {
  statement: 'Statement',
  negative: 'Negative',
  question: 'Yes/no question',
  'open-question': 'Open question',
}

/** Due cards matching `pick`, learning steps first, then oldest due. Never brings in new cards. */
export function dueCards(pick: (c: Card, item: Item) => boolean, s: State = getState(), now = Date.now()): string[] {
  return Object.values(s.cards)
    .filter((c) => {
      const item = s.items[c.itemId]
      return item && !item.suspended && isDue(c, now) && pick(c, item)
    })
    .sort((a, b) => (a.state === 'review' ? 1 : 0) - (b.state === 'review' ? 1 : 0) || a.due.localeCompare(b.due))
    .map((c) => c.id)
}

export interface Session {
  card?: Card
  item?: Item
  /** Increments per card shown, for React keys (the same card can come back). */
  turn: number
  done: number
  total: number
  left: number
  again: number
  grade: (g: Grade) => void
}

export function useSession(start: () => string[], mode: 'srs' | 'drill', onAnswer?: (card: Card, g: Grade) => void): Session {
  const [queue, setQueue] = useState<string[]>(start)
  const [total, setTotal] = useState(() => queue.length)
  const [done, setDone] = useState(0)
  const [again, setAgain] = useState(0)
  const [turn, setTurn] = useState(0)
  const shownAt = useRef(Date.now())
  const card = useStore((s) => (queue[0] ? s.cards[queue[0]] : undefined))
  const item = useStore((s) => (card ? s.items[card.itemId] : undefined))

  const grade = (g: Grade) => {
    if (!card) return
    const rest = queue.slice(1)
    if (g === 1) setAgain((n) => n + 1)
    if (mode === 'srs') {
      const after = answerCard(card.id, g, Date.now() - shownAt.current)
      if (Date.parse(after.due) - Date.now() < REQUEUE_WITHIN_MS) {
        rest.splice(Math.min(rest.length, 4), 0, after.id)
        setTotal((t) => t + 1)
      }
    } else {
      logDrill(card.id, g, Date.now() - shownAt.current)
      if (g === 1) {
        rest.splice(Math.min(rest.length, 3), 0, card.id)
        setTotal((t) => t + 1)
      }
    }
    onAnswer?.(card, g)
    setDone((d) => d + 1)
    setQueue(rest)
    setTurn((t) => t + 1)
    shownAt.current = Date.now()
  }
  return { card, item, turn, done, total, left: queue.length, again, grade }
}

/** "when it comes back" under each stamp; for drills, a reminder that nothing changes. */
function useHints(card: Card, mode: 'srs' | 'drill') {
  return useMemo(() => {
    if (mode === 'drill') return ['again soon', 'practice only', 'practice only', 'practice only']
    const now = Date.now()
    return ([1, 2, 3, 4] as Grade[]).map((g) => formatInterval(schedule(card, g, now), now))
  }, [card, mode])
}

function Gloss({ item }: { item: Item }) {
  if (!item.gloss) return null
  return <div className="need gloss-line">{item.gloss}</div>
}

function Notes({ item }: { item: Item }) {
  const example = item.examples.split(' | ')[0]
  return (
    <>
      {item.notes && <div className="word-note need">{item.notes}</div>}
      {item.kind === 'word' && example && <div className="example need">{example}</div>}
    </>
  )
}

/** One review card for any item and direction, with autoplay of the Telugu side. */
export function ReviewCard({ card, item, mode, chip, note, onGrade }: { card: Card; item: Item; mode: 'srs' | 'drill'; chip?: ReactNode; note?: ReactNode; onGrade: (g: Grade) => void }) {
  const autoplay = useStore((s) => s.settings.autoplay)
  const hints = useHints(card, mode)
  const recognize = card.direction === 'recognize'
  const sentence = item.kind === 'sentence'
  const te = item.target || item.rom
  useEffect(() => {
    if (recognize && autoplay) void say(te)
  }, [recognize, autoplay, te])

  const kinds = (
    <div className="prompt-kind">
      {chip ?? <span className="chip">{sentence ? 'Sentence' : item.pos || 'Word'}</span>}
      {sentence && item.form ? <span className="chip rubric">{FORM_LABEL[item.form] ?? item.form}</span> : <span />}
    </div>
  )
  const english = (
    <>
      <div className="en">{item.en}</div>
      {item.hint && <div className="need">[{item.hint}]</div>}
    </>
  )
  const front = recognize ? (
    <>
      {kinds}
      <div className="prompt word-head">
        <Telugu item={item} size={sentence ? 'mid' : 'big'} />
        <AudioButton text={te} />
        <div className="say">what does it mean?</div>
      </div>
    </>
  ) : (
    <>
      {kinds}
      <div className="prompt">
        {item.pic && <div className="pic">{item.pic}</div>}
        {english}
        <div className="say">{sentence ? 'say it aloud in Telugu' : 'say it in Telugu'}</div>
      </div>
    </>
  )
  const back = (
    <>
      {kinds}
      <div className="prompt answer">
        <Telugu item={item} size={sentence || recognize ? 'mid' : 'big'} />
        <AudioButton text={te} />
        <div className="en-line">{item.en}</div>
        {item.hint && <div className="need">[{item.hint}]</div>}
        <Gloss item={item} />
        <Notes item={item} />
      </div>
    </>
  )
  return <FlipCard front={front} back={back} hints={hints} note={note} onFlip={() => !recognize && autoplay && void say(te)} onGrade={onGrade} />
}
