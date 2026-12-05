import { describe, expect, it } from 'vitest'
import { islandWorld, layoutTiles, TREES_PER_TILE } from './layout.js'

const trees = (n: number) => Array.from({ length: n }, (_, i) => ({ key: `set::${i}` }))
const lesson = (n: number, seed = 4242) => ({ id: 'set', kind: 'lesson', seed, radius: Math.min(10, 6 + Math.ceil(n / 12)), trees: trees(n), awake: 20, napping: 3, known: 0 })

describe('island layout', () => {
  it('places every tree of a lesson, six to an orchard, and raises every land cell', () => {
    for (const seed of [1, 7, 13, 99, 4242, 31337]) {
      const model = lesson(24, seed)
      const world = islandWorld(model)
      const tiles = layoutTiles(world, model)
      const orchards = tiles.filter((t) => t.kind === 'orchard')
      expect(orchards).toHaveLength(24 / TREES_PER_TILE)
      expect(orchards.flatMap((t) => t.treeKeys)).toEqual(model.trees.map((t) => t.key))
      expect(tiles).toHaveLength(world.cells.size)
      for (const kind of ['harbour', 'market', 'millground', 'town']) expect(tiles.some((t) => t.kind === kind)).toBe(true)
    }
  })

  it('gives home the totem square and no lumber camp or market', () => {
    const model = { id: 'home', kind: 'home', seed: 77, radius: 6, trees: [], awake: 0, napping: 0, known: 120 }
    const tiles = layoutTiles(islandWorld(model), model)
    expect(tiles.filter((t) => t.kind === 'square')).toHaveLength(7)
    expect(tiles.some((t) => t.kind === 'millground' || t.kind === 'market' || t.kind === 'orchard')).toBe(false)
    expect(tiles.filter((t) => t.kind === 'town').length).toBe(3)
  })

  it('is the same island every time for the same seed', () => {
    const a = layoutTiles(islandWorld(lesson(10)), lesson(10))
    const b = layoutTiles(islandWorld(lesson(10)), lesson(10))
    expect(a.map((t) => `${t.q},${t.r},${t.kind}`)).toEqual(b.map((t) => `${t.q},${t.r},${t.kind}`))
  })
})
