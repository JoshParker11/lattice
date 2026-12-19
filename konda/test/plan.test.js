import assert from 'node:assert/strict'
import fs from 'node:fs'
import { test } from 'node:test'
import { compareRom, coverage, emptyState, forecast, fromSnapshot, grade, indexData, introFor, markKnown, meet, metSet, nextStep, novelty, readingSet, today, upcoming } from '../src/plan.js'
import { GOOD } from '../src/srs.js'

const data = indexData(JSON.parse(fs.readFileSync(new URL('../data/konda.json', import.meta.url), 'utf8')))
const apply = (st, ch) => {
  for (const m of ch.met ?? []) st.met.set(m.id, { ...st.met.get(m.id), ...m })
  for (const c of ch.cards ?? []) st.cards.set(c.id, c)
  if (ch.log) st.log.push(ch.log)
}
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

/** Simulate studying: every step taken, every card answered Good. */
function studyDay(st, start, rec) {
  let now = start
  const sess = { sinceNew: 99, recent: new Map(), rand }
  for (let k = 0; k < 4000; k++) {
    const step = nextStep(data, st, now, sess)
    if (step.type === 'done') return step
    if (step.type === 'wait') {
      now = step.until
      continue
    }
    if (step.type === 'meet') {
      const intro = introFor(data, st, step.item, now)
      rec.push({ item: step.item, newInMain: intro.mainNew })
      apply(st, meet(data, st, step.item, now))
      sess.sinceNew = 0
    } else {
      apply(st, grade(st, step.card, GOOD, now))
      sess.sinceNew++
      sess.recent.set(step.card.item, now)
      sess.last = step.card.id
    }
    now += 8000
  }
  throw new Error('day never finished')
}

test('data: every sentence item index is valid and the order meets each item in a one-new-thing sentence where it can', () => {
  for (const s of data.sentences) for (const i of s.w) assert.ok(data.items[i], `bad index ${i}`)
  const known = new Set()
  let alone = 0
  for (const [i, it] of data.items.entries()) {
    if (it.via) {
      known.add(i)
      continue
    }
    const ok = data.inSent[i].some((si) => novelty(data, si, known, i).length === 0)
    if (!ok) {
      assert.ok(it.alone, `${it.rom} has no one-new-thing sentence but isn't flagged`)
      alone++
    }
    known.add(i)
  }
  assert.ok(alone < 70, `${alone} items met without such a sentence`)
})

test('a week at 20 new words a day: budget kept, intros one-new-thing, English→Telugu cards follow', () => {
  const st = emptyState()
  const rec = []
  let start = new Date(2026, 11, 18, 8, 0).getTime()
  for (let d = 0; d < 7; d++) {
    const before = rec.length
    const end = studyDay(st, start, rec)
    const words = rec.slice(before).filter((r) => data.items[r.item].k === 'w').length
    assert.equal(words, 20, `day ${d}: ${words} new words`)
    assert.equal(end.left, 0)
    assert.equal(today(st, start).newWords, 20)
    start += 86_400_000
  }
  const bad = rec.filter((r) => r.newInMain > 0 && !data.items[r.item].alone)
  assert.deepEqual(bad.map((r) => data.items[r.item].rom), [])
  const prod = [...st.cards.values()].filter((c) => c.dir === 'p')
  assert.ok(prod.length >= 100, `${prod.length} production cards`)
  assert.ok(forecast(st, start, 14).reduce((a, b) => a + b, 0) > 0)
})

test('reading sets use only met items and avoid back-to-back overlaps when they can', () => {
  const st = emptyState()
  const first = upcoming(data, st, 120)
  apply(st, markKnown(data, st, first, Date.now()))
  const known = metSet(data, st)
  const set = readingSet(data, st, Date.now(), { n: 15, rand })
  assert.equal(set.length, 15)
  for (const si of set) assert.ok(data.sentences[si].w.every((x) => known.has(x)))
  assert.equal(new Set(set).size, 15)
})

test('grammar a word carries is met with it', () => {
  const i = data.via.findIndex((v) => v.length)
  const st = emptyState()
  const ch = meet(data, st, i, Date.now())
  assert.ok(ch.met.length >= 2)
  assert.equal(ch.cards.length, 1)
})

test('snapshot import maps known words and grammar', () => {
  const nenu = data.items.find((it) => it.rom === 'Nenu')
  const snap = { words: [{ te: nenu.te, stage: 'usable' }], wordForms: [{ headword: 'Vellatam', stage: 'usable' }], grammar: [{ label: 'I · now', stage: 'usable' }] }
  const got = fromSnapshot(data, snap).map((i) => data.items[i].rom)
  assert.ok(got.includes('Nenu') && got.includes('Vellatam') && got.includes('Now (progressive)'), got.join(', '))
})

test('coverage of the target video rises as words are met', () => {
  const st = emptyState()
  const c0 = coverage(data, st, Date.now())
  apply(st, markKnown(data, st, upcoming(data, st, 300), Date.now()))
  const c1 = coverage(data, st, Date.now())
  assert.ok(c1.met > c0.met && c0.met > 0.25 && c1.baseline > 0.45)
})

test('typed answers: exact, forgiven slips, real differences', () => {
  assert.equal(compareRom('Velthunnaanu', 'velthunnaanu.'), 'exact')
  assert.equal(compareRom('veltunnanu', 'Velthunnaanu'), 'close')
  assert.equal(compareRom('vellaanu', 'velthaanu'), 'wrong')
})
