import { describe, expect, it } from 'vitest'
import { canPlace } from '../sim/grid.ts'
import { createGame } from '../sim/game.ts'
import { DEFS } from './index.ts'
import { EMBER_COAL_GUIDE, missingGuideTiles } from './guides.ts'
import type { GameState } from '../sim/types.ts'

const fresh = (): GameState => createGame(DEFS, 'guide')
const put = (s: GameState, kind: string, x: number, y: number, dir = 1, extra: object = {}): void => {
  const p = s.planets.ember
  const id = 100 + p.buildings.length
  p.buildings.push({ id, kind, x, y, dir, status: 'idle', ...extra } as never)
  p.tiles[y * p.size.width + x] = id
}
const harness = { tier: 1, creatureId: null, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false }

describe('missingGuideTiles', () => {
  it('lists the whole default line on a fresh Ember, every tile buildable', () => {
    const s = fresh()
    const tiles = missingGuideTiles(s.planets.ember)
    expect(tiles).toEqual([...EMBER_COAL_GUIDE])
    expect(tiles.map((t) => `${t.kind}@${t.x},${t.y}`)).toEqual(['harness@1,2', 'belt@2,2', 'belt@3,2', 'belt@4,2', 'intake@5,2'])
    for (const t of tiles) expect(canPlace(s, DEFS, { type: 'place', planet: 'ember', kind: t.kind, x: t.x, y: t.y, dir: t.dir })).toBeNull()
  })

  it('puts the harness on a coal seam and everything else on open ground', () => {
    const p = fresh().planets.ember
    for (const t of EMBER_COAL_GUIDE) {
      const dep = p.deposits.find((d) => d.x === t.x && d.y === t.y)?.item ?? null
      expect(dep).toBe(t.kind === 'harness' ? 'coal' : null)
    }
  })

  it('drops the guide when any tile is taken by something else', () => {
    const s = fresh()
    put(s, 'splitter', 3, 2, 1, { buf: null, rr: 0 })
    expect(missingGuideTiles(s.planets.ember)).toEqual([])
  })

  it('is empty on Mire and when the only harness is not on coal', () => {
    const s = fresh()
    expect(missingGuideTiles(s.planets.mire)).toEqual([])
    put(s, 'harness', 1, 5, 1, harness)
    expect(missingGuideTiles(s.planets.ember)).toEqual([])
  })

  it('guides from the player\'s own coal harness: its front, belts, then the Intake', () => {
    const s = fresh()
    put(s, 'harness', 1, 1, 1, harness)
    const tiles = missingGuideTiles(s.planets.ember)
    expect(tiles.map((t) => `${t.kind}@${t.x},${t.y}`)).toEqual(['belt@2,1', 'belt@3,1', 'belt@4,1', 'intake@5,1'])
    expect(tiles.every((t) => t.dir === 1)).toBe(true)
    for (const t of tiles) expect(canPlace(s, DEFS, { type: 'place', planet: 'ember', kind: t.kind, x: t.x, y: t.y, dir: t.dir })).toBeNull()
  })

  it('only lists what is missing and ends at an existing Intake', () => {
    const s = fresh()
    put(s, 'harness', 1, 3, 1, harness)
    put(s, 'belt', 2, 3, 1, { slots: [null, null], stalled: false })
    expect(missingGuideTiles(s.planets.ember).map((t) => `${t.kind}@${t.x},${t.y}`)).toEqual(['belt@3,3', 'belt@4,3', 'intake@5,3'])
    put(s, 'intake', 4, 3, 1)
    expect(missingGuideTiles(s.planets.ember).map((t) => `${t.kind}@${t.x},${t.y}`)).toEqual(['belt@3,3'])
    put(s, 'belt', 3, 3, 1, { slots: [null, null], stalled: false })
    expect(missingGuideTiles(s.planets.ember)).toEqual([])
  })

  it('drops the guide for a harness facing off the grid or into another building', () => {
    const s = fresh()
    put(s, 'harness', 1, 2, 3, harness)
    expect(missingGuideTiles(s.planets.ember)).toEqual([])
    const t = fresh()
    put(t, 'harness', 1, 2, 1, harness)
    put(t, 'harness', 3, 2, 1, harness)
    expect(missingGuideTiles(t.planets.ember)).toEqual([])
  })
})
