import { describe, expect, it } from 'vitest'
import { insertSpaced, newCard, orderQueue, schedule, SIBLING_GAP } from './srs'

const DAY = 86_400_000
const T0 = Date.parse('2026-12-09T18:00:00Z')
const started = () => ({ ...newCard('w', 'recognize'), state: 'learning' as const, due: new Date(T0).toISOString() })
const daysOut = (c: { due: string }, at: number) => (Date.parse(c.due) - at) / DAY

describe('flashcard scheduling', () => {
  it("Easy on a card's very first showing brings it back tomorrow, not in 4 days", () => {
    const c = schedule(started(), 4, T0)
    expect(c.state).toBe('review')
    expect(c.interval).toBe(1)
    expect(daysOut(c, T0)).toBe(1)
  })

  it('Easy after the first showing still jumps ahead as before', () => {
    const once = schedule(started(), 3, T0) // Good: next learning step, minutes later
    expect(once.state).toBe('learning')
    const c = schedule(once, 4, T0 + 5 * 60_000)
    expect(c.interval).toBe(4)
  })

  it('a new card needs two correct recalls on its first day, the second about 10 minutes later', () => {
    const once = schedule(started(), 3, T0)
    expect(once.state).toBe('learning')
    expect((Date.parse(once.due) - T0) / 60_000).toBe(10)
    const twice = schedule(once, 3, T0 + 10 * 60_000)
    expect(twice.state).toBe('review')
    expect(daysOut(twice, T0 + 10 * 60_000)).toBe(1)
  })
})

describe('a learning card from the older three-step schedule', () => {
  it('still schedules every grade (its step is past the new last step)', () => {
    const c = { ...started(), state: 'learning' as const, step: 2, reps: 2 }
    for (const g of [1, 2, 3, 4] as const) expect(Number.isNaN(Date.parse(schedule(c, g, T0).due)), `grade ${g}`).toBe(false)
    expect(schedule(c, 3, T0).state).toBe('review')
  })
})

describe('review order', () => {
  const pairs = (n: number) => Array.from({ length: n }, (_, i) => [`w${i}:recognize`, `w${i}:produce`]).flat()
  const gaps = (q: string[]) => [...new Set(q.map((id) => id.split(':')[0]))].map((w) => Math.abs(q.indexOf(`${w}:recognize`) - q.indexOf(`${w}:produce`)))

  it("shuffles, and keeps a word's two sides apart", () => {
    for (const seed of ['a', 'b', 'c', 'd', 'e']) {
      const q = orderQueue(pairs(12), seed)
      expect(new Set(q)).toEqual(new Set(pairs(12)))
      expect(Math.min(...gaps(q)), seed).toBeGreaterThanOrEqual(SIBLING_GAP)
    }
    // With single cards in the mix too.
    const mixed = [...pairs(6), ...Array.from({ length: 10 }, (_, i) => `s${i}:recognize`)]
    const pairGaps = (q: string[]) => Array.from({ length: 6 }, (_, i) => Math.abs(q.indexOf(`w${i}:recognize`) - q.indexOf(`w${i}:produce`)))
    for (const seed of ['f', 'g']) expect(Math.min(...pairGaps(orderQueue(mixed, seed))), seed).toBeGreaterThanOrEqual(SIBLING_GAP)
  })

  it('is the same for the same seed, so a reload keeps the order', () => {
    expect(orderQueue(pairs(12), 'x')).toEqual(orderQueue(pairs(12), 'x'))
    expect(orderQueue(pairs(12), 'x')).not.toEqual(orderQueue(pairs(12), 'y'))
  })

  it('a short queue still separates the sides as far as it can (half its length)', () => {
    for (const n of [3, 6]) for (const seed of ['z', 'q']) expect(Math.min(...gaps(orderQueue(pairs(n), seed))), `${n} ${seed}`).toBe(n)
  })

  it('a card answered again goes back in away from its other side', () => {
    const rest = ['a:produce', ...Array.from({ length: 14 }, (_, i) => `x${i}:recognize`)]
    const out = insertSpaced(rest, 'a:recognize', 2)
    expect(out.indexOf('a:recognize') - out.indexOf('a:produce')).toBeGreaterThan(SIBLING_GAP)
    expect(out).toHaveLength(rest.length + 1)
  })
})
