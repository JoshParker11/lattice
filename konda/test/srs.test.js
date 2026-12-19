import assert from 'node:assert/strict'
import { test } from 'node:test'
import { AGAIN, DAY, EASY, GOOD, HARD, MIN, answer, dayStart, intervalDays, newCard, preview, retrievability } from '../src/srs.js'

const T0 = new Date(2026, 11, 17, 9, 0).getTime()

test('interval at 90% retention equals stability (FSRS definition)', () => {
  assert.ok(Math.abs(intervalDays(10, 0.9) - 10) < 1e-9)
  assert.ok(Math.abs(retrievability(10, 10) - 0.9) < 1e-9)
})

test('new card walks the 1 and 10 minute steps, then graduates to a day', () => {
  let c = newCard('x|r', 'x', 'r', T0)
  c = answer(c, AGAIN, T0).card
  assert.equal(c.state, 'learning')
  assert.equal(c.due, T0 + MIN)
  c = answer(c, GOOD, T0 + MIN).card
  assert.equal(c.due, T0 + MIN + 10 * MIN)
  c = answer(c, GOOD, T0 + 11 * MIN).card
  assert.equal(c.state, 'review')
  assert.equal(c.ivl, 1, 'first review is tomorrow')
  assert.equal(c.due, dayStart(T0) + c.ivl * DAY)
})

test('Good on a new card goes straight to the 10 minute step; Easy graduates', () => {
  const g = answer(newCard('a|r', 'a', 'r', T0), GOOD, T0).card
  assert.equal(g.step, 1)
  assert.equal(g.due, T0 + 10 * MIN)
  const e = answer(newCard('b|r', 'b', 'r', T0), EASY, T0).card
  assert.equal(e.state, 'review')
  assert.ok(e.ivl >= 2)
})

test('successful reviews grow the interval; a lapse relearns at 10 minutes with lower stability', () => {
  let c = answer(newCard('w|r', 'w', 'r', T0), EASY, T0).card
  const firstIvl = c.ivl
  let now = c.due + 9 * 3600_000
  c = answer(c, GOOD, now).card
  assert.ok(c.ivl > firstIvl, `${c.ivl} > ${firstIvl}`)
  const S = c.S
  now = c.due + 9 * 3600_000
  const lapse = answer(c, AGAIN, now).card
  assert.equal(lapse.state, 'relearning')
  assert.equal(lapse.due, now + 10 * MIN)
  assert.ok(lapse.S < S)
  assert.equal(lapse.lapses, 1)
  const back = answer(lapse, GOOD, now + 10 * MIN).card
  assert.equal(back.state, 'review')
})

test('review buttons are ordered: hard ≤ good < easy', () => {
  let c = answer(newCard('o|r', 'o', 'r', T0), EASY, T0).card
  for (let k = 0; k < 3; k++) c = answer(c, GOOD, c.due + 3600_000).card
  const now = c.due + 3600_000
  const p = preview(c, now)
  const d = (s) => Number(s.replace('d', ''))
  assert.ok(d(p[HARD]) <= d(p[GOOD]) && d(p[GOOD]) < d(p[EASY]), JSON.stringify(p))
  assert.match(p[AGAIN], /m$/)
})
