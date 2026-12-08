// The Known-words picture: a vine climbing a lattice. Each Known word is a leaf; words that are
// anchored (7+ days, on their way to Known) are buds just ahead of the tip. The vine runs from
// the last milestone to the next; every milestone passed is a flower on the left. Leaves you
// haven't seen yet grow in when the page opens.

import { useEffect, useMemo, useState } from 'react'
import { MILESTONES } from '../lib/daily'

const W = 600
const H = 120
const X0 = 96
const X1 = W - 16
const SEEN_KEY = 'lattice.vine.seen'
/** Most leaves drawn on one stretch of vine; past that, each leaf stands for several words. */
const MAX_LEAVES = 90

const vineY = (x: number) => H / 2 + 24 * Math.sin((x - X0) / 52) + 8 * Math.sin((x - X0) / 17)

function vinePath(toX: number) {
  let d = `M ${X0} ${vineY(X0).toFixed(1)}`
  for (let x = X0 + 4; x <= toX; x += 4) d += ` L ${x} ${vineY(x).toFixed(1)}`
  return d
}

/** Deterministic jitter so leaves don't move between renders. */
const jit = (i: number, k: number) => {
  const v = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453
  return v - Math.floor(v)
}

function Leaf({ i, x, size, grow, delay }: { i: number; x: number; size: number; grow: boolean; delay: number }) {
  const up = i % 2 === 0
  const y = vineY(x)
  const len = size * (0.8 + jit(i, 1) * 0.4)
  const angle = (up ? -50 : 50) + (jit(i, 2) - 0.5) * 40
  return (
    <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(0)})`}>
      <g className={grow ? 'leaf grow' : 'leaf'} style={grow ? { animationDelay: `${delay}ms` } : undefined}>
        <path d={`M0 0 Q ${len / 2} ${-len / 3} ${len} 0 Q ${len / 2} ${len / 3} 0 0 Z`} />
      </g>
    </g>
  )
}

function Flower({ x, y, label }: { x: number; y: number; label: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      {[0, 72, 144, 216, 288].map((a) => (
        <ellipse key={a} className="petal" rx="3.2" ry="5.5" transform={`rotate(${a}) translate(0 -5)`} />
      ))}
      <circle className="flower-eye" r="2.6" />
      <text className="flower-label" x="12" y="3.5">
        {label}
      </text>
    </g>
  )
}

export default function Vine({ known, anchored }: { known: number; anchored: number }) {
  const prev = [...MILESTONES].reverse().find((m) => m <= known) ?? 0
  const next = MILESTONES.find((m) => m > known) ?? known + 1000
  const passed = MILESTONES.filter((m) => m <= known)
  const span = next - prev
  const per = Math.max(1, Math.ceil(span / MAX_LEAVES))
  const tipX = X0 + (X1 - X0) * Math.min(1, (known - prev) / span)

  const [seen] = useState(() => {
    const v = Number(localStorage.getItem(SEEN_KEY))
    return Number.isFinite(v) ? v : known
  })
  useEffect(() => {
    localStorage.setItem(SEEN_KEY, String(known))
  }, [known])

  const leaves = useMemo(() => {
    const n = Math.floor((known - prev) / per)
    const step = (X1 - X0) / Math.max(1, span / per)
    return { size: Math.max(8, Math.min(18, step * 1.6)), list: Array.from({ length: n }, (_, i) => ({ i, x: X0 + step * (i + 0.7), word: prev + (i + 1) * per })) }
  }, [known, prev, per, span])

  const budCount = Math.min(Math.ceil(anchored / per), 24)
  const buds = Array.from({ length: budCount }, (_, i) => {
    const x = Math.min(X1, tipX + 6 + i * 5.5)
    return { i, x, y: vineY(x) + (i % 2 ? 5 : -5) }
  })

  const fresh = leaves.list.filter((l) => l.word > seen)
  const lattice = []
  for (let x = -H; x < W; x += 20) {
    lattice.push(<line key={`a${x}`} x1={x} y1={H} x2={x + H} y2={0} />)
    lattice.push(<line key={`b${x}`} x1={x} y1={0} x2={x + H} y2={H} />)
  }

  return (
    <svg className="vine" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${known} known words. ${anchored} more anchored. Next milestone ${next}.`}>
      <defs>
        <linearGradient id="vine-fade" x1="0" x2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.9" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0.4" />
        </linearGradient>
        <clipPath id="vine-panel">
          <rect x={X0 - 8} y="4" width={W - X0} height={H - 8} rx="10" />
        </clipPath>
      </defs>
      <g className="trellis" clipPath="url(#vine-panel)">
        {lattice}
      </g>
      <g className="sway">
        <path className="stem ghost" d={vinePath(X1)} />
        {known > prev && <path className="stem" d={vinePath(tipX)} pathLength={1} />}
        {buds.map((b) => (
          <circle key={b.i} className="bud" cx={b.x} cy={b.y} r="2.2" />
        ))}
        {leaves.list.map((l) => {
          const k = fresh.indexOf(l)
          return <Leaf key={l.i} i={l.i} x={l.x} size={leaves.size} grow={k >= 0} delay={300 + k * 90} />
        })}
        <circle className="tip" cx={tipX} cy={vineY(tipX)} r="3" />
      </g>
      <g>
        {passed.length === 0 ? (
          <text className="flower-label" x="4" y={H / 2 + 4}>
            first flower at {next}
          </text>
        ) : (
          passed.slice(-3).map((m, i, arr) => <Flower key={m} x={16} y={H / 2 + (i - (arr.length - 1) / 2) * 32} label={m} />)
        )}
      </g>
    </svg>
  )
}
