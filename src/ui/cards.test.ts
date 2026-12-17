import { describe, expect, it } from 'vitest'
import { CURRICULUM } from '../core/content'
import type { Probe } from '../core/types'
import { _setState, emptyState, getState } from '../state/store'
import { contentItems } from '../core/content'
import { newCard, schedule } from '../core/srs'
import { cardProbe, isCard, probeOf, withCards } from './cards'

const P = (id: string) => ({ id }) as Probe

describe('word cards in practice rounds', () => {
  it('spreads cards through the round, one after every two questions, extras at the end', () => {
    const out = withCards([P('a'), P('b'), P('c'), P('d')], [P('x'), P('y'), P('z')])
    expect(out.map((p) => p.id)).toEqual(['a', 'b', 'x', 'c', 'd', 'y', 'z'])
    expect(withCards([P('a')], []).map((p) => p.id)).toEqual(['a'])
  })

  it('turns a card into a question both ways, and finds it again by its queue id', () => {
    const items = contentItems()
    const id = Object.keys(items).find((k) => items[k].kind === 'word')!
    const s = emptyState()
    s.items = items
    for (const d of ['recognize', 'produce'] as const) s.cards[`${id}:${d}`] = schedule(newCard(id, d), 3, Date.now(), () => 0.5)
    _setState(s)
    const produce = cardProbe(`${id}:produce`)!
    expect(isCard(produce)).toBe(true)
    expect(produce.prompt).toContain(items[id].en)
    expect(produce.expected[0]).toBe(items[id].rom)
    const recognize = cardProbe(`${id}:recognize`)!
    expect(recognize.givenRom).toBe(items[id].rom)
    expect(probeOf(produce.id)?.id).toBe(produce.id)
    // Curriculum prompts still resolve as themselves.
    const pid = Object.keys(CURRICULUM.probes)[0]
    expect(probeOf(pid)).toBe(CURRICULUM.probes[pid])
    expect(isCard(probeOf(pid))).toBe(false)
    expect(getState().cards[`${id}:produce`]).toBeDefined()
  })
})
