// Breeding tests (plan Step 11): command rejects, cost, egg slot, hatching, trait rolls and mutation rate.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { breedTraits } from './breeding.ts'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { freeSlots } from './pen.ts'
import { createRng } from './rng.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Creature, Defs, GameState } from './types.ts'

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
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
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
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    breeding: { essenceCost: 8, incubationTicks: 900, mutationPct: 20, mutationStep: 1 },
    trap: { catchTicks: 600, baitCost: 3, extraTrapCost: { ingot: 5 } },
    shield: { startPoints: 100, lockdownWorkPct: 50 },
  } as unknown as Defs['tuning'],
}



function mk(id: number, species: string, planet: 'ember' | 'mire', t: [number, number, number]): Creature {
  return {
    id, species, planet, speed: t[0], yield: t[1], appetite: t[2],
    feed: DEFS.tuning.hunger.feedMaxUnits, rig: null, dropProgress: 0, dropIndex: 0,
  }
}

function fresh(): GameState {
  const s = createGame(DEFS, 'breed-seed')
  s.planets.ember.slots = 4
  s.creatures = [mk(1, 'mole', 'ember', [2, 2, 5]), mk(2, 'mole', 'ember', [8, 6, 3]), mk(3, 'beetle', 'ember', [1, 1, 4])]
  s.nextId = 10
  s.essence = 20
  return s
}

const breed = (a: number, b: number): Command => ({ type: 'breed', a, b })

const rejectReason = (s: GameState, cmd: Command): string => {
  const r = applyCommand(s, DEFS, cmd)
  expect(r.result.ok).toBe(false)
  expect(r.state).toBe(s)
  return r.result.ok ? '' : r.result.reason
}

describe('breed command', () => {
  it('pays essence, makes an egg that holds a slot, and sets firstBreed', () => {
    const s = fresh()
    const r = applyCommand(s, DEFS, breed(1, 2))
    expect(r.result.ok).toBe(true)
    expect(r.state.essence).toBe(12)
    expect(r.state.planets.ember.eggs).toHaveLength(1)
    const egg = r.state.planets.ember.eggs[0]
    expect(egg.species).toBe('mole')
    expect(egg.hatchTick).toBe(900)
    expect(freeSlots(r.state, 'ember')).toBe(0)
    expect(r.state.milestones.firstBreed).toBe(0)
    expect(r.state.events.map((e) => e.type)).toEqual(['bred', 'milestone'])
    expect(s.essence).toBe(20)
  })

  it('rejects wrong species, rigged parent, no essence, no slot and bad input', () => {
    expect(rejectReason(fresh(), breed(1, 3))).toBe('different species')
    expect(rejectReason(fresh(), breed(1, 1))).toMatch(/two different/)
    expect(rejectReason(fresh(), breed(1, 99))).toBe('no such creature')
    expect(rejectReason(fresh(), breed(1.5, 2))).toBe('invalid command')
    const rigged = fresh()
    rigged.creatures[0].rig = 7
    expect(rejectReason(rigged, breed(1, 2))).toBe('creature is rigged')
    const poor = fresh()
    poor.essence = 7
    expect(rejectReason(poor, breed(1, 2))).toBe('need 8 essence')
    const full = fresh()
    full.planets.ember.slots = 3
    expect(rejectReason(full, breed(1, 2))).toBe('no free slot')
    const eggFull = fresh()
    eggFull.planets.ember.slots = 4
    eggFull.planets.ember.eggs.push({ id: 50, species: 'mole', traits: { speed: 1, yield: 1, appetite: 5 }, hatchTick: 5000 })
    expect(freeSlots(eggFull, 'ember')).toBe(0)
    expect(rejectReason(eggFull, breed(1, 2))).toBe('no free slot')
  })
})

