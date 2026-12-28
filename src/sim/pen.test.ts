// Pen tests (plan Step 9): population/slots, buySlots, trough, pen drops (soft-lock), retire, determinism.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { essenceOf } from './creatures.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { applyLayout } from './layout.ts'
import type { LayoutCreature } from './layout.ts'
import { freeSlots, populationOf } from './pen.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, GameState } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    spores: { id: 'spores', name: 'Spores' },
    ingot: { id: 'ingot', name: 'Ingot' },
  },
  itemOrder: ['coal', 'ore', 'spores', 'ingot'],
  species: {
    mole: {
      id: 'mole', name: 'Mole', planet: 'ember', role: 'harvester', diet: 'coal', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['coal', 'ore'],
    },
    beetle: {
      id: 'beetle', name: 'Beetle', planet: 'ember', role: 'processor', diet: 'coal', bait: 'ore',
      feedBaseTenths: 15, recipes: ['smelt'], penDrops: [],
    },
    grub: {
      id: 'grub', name: 'Grub', planet: 'mire', role: 'harvester', diet: 'spores', bait: 'coal',
      feedBaseTenths: 10, recipes: [], penDrops: ['spores'],
    },
  },
  recipes: { smelt: { id: 'smelt', name: 'Smelt', inputs: { ore: 2 }, output: 'ingot', baseTicks: 80 } },
  harvestTicks: 60,
  planets: {
    ember: {
      id: 'ember', name: 'Ember', width: 12, height: 8,
      deposits: [{ x: 1, y: 2, item: 'coal' }],
      slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: true,
    },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: {
      id: 'mire', name: 'Mire', width: 12, height: 8,
      deposits: [{ x: 1, y: 1, item: 'spores' }],
      slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: true,
    },
  },
  tuning: {
    hunger: {
      feedMaxUnits: 120000, wellFedAboveUnits: 60000, wellFedPct: 120, hungryPct: 50,
      cycleSpeedBase: 9, yieldBonusPctPerPoint: 5,
    },
    traits: { min: 1, max: 10, wildSpeed: [1, 4], wildYield: [1, 4], wildAppetite: [4, 7] },
    harness: { outputPct: [100, 150], inputBatches: [2, 4], harvesterOutputCap: 2 },
    pen: { slotBuyAmount: 2, slotBuyCosts: [10, 20, 40], troughCap: 10, penDropTicks: 200, essenceAppetiteBase: 11 },
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    shield: { startPoints: 100, lockdownWorkPct: 50 },
  } as unknown as Defs['tuning'],
}

type Spec = Partial<LayoutCreature>

function world(creatures: Spec[], stock: Record<string, number> = {}, commands: Command[] = []): GameState {
  const out = applyLayout(createGame(DEFS, 's'), DEFS, commands, {
    stock: { ember: stock },
    creatures: creatures.map((c) => ({
      species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, ...c,
    })),
  })
  expect(out.rejected).toEqual([])
  return out.state
}

const rejectReason = (s: GameState, cmd: Command): string => {
  const r = applyCommand(s, DEFS, cmd)
  expect(r.result.ok).toBe(false)
  expect(r.state).toBe(s)
  return r.result.ok ? '' : r.result.reason
}

describe('population and slots', () => {
  it('counts penned, rigged and eggs; free slots never go negative', () => {
    const s = world(
      [{}, {}],
      {},
      [{ type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 2, dir: 1 }],
    )
    const rigged = applyCommand(s, DEFS, { type: 'rig', creatureId: s.creatures[0].id, x: 1, y: 2 }).state
    expect(populationOf(rigged, 'ember')).toBe(2)
    expect(freeSlots(rigged, 'ember')).toBe(2)
    const withEgg = structuredClone(rigged)
    withEgg.planets.ember.eggs.push({ id: 99, species: 'mole', traits: { speed: 1, yield: 1, appetite: 1 }, hatchTick: 900 })
    expect(populationOf(withEgg, 'ember')).toBe(3)
    expect(populationOf(withEgg, 'mire')).toBe(0)
    withEgg.planets.ember.slots = 1
    expect(freeSlots(withEgg, 'ember')).toBe(0)
  })
})

describe('buySlots', () => {
  it('costs 10, 20, 40 ingots, adds 2 slots each and rejects a 4th', () => {
    let s = world([], { ingot: 100 })
    for (const [slots, left] of [[6, 90], [8, 70], [10, 30]]) {
      const r = applyCommand(s, DEFS, { type: 'buySlots', planet: 'ember' })
      expect(r.result.ok).toBe(true)
      s = r.state
      expect(s.planets.ember.slots).toBe(slots)
      expect(s.planets.ember.stock.ingot).toBe(left)
    }
    expect(s.planets.ember.slotBuys).toBe(3)
    expect(rejectReason(s, { type: 'buySlots', planet: 'ember' })).toBe('no more slots to buy')
  })

  it('rejects when the planet lacks ingots and leaves the state alone', () => {
    const s = world([], { ingot: 9 })
    expect(rejectReason(s, { type: 'buySlots', planet: 'ember' })).toBe('need 10 ingot')
  })
})

