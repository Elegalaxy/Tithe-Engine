// Creature helpers: wild rolls, cycle ticks, hunger states, work rate, feed drain, essence.
// Sim tests may not import content, so this file builds a small Defs fixture.

import { describe, expect, it } from 'vitest'
import { createRng } from './rng.ts'
import { cycleTicks, drainFeed, essenceOf, hungerState, rollWild, workPct } from './creatures.ts'
import type { Creature, Defs } from './types.ts'

const defs = {
  species: {
    mole: { id: 'mole', feedBaseTenths: 10 },
    beetle: { id: 'beetle', feedBaseTenths: 15 },
  },
  tuning: {
    hunger: {
      feedMaxUnits: 120000,
      wellFedAboveUnits: 60000,
      wellFedPct: 120,
      hungryPct: 50,
      cycleSpeedBase: 9,
      yieldBonusPctPerPoint: 5,
    },
    traits: { min: 1, max: 10, wildSpeed: [1, 4], wildYield: [1, 4], wildAppetite: [4, 7] },
    harness: { outputPct: [100, 150] },
    shield: { lockdownWorkPct: 50 },
  },
} as unknown as Defs

function make(species: string, appetite: number, feed = 120000): Creature {
  return { id: 1, species, planet: 'ember', speed: 1, yield: 1, appetite, feed, rig: null, dropProgress: 0, dropIndex: 0 }
}

function ticksToDormant(c: Creature): number {
  let n = 0
  while (c.feed > 0) {
    drainFeed(c, defs)
    n += 1
  }
  return n
}

describe('rollWild', () => {
  it('stays in range over 1000 draws with a full meter', () => {
    const rng = createRng('wild')
    for (let i = 0; i < 1000; i += 1) {
      const r = rollWild(rng.catch, 'mole', defs)
      expect(r.speed).toBeGreaterThanOrEqual(1)
      expect(r.speed).toBeLessThanOrEqual(4)
      expect(r.yield).toBeGreaterThanOrEqual(1)
      expect(r.yield).toBeLessThanOrEqual(4)
      expect(r.appetite).toBeGreaterThanOrEqual(4)
      expect(r.appetite).toBeLessThanOrEqual(7)
      expect(r.feed).toBe(120000)
      expect(r.species).toBe('mole')
    }
  })

  it('is deterministic per seed and differs across seeds', () => {
    const run = (seed: string) => {
      const rng = createRng(seed)
      return Array.from({ length: 20 }, () => rollWild(rng.catch, 'beetle', defs))
    }
    expect(run('a')).toEqual(run('a'))
    expect(run('a')).not.toEqual(run('b'))
  })

  it('only advances the catch stream', () => {
    const rng = createRng('s')
    const before = JSON.stringify([rng.breed, rng.yield])
    rollWild(rng.catch, 'mole', defs)
    expect(JSON.stringify([rng.breed, rng.yield])).toBe(before)
  })
})

describe('cycleTicks', () => {
  it('matches round(base x 10 / (9 + speed)) for speeds 1..10', () => {
    for (const base of [60, 100, 7]) {
      for (let speed = 1; speed <= 10; speed += 1) {
        expect(cycleTicks(base, speed, defs)).toBe(Math.round((base * 10) / (9 + speed)))
      }
    }
  })
})

describe('hungerState', () => {
  it('has the documented boundaries', () => {
    expect(hungerState(120000, defs)).toBe('wellFed')
    expect(hungerState(60001, defs)).toBe('wellFed')
    expect(hungerState(60000, defs)).toBe('hungry')
    expect(hungerState(1, defs)).toBe('hungry')
    expect(hungerState(0, defs)).toBe('dormant')
  })
})

describe('workPct', () => {
  const fed = (feed: number) => ({ feed })
  it('combines hunger, harness tier and lockdown as an integer product', () => {
    expect(workPct(fed(120000), 1, false, defs)).toBe(1_200_000)
    expect(workPct(fed(120000), 2, false, defs)).toBe(1_800_000)
    expect(workPct(fed(60000), 1, false, defs)).toBe(500_000)
    expect(workPct(fed(60000), 2, true, defs)).toBe(375_000)
    expect(workPct(fed(120000), 1, true, defs)).toBe(600_000)
    expect(workPct(fed(0), 2, false, defs)).toBe(0)
    expect(workPct(fed(0), 1, true, defs)).toBe(0)
  })
})

describe('drainFeed', () => {
  it('takes a mole with appetite 5 from max to dormant in exactly 4 x 600 ticks', () => {
    expect(ticksToDormant(make('mole', 5))).toBe(4 * 600)
  })
  it('takes a beetle with appetite 4 from max to dormant in exactly 4 x 500 ticks', () => {
    expect(ticksToDormant(make('beetle', 4))).toBe(4 * 500)
  })
  it('clamps at 0 and never goes negative', () => {
    const c = make('beetle', 7, 5)
    expect(drainFeed(c, defs)).toBe(0)
    expect(drainFeed(c, defs)).toBe(0)
  })
})

describe('essenceOf', () => {
  it('is speed + yield + (11 - appetite)', () => {
    expect(essenceOf({ speed: 2, yield: 2, appetite: 6 }, defs)).toBe(9)
    expect(essenceOf({ speed: 10, yield: 10, appetite: 1 }, defs)).toBe(30)
  })
})