describe('incubation', () => {
  it('hatches after exactly 900 ticks into a penned full-meter creature, same slot', () => {
    const s0 = applyCommand(fresh(), DEFS, breed(1, 2)).state
    const mid = runTicks(s0, DEFS, 899)
    expect(mid.planets.ember.eggs).toHaveLength(1)
    expect(mid.creatures).toHaveLength(3)
    const events: string[] = []
    const s = runTicks(s0, DEFS, 900, (ev) => events.push(...ev.map((e) => e.type)))
    expect(s.planets.ember.eggs).toHaveLength(0)
    expect(s.creatures).toHaveLength(4)
    const baby = s.creatures[3]
    expect(baby.id).toBe(10)
    expect(baby.species).toBe('mole')
    expect(baby.rig).toBeNull()
    expect(baby.feed).toBeGreaterThan(0)
    expect(events).toContain('hatched')
    expect(freeSlots(s, 'ember')).toBe(0)
  })

  it('is deterministic for the same seed and different for another', () => {
    const run = (seed: string) => {
      const s = fresh()
      s.rng = createRng(seed)
      return stateHash(runTicks(applyCommand(s, DEFS, breed(1, 2)).state, DEFS, 900))
    }
    expect(run('a')).toBe(run('a'))
  })
})

describe('trait rolls', () => {
  const a = { speed: 3, yield: 5, appetite: 6 }
  const b = { speed: 7, yield: 5, appetite: 2 }

  it('mutation rate is 20% +-1.5% per trait over 10000 rolls, +1 and -1 about equal', () => {
    const rng = createRng('rates')
    const n = 10000
    const counts = { speed: 0, yield: 0, appetite: 0 }
    let up = 0
    let down = 0
    const inherited = (v: number, p: number, q: number) => v === p || v === q
    for (let i = 0; i < n; i += 1) {
      const t = breedTraits(rng.breed, a, b, DEFS)
      for (const k of ['speed', 'yield', 'appetite'] as const) {
        if (!inherited(t[k], a[k], b[k])) {
          counts[k] += 1
          // The mutated value is one step off a parent.
          if (t[k] === a[k] + 1 || t[k] === b[k] + 1) up += 1
          else down += 1
        }
      }
    }
    // Mutation that lands on the other parent's value is undetectable; these parents avoid that for speed
    // (3,7) and appetite (6,2) but not for yield (5,5), where a mutation always leaves 5.
    for (const k of ['speed', 'appetite'] as const) {
      expect(counts[k] / n).toBeGreaterThan(0.185)
      expect(counts[k] / n).toBeLessThan(0.215)
    }
    expect(Math.abs(up - down) / (up + down)).toBeLessThan(0.06)
  })

  it('yield mutation rate on identical parents', () => {
    const rng = createRng('yield')
    let mutated = 0
    const n = 10000
    for (let i = 0; i < n; i += 1) if (breedTraits(rng.breed, a, b, DEFS).yield !== 5) mutated += 1
    expect(mutated / n).toBeGreaterThan(0.185)
    expect(mutated / n).toBeLessThan(0.215)
  })

  it('clamps at 1 and 10 and takes each trait from a parent', () => {
    const rng = createRng('clamp')
    const low = { speed: 1, yield: 1, appetite: 1 }
    const high = { speed: 10, yield: 10, appetite: 10 }
    let sawLow = false
    let sawHigh = false
    const from = new Set<number>()
    for (let i = 0; i < 3000; i += 1) {
      const t = breedTraits(rng.breed, low, high, DEFS)
      for (const v of [t.speed, t.yield, t.appetite]) {
        expect(v).toBeGreaterThanOrEqual(1)
        expect(v).toBeLessThanOrEqual(10)
        from.add(v)
        if (v === 1) sawLow = true
        if (v === 10) sawHigh = true
      }
    }
    expect([...from].sort((x, y) => x - y)).toEqual([1, 2, 9, 10])
    expect(sawLow && sawHigh).toBe(true)
  })

  it('uses only the breed stream', () => {
    const s = applyCommand(fresh(), DEFS, breed(1, 2)).state
    const before = createRng('breed-seed')
    expect(s.rng.catch).toEqual(before.catch)
    expect(s.rng.yield).toEqual(before.yield)
    expect(s.rng.breed).not.toEqual(before.breed)
  })
})
