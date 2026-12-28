// Tier 3 content (rime-tier-3 plan, P3-4): the Salt snail and Pall spider, Wrap and Enshrine, their lock
// behind TIER3_UNLOCK, the two milestones, the drain held until Rime is landed on, and coal relief in salt.

import { describe, expect, it } from 'vitest'
import { DEFS } from './index.ts'
import { TIER3_UNLOCK } from './release.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { acceptAltar, acceptIntake } from '../sim/depot.ts'
import { createGame } from '../sim/game.ts'
import { unlockedRecipes } from '../sim/harness.ts'
import { offlineShieldDrain } from '../sim/offline.ts'
import { drainTier, shieldDrainPerTick } from '../sim/shield.ts'
import { runTicks } from '../sim/tick.ts'
import type { Building, Creature, Defs, GameState, ItemId } from '../sim/types.ts'

const spider: Creature = { id: 900, species: 'spider', planet: 'rime', speed: 3, yield: 0, appetite: 1, feed: 100, rig: null, dropProgress: 0, dropIndex: 0 }

function at(tier: number): GameState {
  const s = createGame(DEFS, 'tier3')
  s.tribute.tier = tier
  return s
}

describe('tier 3 recipe unlocks', () => {
  it('locks Wrap and Enshrine before the tier and opens them after', () => {
    expect(unlockedRecipes(at(3), DEFS, 'spider')).toEqual([])
    expect(unlockedRecipes(at(3), DEFS, 'beetle')).not.toContain('enshrine')
    expect(unlockedRecipes(at(TIER3_UNLOCK), DEFS, 'spider')).toEqual(['wrap'])
    expect(unlockedRecipes(at(TIER3_UNLOCK), DEFS, 'beetle')).toContain('enshrine')
  })

  it('reaches a reliquary from the deposits', () => {
    const have = new Set<ItemId>(Object.values(DEFS.planets).flatMap((p) => p.deposits.map((d) => d.item)))
    for (let pass = 0; pass < Object.keys(DEFS.recipes).length; pass += 1) {
      for (const r of Object.values(DEFS.recipes)) {
        if (Object.keys(r.inputs).every((i) => have.has(i))) have.add(r.output)
      }
    }
    expect(have.has('shroud')).toBe(true)
    expect(have.has('reliquary')).toBe(true)
  })
})

describe('tier 3 milestones', () => {
  it('marks a made shroud at an Intake and a made reliquary at the Altar', () => {
    const s = at(TIER3_UNLOCK)
    const intake = { id: 901, kind: 'intake', x: 1, y: 1, dir: 0, status: 'idle', limit: null } as Extract<Building, { kind: 'intake' }>
    const altar = { id: 902, kind: 'altar', x: 3, y: 3, dir: 0, status: 'idle' } as Extract<Building, { kind: 'altar' }>
    acceptIntake(s, s.planets.rime, intake, { id: 1, type: 'shroud' }, 2)
    acceptAltar(s, DEFS, s.planets.ember, altar, { id: 2, type: 'reliquary' }, 2)
    expect(s.milestones.firstShroud).toBeUndefined()
    expect(s.milestones.firstReliquary).toBeUndefined()
    acceptIntake(s, s.planets.rime, intake, { id: 3, type: 'shroud', made: true }, 2)
    acceptAltar(s, DEFS, s.planets.ember, altar, { id: 4, type: 'reliquary', made: true }, 2)
    expect(s.milestones.firstShroud).toBeDefined()
    expect(s.milestones.firstReliquary).toBeDefined()
    expect(s.tribute.given.reliquary).toBe(2)
  })
})

describe('the drain waits for the landing on Rime', () => {
  // The release numbers (unlockTier 3 and a third drain value), which the content does not hold yet.
  const released: Defs = {
    ...DEFS,
    planets: { ...DEFS.planets, rime: { ...DEFS.planets.rime, unlockTier: 3 } },
    tuning: {
      ...DEFS.tuning,
      shield: { ...DEFS.tuning.shield, drainUnitsPerTick: [2, 3, 4] },
      offline: { ...DEFS.tuning.offline, shieldDrainPermille: [150, 100, 75] },
    },
  }
  const landed = (tier: number): GameState => {
    const s = at(tier)
    s.flags.landedOnMire = true
    s.planets.mire.unlocked = true
    return s
  }
  const perMinute = (s: GameState, defs: Defs): number => (shieldDrainPerTick(s, defs) * 600) / SHIELD_UNITS_PER_POINT

  it('stays at 1.5 a minute until Rime is reached, online and offline', () => {
    const s = landed(3)
    expect(drainTier(s, released)).toBe(2)
    expect(perMinute(s, released)).toBe(1.5)
    const before = offlineShieldDrain(s, released, DEFS.tuning.offline.capTicks)
    expect(before).toBe(72 * SHIELD_UNITS_PER_POINT)
    s.planets.rime.unlocked = true
    expect(drainTier(s, released)).toBe(3)
    expect(perMinute(s, released)).toBe(2)
    expect(offlineShieldDrain(s, released, DEFS.tuning.offline.capTicks)).toBe(72 * SHIELD_UNITS_PER_POINT)
  })

  it('does not hold the tier below the unlock, and the current content stays at 1.5', () => {
    expect(drainTier(landed(2), released)).toBe(2)
    expect(drainTier(landed(1), released)).toBe(1)
    expect(perMinute(landed(TIER3_UNLOCK), DEFS)).toBe(1.5)
  })
})

describe('coal relief on Rime', () => {
  it('brings salt when a Rime creature has none and no snail works a deposit', () => {
    const s = at(TIER3_UNLOCK)
    s.planets.rime.unlocked = true
    s.creatures = [{ ...spider }]
    const out = runTicks(s, DEFS, (DEFS.tuning.pen.reliefTicks ?? 0) + 1)
    // The penned spider may have eaten from the delivery, so count what arrived, not what is left.
    expect(out.planets.rime.stock.salt).toBeGreaterThan(0)
  })
})
