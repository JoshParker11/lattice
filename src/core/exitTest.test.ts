import { describe, expect, it } from 'vitest'
import poolJson from '../../content/curriculum/te/exit-test.json'
import { CURRICULUM } from './content'
import { buildExitTest, type ExitPool, scoreExit, SECTIONS, summarize } from './exitTest'

const pool = poolJson as unknown as ExitPool

describe('baseline exit test', () => {
  it('fills every timed section, each structure at least once in the sentences', () => {
    const items = buildExitTest(pool, 'seed-a')
    for (const s of SECTIONS) expect(items.filter((x) => x.section === s.id).length).toBe(s.count)
    const labels = new Set(pool.sentences.map((s) => s.label))
    const tested = new Set(items.filter((x) => x.section === 'sentences').map((x) => x.label))
    expect(tested.size).toBe(Math.min(labels.size, SECTIONS.find((s) => s.id === 'sentences')!.count))
    expect(new Set(items.map((x) => x.id)).size).toBe(items.length)
  })

  it('a retake avoids the items of earlier tests while the pool allows', () => {
    const first = buildExitTest(pool, 'seed-a')
    const again = buildExitTest(pool, 'seed-b', new Set(first.map((x) => x.id)))
    const repeats = (section: string) => again.filter((x) => x.section === section && first.some((y) => y.id === x.id)).length
    expect(repeats('verbs')).toBe(0)
    expect(repeats('say')).toBe(0)
  })

  it('forgives spelling but not a different form, and counts speed', () => {
    const item = buildExitTest(pool, 'seed-a').find((x) => x.section === 'verbs' && x.expected?.[0] === 'vellaanu') ?? {
      id: 'v:test', section: 'verbs' as const, prompt: '“I went”', expected: ['vellaanu'], check: { verb: 'vellaanu', required: [], optional: [] }, label: 'I · past · go',
    }
    expect(scoreExit(item, 'velaanu', 2000, CURRICULUM).right).toBe(true)
    expect(scoreExit(item, 'vellanu', 2000, CURRICULUM).right).toBe(false)
    const [verbs] = summarize([
      { id: 'a', section: 'verbs', label: 'x', given: 'vellaanu', right: true, ms: 2000 },
      { id: 'b', section: 'verbs', label: 'y', given: 'vellaanu', right: true, ms: 9000 },
    ])
    expect([verbs.right, verbs.fast, verbs.slow.length]).toEqual([2, 1, 1])
  })
})
