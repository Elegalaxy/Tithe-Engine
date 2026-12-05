// Trap tests (plan Step 10): arming, catching, auto-repeat, full pen, determinism, setTrapBait, buyTrap.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { trapStatus } from './traps.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, GameState } from './types.ts'

const FREE = { ember: {}, mire: {} }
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
    moth: {
      id: 'moth', name: 'Moth', planet: 'mire', role: 'processor', diet: 'spores', bait: 'spores',
      feedBaseTenths: 15, recipes: [], penDrops: [],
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
      slots: 4, freeTraps: 2, startStock: {}, startsUnlocked: true,
    },
    mire: {
      id: 'mire', name: 'Mire', width: 12, height: 8,
      deposits: [{ x: 1, y: 1, item: 'spores' }],
      slots: 4, freeTraps: 2, startStock: {}, startsUnlocked: true,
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
    ship: { defaultManifest: { ember: {}, mire: {} } },
    trap: { catchTicks: 600, baitCost: 3, extraTrapCost: { ingot: 5 } },
    shield: { startPoints: 100, lockdownWorkPct: 50 },
  } as unknown as Defs['tuning'],
}


const bait = (planet: 'ember' | 'mire', trap: number, item: string | null): Command => ({
  type: 'setTrapBait', planet, trap, bait: item,
})

function fresh(stock: Record<string, number>, slots = 4): GameState {
  const s = createGame(DEFS, 'trap-seed')
  s.planets.ember.stock = { ...stock }
  s.planets.ember.slots = slots
  return s
}

const rejectReason = (s: GameState, cmd: Command): string => {
  const r = applyCommand(s, DEFS, cmd)
  expect(r.result.ok).toBe(false)
  expect(r.state).toBe(s)
  return r.result.ok ? '' : r.result.reason
}

describe('catching', () => {
  it('coal bait at tick 0 catches a mole at tick 600 with 9 coal left', () => {
    const s0 = applyCommand(fresh({ coal: 12 }), DEFS, bait('ember', 0, 'coal')).state
    const mid = runTicks(s0, DEFS, 599)
    expect(mid.creatures).toHaveLength(0)
    const events: string[] = []
    const s = runTicks(s0, DEFS, 600, (ev) => events.push(...ev.map((e) => e.type)))
    expect(s.creatures).toHaveLength(1)
    const c = s.creatures[0]
    expect(c.species).toBe('mole')
    expect(c.rig).toBeNull()
    expect(c.feed).toBe(DEFS.tuning.hunger.feedMaxUnits)
    expect(c.speed).toBeGreaterThanOrEqual(1)
    expect(c.speed).toBeLessThanOrEqual(4)
    expect(c.appetite).toBeGreaterThanOrEqual(4)
    expect(c.appetite).toBeLessThanOrEqual(7)
    expect(s.planets.ember.stock.coal).toBe(9)
    expect(events).toContain('caught')
    expect(events).toContain('milestone')
    expect(s.milestones.firstCatch).toBe(599)
  })

  it('ore bait catches a beetle; mire spores catch a moth and coal a grub', () => {
    let s = applyCommand(fresh({ ore: 3 }), DEFS, bait('ember', 0, 'ore')).state
    s = runTicks(s, DEFS, 600)
    expect(s.creatures.map((c) => c.species)).toEqual(['beetle'])
    let m = createGame(DEFS, 'm')
    m.planets.mire.stock = { spores: 3, coal: 3 }
    m = applyCommand(m, DEFS, bait('mire', 0, 'spores')).state
    m = applyCommand(m, DEFS, bait('mire', 1, 'coal')).state
    m = runTicks(m, DEFS, 600)
    expect(m.creatures.map((c) => c.species).sort()).toEqual(['grub', 'moth'])
  })

  it('auto-repeats while bait is in stock, then waits for bait', () => {
    // Ore bait (beetles eat coal, so the trough never touches the ore).
    let s = applyCommand(fresh({ ore: 7 }), DEFS, bait('ember', 0, 'ore')).state
    s = runTicks(s, DEFS, 1201)
    expect(s.creatures).toHaveLength(2)
    expect(s.planets.ember.stock.ore).toBe(1)
    expect(trapStatus(s, DEFS, 'ember', s.planets.ember.traps[0])).toBe('waitingBait')
    s.planets.ember.stock.ore = 3
    s = runTicks(s, DEFS, 601)
    expect(s.creatures).toHaveLength(3)
  })

  it('does not arm without enough bait', () => {
    const s = runTicks(applyCommand(fresh({ coal: 2 }), DEFS, bait('ember', 0, 'coal')).state, DEFS, 700)
    expect(s.creatures).toHaveLength(0)
    expect(s.planets.ember.stock.coal).toBe(2)
  })

  it('a full pen holds the catch until a slot frees', () => {
    let s = fresh({ coal: 6 }, 0)
    s = applyCommand(s, DEFS, bait('ember', 0, 'coal')).state
    s = runTicks(s, DEFS, 900)
    expect(s.creatures).toHaveLength(0)
    expect(trapStatus(s, DEFS, 'ember', s.planets.ember.traps[0])).toBe('penFull')
    expect(s.planets.ember.stock.coal).toBe(3)
    s.planets.ember.slots = 1
    s = runTicks(s, DEFS, 1)
    expect(s.creatures).toHaveLength(1)
  })

  it('same seed gives same traits and hash; different seed may differ', () => {
    const run = (seed: string): GameState => {
      const g = createGame(DEFS, seed)
      g.planets.ember.stock = { coal: 30 }
      g.planets.ember.slots = 20
      return runTicks(applyCommand(g, DEFS, bait('ember', 0, 'coal')).state, DEFS, 6000)
    }
    const a = run('x')
    const b = run('x')
    expect(a.creatures.length).toBe(10)
    expect(a.creatures).toEqual(b.creatures)
    expect(stateHash(a)).toBe(stateHash(b))
    expect(stateHash(run('y'))).not.toBe(stateHash(a))
  })
})

describe('setTrapBait and buyTrap', () => {
  it('rejects bad trap index, non-bait items and locked planets', () => {
    const s = fresh({ coal: 3 })
    s.planets.mire.unlocked = false
    expect(rejectReason(s, bait('ember', 5, 'coal'))).toBe('no such trap')
    expect(rejectReason(s, bait('ember', 0, 'ingot'))).toBe('not a bait here')
    expect(rejectReason(s, bait('ember', 0, 'spores'))).toBe('not a bait here')
    expect(rejectReason(s, bait('mire', 0, 'coal'))).toBe('planet locked')
  })

  it('changing bait while armed disarms and refunds; clearing bait does too', () => {
    let s = applyCommand(fresh({ coal: 3 }), DEFS, bait('ember', 0, 'coal')).state
    s = runTicks(s, DEFS, 10)
    expect(s.planets.ember.stock.coal).toBe(0)
    s = applyCommand(s, DEFS, bait('ember', 0, null)).state
    expect(s.planets.ember.stock.coal).toBe(3)
    expect(s.planets.ember.traps[0]).toEqual({ bait: null, progress: 0, armed: false })
  })

  it('buyTrap costs 5 ingots and rejects without them', () => {
    const s = fresh({ ingot: 4 })
    expect(rejectReason(s, { type: 'buyTrap', planet: 'ember' })).toBe('need 5 ingot')
    s.planets.ember.stock.ingot = 12
    const r = applyCommand(s, DEFS, { type: 'buyTrap', planet: 'ember' }).state
    expect(r.planets.ember.traps).toHaveLength(3)
    expect(r.planets.ember.stock.ingot).toBe(7)
  })
})
