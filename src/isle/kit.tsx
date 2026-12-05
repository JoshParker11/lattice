// The parchment kit as React components (ported from the prototype's ui/ and panel.js markup).
// Styles: src/styles/parchment.css + game.css, injected by useParchment() while a parchment
// screen is on the page.

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import shellHtml from '../proto/shell.html?raw'
import '../styles/fonts.css'
import parchmentCss from '../styles/parchment.css?inline'
import gameCss from '../styles/game.css?inline'
import isleCss from './isle.css?inline'
import { say } from '../game/audio'
import { useStore } from '../lib/store'
import type { Grade, Item } from '../lib/types'

/** The kit's shared SVG filters and symbols (deckle edges, wax, flourish, speaker, plank). */
export const SVG_DEFS = shellHtml.match(/<svg width="0"[\s\S]*?<\/svg>/)?.[0] ?? ''

/**
 * Puts the parchment styles on the page while the calling screen is mounted. They style the
 * whole page (body, .btn, .chip…), and the classic Lattice pages use some of the same class
 * names, so they are never left behind.
 */
export function useParchment(bodyClass = 'game') {
  useLayoutEffect(() => {
    const style = document.createElement('style')
    style.dataset.isle = ''
    style.textContent = parchmentCss + gameCss + isleCss
    document.head.appendChild(style)
    document.body.classList.add(bodyClass)
    // Cheaper parchment on touch devices (see isle.css, body.lowfx).
    if (window.matchMedia('(pointer: coarse)').matches) document.body.classList.add('lowfx')
    return () => {
      style.remove()
      document.body.classList.remove(bodyClass, 'panel-on', 'study', 'lowfx')
    }
  }, [bodyClass])
}

export function SvgDefs() {
  return <div dangerouslySetInnerHTML={{ __html: SVG_DEFS }} />
}

export function Corners() {
  return (
    <>
      {['tl', 'tr', 'bl', 'br'].map((c) => (
        <svg key={c} className={`corner ${c}`}>
          <use href="#flourish" />
        </svg>
      ))}
    </>
  )
}

export function Head({ title, sub }: { title: string; sub?: string }) {
  return (
    <>
      {sub && <div className="kicker">{sub}</div>}
      <h2 className="title">{title}</h2>
      <div className="rule" />
    </>
  )
}

export function DeckTop({ kicker, sub, progress }: { kicker: string; sub: string; progress?: number }) {
  return (
    <div className="deck-top">
      <div>
        <div className="kicker">{kicker}</div>
        <div className="p-sub" style={{ fontSize: 14 }}>
          {sub}
        </div>
      </div>
      {progress != null && (
        <div className="ink-bar deck-progress">
          <i style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      )}
    </div>
  )
}

export function AudioButton({ text, small }: { text: string; small?: boolean }) {
  const [playing, setPlaying] = useState(false)
  if (!text) return null
  return (
    <button
      className={`audio ${playing ? 'playing' : ''}`}
      style={small ? { width: 32, height: 32, verticalAlign: 'middle' } : undefined}
      aria-label="Play audio"
      onClick={(e) => {
        e.stopPropagation()
        setPlaying(true)
        void say(text).then(() => setPlaying(false))
      }}
    >
      <svg>
        <use href="#speaker" />
      </svg>
    </button>
  )
}

/** Telugu as the learner sees it: the romanization, with the script under it when switched on. */
export function Telugu({ item, size = 'mid' }: { item: Pick<Item, 'rom' | 'target'>; size?: 'big' | 'mid' | 'small' }) {
  const script = useStore((s) => s.settings.showScript)
  return (
    <div className="te-block">
      <div className={`ro ${size === 'small' ? '' : size}`}>{item.rom || item.target}</div>
      {script && item.target && item.rom && <div className={`te te-${size}`}>{item.target}</div>}
    </div>
  )
}

export const GRADES: { g: Grade; label: string }[] = [
  { g: 1, label: 'Again' },
  { g: 2, label: 'Hard' },
  { g: 3, label: 'Good' },
  { g: 4, label: 'Easy' },
]
const INK: Record<Grade, string> = { 1: 'var(--rubric)', 2: 'var(--umber)', 3: 'var(--sea)', 4: 'var(--leaf)' }

/**
 * A two-faced card. Tap (or space) turns it over; the back has the four grade stamps
 * (keys 1–4). Every stamp pays the same: grade honestly. `hints` are shown under each stamp
 * (e.g. when the card comes back).
 */
export function FlipCard({
  front,
  back,
  hints,
  note,
  onFlip,
  onGrade,
}: {
  front: ReactNode
  back: ReactNode
  hints?: string[]
  note?: ReactNode
  onFlip?: () => void
  onGrade: (g: Grade) => void
}) {
  const [flipped, setFlipped] = useState(false)
  const [stamped, setStamped] = useState<Grade | null>(null)
  const [leaving, setLeaving] = useState(false)
  const flip = () => {
    if (flipped) return
    setFlipped(true)
    onFlip?.()
  }
  const grade = (g: Grade) => {
    if (!flipped || stamped) return
    setStamped(g)
    setTimeout(() => setLeaving(true), 380)
    setTimeout(() => onGrade(g), 680)
  }
  const keys = useRef({ flip, grade })
  keys.current = { flip, grade }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.('input, select, textarea') || e.metaKey || e.ctrlKey) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (!flipped) keys.current.flip()
        else keys.current.grade(3)
      } else if (['1', '2', '3', '4'].includes(e.key)) keys.current.grade(Number(e.key) as Grade)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [flipped])
  const ok = stamped && stamped >= 3
  return (
    <div
      className={`flip ${flipped ? 'flipped' : ''}`}
      style={leaving ? { transition: 'transform .3s ease, opacity .3s', transform: `translateX(${ok ? 110 : -110}%) rotate(${ok ? 6 : -6}deg)`, opacity: 0 } : undefined}
    >
      <div className="flip-inner">
        <div className="face front parchment" onClick={flip}>
          <div className="frame">
            <Corners />
            {front}
            <div className="reveal-hint">
              Tap the card to turn it over <kbd>space</kbd>
            </div>
          </div>
        </div>
        <div className="face back parchment">
          <div className="frame">
            <Corners />
            {back}
            <div className="grades">
              {GRADES.map(({ g, label }, i) => (
                <button key={g} className="stamp" onClick={() => grade(g)}>
                  {label}
                  <small>{hints?.[i] ?? `key ${g}`}</small>
                </button>
              ))}
            </div>
            {note && <div className="pay-note">{note}</div>}
            {stamped && (
              <div className="impression" style={{ ['--c' as string]: INK[stamped] }}>
                {GRADES[stamped - 1].label}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

export function Interlude({ title, sub, seal, sealClass = 'sea', children }: { title: string; sub?: string; seal?: ReactNode; sealClass?: string; children?: ReactNode }) {
  return (
    <div className="interlude">
      <Head title={title} sub={sub} />
      {seal && (
        <div className={`seal ${sealClass}`}>
          <span>{seal}</span>
        </div>
      )}
      {children}
    </div>
  )
}

export function Seal({ glyph, label, cls = '', onClick, disabled }: { glyph: string; label: string; cls?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className={`seal ${cls}`} onClick={onClick} disabled={disabled}>
      <span>
        <span className="glyph">{glyph}</span>
        {label}
      </span>
    </button>
  )
}
