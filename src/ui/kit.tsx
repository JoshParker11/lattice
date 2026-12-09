import { useState, type ReactNode } from 'react'
import { scriptFor } from '../core/content'
import { say } from '../io/audio'
import { useStore } from '../state/store'

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="radiogroup">
      {options.map(([v, label]) => (
        <button key={String(v)} className={v === value ? 'on' : ''} onClick={() => onChange(v)} role="radio" aria-checked={v === value}>
          {label}
        </button>
      ))}
    </div>
  )
}

/** Telugu shown the learner's way: script and/or romanization, with a play button. */
export function Te({ rom, te, big, play = true }: { rom: string; te?: string; big?: boolean; play?: boolean }) {
  const showScript = useStore((s) => s.settings.showScript)
  const script = te || scriptFor(rom)
  return (
    <span className={`te-pair ${big ? 'big' : ''}`}>
      {play && <SayButton text={script} />}
      <span className="stack" style={{ gap: 0 }}>
        <b className="r">{rom}</b>
        {showScript && <span className="te t">{script}</span>}
      </span>
    </span>
  )
}

export function SayButton({ text, label }: { text: string; label?: string }) {
  const [on, setOn] = useState(false)
  return (
    <button
      className={`say ${on ? 'on' : ''}`}
      aria-label={label ?? 'Play'}
      title="Play"
      onClick={(e) => {
        e.stopPropagation()
        setOn(true)
        void say(text).finally(() => setOn(false))
      }}
    >
      ▶{label ? ` ${label}` : ''}
    </button>
  )
}

export function Bar({ value, max, tone = 'accent' }: { value: number; max: number; tone?: 'accent' | 'good' | 'warn' }) {
  return (
    <div className="progress" aria-label={`${value} of ${max}`}>
      <div style={{ width: `${max ? Math.min(100, (100 * value) / max) : 0}%`, background: `var(--${tone})` }} />
    </div>
  )
}

export function Stat({ n, label, delta, hint }: { n: number | string; label: string; delta?: number; hint?: string }) {
  return (
    <div className="stat" title={hint}>
      <b>{n}</b>
      <span>{label}</span>
      {delta !== undefined && delta > 0 && <span className="good small">+{delta} this week</span>}
    </div>
  )
}

export function Card({ children, className = '', ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`card ${className}`} {...rest}>
      {children}
    </div>
  )
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="card flash">
      <h2>{title}</h2>
      {children}
    </div>
  )
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
