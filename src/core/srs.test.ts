import { describe, expect, it } from 'vitest'
import { newCard, schedule } from './srs'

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
})
