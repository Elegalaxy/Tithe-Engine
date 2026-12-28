// createGame: determinism, seed sensitivity, and that the input defs are never mutated.
// Sim tests may not import content, so this file builds a tiny Defs fixture.

import { describe, expect, it } from 'vitest'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { SHIELD_UNITS_PER_POINT } from './constants.ts'
import type { Defs } from './types.ts'

function makeDefs(): Defs {
  return {
    buildings: {} as Defs['buildings'],
    items: {
      coal: { id: 'coal', name: 'Coal' },
      ore: { id: 'ore', name: 'Ore' },
      ingot: { id: 'ingot', name: 'Ingot' },
      cloth: { id: 'cloth', name: 'Cloth' },
    },
    itemOrder: ['coal', 'ore', 'ingot', 'cloth'],
    species: {},
    recipes: {},
    harvestTicks: 60,
    planets: {
      ember: {
        id: 'ember',
        name: 'Ember',
        width: 12,
        height: 8,
        deposits: [{ x: 1, y: 1, item: 'coal' }],
        slots: 8,
        freeTraps: 2,
        trapTiles: [
          { x: 2, y: 0 },
          { x: 3, y: 0 },
        ],
        startStock: { coal: 12, ore: 6 },
        startsUnlocked: true,
      },
      rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
      mire: {
        id: 'mire',
        name: 'Mire',
        width: 12,
        height: 8,
        deposits: [],
        slots: 6,
        freeTraps: 1,
        trapTiles: [{ x: 2, y: 0 }],
        startStock: {},
        startsUnlocked: false,
      },
    },
    tuning: {
      ship: { defaultManifest: { ember: { coal: 10, ingot: 8 }, mire: { cloth: 40 }, rime: {} } },
      shield: { startPoints: 100 },
    } as unknown as Defs['tuning'],
  }
}

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const v of Object.values(value)) deepFreeze(v)
  }
  return value
}

describe('createGame', () => {
  it('same seed gives the same stateHash', () => {
    const defs = makeDefs()
    expect(stateHash(createGame(defs, 'a'))).toBe(stateHash(createGame(makeDefs(), 'a')))
  })

  it('different seeds give different rng states and hashes', () => {
    const defs = makeDefs()
    const a = createGame(defs, 'a')
    const b = createGame(defs, 'b')
    expect(a.rng).not.toEqual(b.rng)
    expect(stateHash(a)).not.toBe(stateHash(b))
  })

  it('builds the documented start state', () => {
    const s = createGame(makeDefs(), 'x')
    expect(s.shield.units).toBe(100 * SHIELD_UNITS_PER_POINT)
    expect(s.essence).toBe(0)
    expect(s.ship).toMatchObject({ repaired: false, at: 'ember', trips: 0 })
    expect(s.ship.manifest).toEqual({ ember: { coal: 10, ingot: 8 }, mire: { cloth: 40 }, rime: {} })
    expect(s.tribute).toEqual({ tier: 1, given: {} })
    expect(s.events).toEqual([])
    expect(s.milestones).toEqual({})
    expect(s.planets.ember.unlocked).toBe(true)
    expect(s.planets.mire.unlocked).toBe(false)
    expect(s.planets.ember.tiles).toHaveLength(96)
    expect(s.planets.ember.buildings.map((b) => [b.id, b.kind, b.x, b.y])).toEqual([[1, 'trap', 2, 0], [2, 'trap', 3, 0]])
    expect(s.planets.mire.buildings.map((b) => [b.id, b.kind, b.x, b.y])).toEqual([[3, 'trap', 2, 0]])
    expect(s.planets.ember.tiles[2]).toBe(1)
    expect(s.planets.mire.tiles[2]).toBe(3)
    expect(s.nextId).toBe(4)
    expect(s.planets.ember.stock).toEqual({ coal: 12, ore: 6 })
    expect(s.planets.mire.stock).toEqual({})
  })

  it('never mutates or aliases its input', () => {
    const defs = deepFreeze(makeDefs())
    const before = JSON.stringify(defs)
    const s = createGame(defs, 'frozen')
    expect(JSON.stringify(defs)).toBe(before)
    s.planets.ember.stock.coal = 0
    s.planets.ember.deposits[0].x = 9
    s.ship.manifest.ember.coal = 1
    expect(JSON.stringify(defs)).toBe(before)
  })
})