describe('trough', () => {
  it('feeds penned creatures but never rigged ones', () => {
    const s0 = world(
      [{ feed: 0, appetite: 1 }, { feed: 0, appetite: 1 }],
      { coal: 10 },
      [{ type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 2, dir: 1 }],
    )
    const s = applyCommand(s0, DEFS, { type: 'rig', creatureId: s0.creatures[0].id, x: 1, y: 2 }).state
    const after = runTicks(s, DEFS, 5)
    expect(after.creatures[0].feed).toBe(0)
    expect(after.creatures[1].feed).toBeGreaterThan(0)
    // Refilled to the cap from stock (10); the penned creature ate 4 items to fill its meter.
    expect(after.planets.ember.trough).toBe(6)
    expect(after.planets.ember.stock.coal).toBe(0)
  })

  it('only eats when a whole item fits', () => {
    const s = world([{ feed: 120000 - 30000 + 1000 }], { coal: 5 })
    const after = runTicks(s, DEFS, 1)
    expect(after.creatures[0].feed).toBeGreaterThan(120000 - 30000 + 1000 - 100)
    expect(after.creatures[0].feed).toBeLessThan(120000 - 30000 + 1000)
    const room = world([{ feed: 120000 - 30000 - 10 }], { coal: 5 })
    expect(runTicks(room, DEFS, 1).creatures[0].feed).toBe(120000 - 10 - 10)
  })

  it('does not pull stock when nothing is penned', () => {
    const s = world([], { coal: 7 })
    const after = runTicks(s, DEFS, 3)
    expect(after.planets.ember.stock.coal).toBe(7)
    expect(after.planets.ember.trough).toBe(0)
  })
})

describe('pen drops', () => {
  it('soft-lock: dormant penned mole with 0 coal drops coal after 200 ticks, then the trough revives it', () => {
    const s = world([{ feed: 0 }], {})
    const early = runTicks(s, DEFS, 199)
    expect(early.planets.ember.stock.coal ?? 0).toBe(0)
    expect(early.creatures[0].feed).toBe(0)
    const dropped = runTicks(s, DEFS, 200)
    expect(dropped.planets.ember.stock.coal).toBeGreaterThan(0)
    const revived = runTicks(dropped, DEFS, 5)
    expect(revived.creatures[0].feed).toBeGreaterThan(0)
  })

  it('alternates coal and ore, one item per 200 ticks', () => {
    // Full meter: dropped coal is pulled into the trough, so count stock plus trough.
    const full = world([{}], {})
    const after = runTicks(full, DEFS, 400)
    expect((after.planets.ember.stock.coal ?? 0) + after.planets.ember.trough).toBe(1)
    expect(after.planets.ember.stock.ore).toBe(1)
    expect(after.creatures[0].dropIndex).toBe(0)
  })

  it('processors and rigged creatures drop nothing', () => {
    const beetle = world([{ species: 'beetle', feed: 120000 }], {})
    const a = runTicks(beetle, DEFS, 400)
    expect(a.planets.ember.stock.coal ?? 0).toBe(0)
    expect(a.planets.ember.stock.ore ?? 0).toBe(0)
    const s0 = world([{}], {}, [{ type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 2, dir: 1 }])
    const s = applyCommand(s0, DEFS, { type: 'rig', creatureId: s0.creatures[0].id, x: 1, y: 2 }).state
    const b = runTicks(s, DEFS, 400)
    expect(b.creatures[0].dropProgress).toBe(0)
  })
})

describe('retire', () => {
  it('a 2/2/6 creature gives 9 essence and is removed', () => {
    const s = world([{ speed: 2, yield: 2, appetite: 6 }])
    expect(essenceOf(s.creatures[0], DEFS)).toBe(9)
    const r = applyCommand(s, DEFS, { type: 'retire', creatureId: s.creatures[0].id })
    expect(r.result.ok).toBe(true)
    expect(r.state.essence).toBe(9)
    expect(r.state.creatures).toHaveLength(0)
    expect(r.state.events.some((e) => e.type === 'retired')).toBe(true)
    expect(s.creatures).toHaveLength(1)
  })

  it('rejects a rigged or unknown creature', () => {
    const s0 = world([{}], {}, [{ type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 2, dir: 1 }])
    const s = applyCommand(s0, DEFS, { type: 'rig', creatureId: s0.creatures[0].id, x: 1, y: 2 }).state
    expect(rejectReason(s, { type: 'retire', creatureId: s.creatures[0].id })).toBe('creature is rigged')
    expect(rejectReason(s, { type: 'retire', creatureId: 999 })).toBe('no such creature')
  })
})

describe('determinism', () => {
  it('same seed and commands give the same hash', () => {
    const run = () => runTicks(world([{ feed: 0 }, { species: 'beetle' }], { coal: 3 }), DEFS, 650)
    expect(stateHash(run())).toBe(stateHash(run()))
  })
})
