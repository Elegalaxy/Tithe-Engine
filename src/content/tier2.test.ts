// Tier 2 content (tribute-tier-2 plan, T2-2): resin and censer, the Cure and Cast recipes, their unlock at
// tribute tier 2, the drain past the last tier, and the tier-2 rewards (hold 60, 12 x 12 grid). Lives here because sim tests may not import content.

import { describe, expect, it } from 'vitest'
import { DEFS } from './index.ts'
import { applyCommand } from '../sim/commands.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { acceptAltar, acceptIntake } from '../sim/depot.ts'
import { createGame } from '../sim/game.ts'
import { applyOffline } from '../sim/offline.ts'
import { activeRecipe, unlockedRecipes } from '../sim/harness.ts'
import { checkTiers, shieldDrainPerTick, tierProgress } from '../sim/shield.ts'
import { shipCapacity } from '../sim/ship.ts'
import { runTicks } from '../sim/tick.ts'
import type { Building, Command, Creature, GameState } from '../sim/types.ts'

type Harness = Extract<Building, { kind: 'harness' }>

const moth: Creature = { id: 900, species: 'moth', planet: 'mire', speed: 3, yield: 0, appetite: 5, feed: 100, rig: null, dropProgress: 0, dropIndex: 0 }
const beetle: Creature = { ...moth, id: 901, species: 'beetle', planet: 'ember' }

/** A game with an empty harness on each planet (away from deposits) and a penned moth and beetle. */
function setup(tier: number): GameState {
  const s = createGame(DEFS, 'tier2')
  s.tribute.tier = tier
  s.planets.mire.unlocked = true
  for (const planet of ['ember', 'mire'] as const) {
    const p = s.planets[planet]
    const h: Harness = { id: planet === 'ember' ? 800 : 801, x: 5, y: 5, dir: 1, status: 'idle', kind: 'harness', tier: 1, creatureId: null, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false }
    p.buildings.push(h)
    p.tiles[5 * p.size.width + 5] = h.id
  }
  s.creatures = [{ ...moth }, { ...beetle }]
  return s
}

const harness = (s: GameState, planet: 'ember' | 'mire'): Harness => s.planets[planet].buildings.find((b) => b.id === (planet === 'ember' ? 800 : 801)) as Harness

function run(s: GameState, cmd: Command): GameState {
  const out = applyCommand(s, DEFS, cmd)
  expect(out.result).toEqual({ ok: true })
  return out.state
}

function reason(s: GameState, cmd: Command): string | null {
  const r = applyCommand(s, DEFS, cmd).result
  return r.ok ? null : r.reason
}

const rigMoth: Command = { type: 'rig', creatureId: 900, x: 5, y: 5 }
const rigBeetle: Command = { type: 'rig', creatureId: 901, x: 5, y: 5 }
const setMoth = (recipe: string | null): Command => ({ type: 'configure', planet: 'mire', x: 5, y: 5, recipe })
const setBeetle = (recipe: string | null): Command => ({ type: 'configure', planet: 'ember', x: 5, y: 5, recipe })

describe('tier 2 recipe unlocks', () => {
  it('locks Cure and Cast before tier 1 is complete and opens them after', () => {
    const before = setup(1)
    expect(unlockedRecipes(before, DEFS, 'moth')).toEqual(['weave'])
    expect(unlockedRecipes(before, DEFS, 'beetle')).toEqual(['smelt', 'render', 'stamp'])
    // Locked on an empty harness too.
    expect(reason(before, setMoth('cure'))).toBe('recipe locked')
    expect(reason(before, setBeetle('cast'))).toBe('recipe locked')

    const after = setup(2)
    expect(unlockedRecipes(after, DEFS, 'moth')).toEqual(['weave', 'cure'])
    expect(unlockedRecipes(after, DEFS, 'beetle')).toEqual(['smelt', 'render', 'stamp', 'cast'])
    expect(harness(run(run(after, rigMoth), setMoth('cure')), 'mire').recipe).toBe('cure')
    expect(harness(run(run(after, rigBeetle), setBeetle('cast')), 'ember').recipe).toBe('cast')
  })

  it('rigs a moth to Weave by default, and the only unlocked recipe cannot be cleared', () => {
    const s = run(setup(1), rigMoth)
    expect(harness(s, 'mire').recipe).toBe('weave')
    expect(reason(s, setMoth(null))).toBe('species cannot run that recipe')
    expect(reason(setup(2), setMoth(null))).toBeNull()
    expect(reason(run(setup(2), rigMoth), setMoth(null))).toBeNull()
  })

  it('keeps a recipe the species can run and replaces one it cannot', () => {
    const cured = run(setup(2), setMoth('cure'))
    expect(harness(run(cured, rigMoth), 'mire').recipe).toBe('cure')
    const foreign = run(setup(1), setMoth('smelt'))
    expect(harness(run(foreign, rigMoth), 'mire').recipe).toBe('weave')
    expect(harness(run(setup(1), rigBeetle), 'ember').recipe).toBeNull()
  })

  it('keeps an old rigged moth weaving', () => {
    const s = setup(2)
    const h = harness(s, 'mire')
    h.creatureId = 900
    h.recipe = 'weave'
    expect(activeRecipe(DEFS, DEFS.species.moth, h)?.id).toBe('weave')
  })
})

describe('the censer tribute', () => {
  const altar = { id: 902, kind: 'altar', x: 3, y: 3, dir: 0, status: 'idle' } as Extract<Building, { kind: 'altar' }>
  const offer = (s: GameState, type: string): boolean => acceptAltar(s, DEFS, s.planets.ember, altar, { id: 1, type, made: true }, 2)

  it('is refused in tier 1 and taken for +3 shield in tier 2', () => {
    const s = setup(1)
    s.shield.units = 50 * SHIELD_UNITS_PER_POINT
    expect(offer(s, 'censer')).toBe(false)
    s.tribute.tier = 2
    s.tick = 40
    expect(offer(s, 'censer')).toBe(true)
    expect(s.shield.units).toBe(53 * SHIELD_UNITS_PER_POINT)
    expect(s.tribute.given.censer).toBe(1)
    expect(s.milestones.firstCenser).toBe(40)
  })

  it('completes tier 2 with 30 censers, not with seals', () => {
    const s = setup(2)
    for (let i = 0; i < 60; i += 1) offer(s, 'seal')
    checkTiers(s, DEFS)
    expect(s.tribute.tier).toBe(2)
    expect(tierProgress(s, DEFS)).toEqual({ good: 'censer', offered: 0, needed: 30 })
    for (let i = 0; i < 29; i += 1) offer(s, 'censer')
    checkTiers(s, DEFS)
    expect(s.tribute.tier).toBe(2)
    offer(s, 'censer')
    checkTiers(s, DEFS)
    expect(s.tribute.tier).toBe(3)
    expect(s.milestones.tier2).toBeDefined()
  })

  it('stays at 1.5 points per minute past the last tier', () => {
    for (const tier of [2, 3, 7]) {
      const s = setup(tier)
      s.flags.landedOnMire = true
      expect((shieldDrainPerTick(s, DEFS) * 600) / SHIELD_UNITS_PER_POINT).toBe(1.5)
    }
  })

  it('drains 72 points over 8 h offline at tier 2 (D7)', () => {
    const s = setup(2)
    s.flags.landedOnMire = true
    s.shield.units = 100 * SHIELD_UNITS_PER_POINT
    const { report } = applyOffline(s, DEFS, DEFS.tuning.offline.capTicks)
    expect(report.shieldDrained).toBe(72 * SHIELD_UNITS_PER_POINT)
    expect(report.shieldPointsAfter).toBe(28)
  })

  it('marks firstResin when made resin reaches an Intake', () => {
    const s = setup(2)
    const intake = { id: 903, kind: 'intake', x: 1, y: 1, dir: 0, status: 'idle' } as Extract<Building, { kind: 'intake' }>
    acceptIntake(s, s.planets.mire, intake, { id: 1, type: 'resin' }, 2)
    expect(s.milestones.firstResin).toBeUndefined()
    acceptIntake(s, s.planets.mire, intake, { id: 2, type: 'resin', made: true }, 2)
    expect(s.milestones.firstResin).toBeDefined()
  })
})

describe('tier 2 rewards: hold 60 and a 12 x 12 grid', () => {
  const planets = ['ember', 'mire'] as const
  const expectGrown = (s: GameState): void => {
    for (const id of planets) {
      const p = s.planets[id]
      expect(p.size).toEqual({ width: 12, height: 12 })
      expect(p.tiles).toHaveLength(144)
      for (const b of p.buildings) expect(p.tiles[b.y * 12 + b.x]).toBe(b.id)
      expect(p.tiles.filter((t) => t !== null)).toHaveLength(p.buildings.length)
      expect(p.deposits).toHaveLength(DEFS.planets[id].deposits.length + 2)
    }
  }
  const complete = (s: GameState): GameState => {
    s.tribute.given.censer = 30
    checkTiers(s, DEFS)
    return s
  }

  it('grows both planets once, keeping buildings, items and rigs', () => {
    const s = run(setup(2), rigMoth)
    harness(s, 'mire').input = { spores: 2 }
    harness(s, 'mire').output = [{ id: 950, type: 'cloth', made: true }]
    const before = structuredClone(s)
    checkTiers(s, DEFS)
    expect(s.planets.ember.size).toEqual({ width: 12, height: 8 })

    complete(s)
    expectGrown(s)
    for (const id of planets) expect(s.planets[id].buildings).toEqual(before.planets[id].buildings)
    expect(s.creatures).toEqual(before.creatures)
    expect(s.planets.ember.deposits).toContainEqual({ x: 1, y: 9, item: 'coal' })
    expect(s.planets.ember.deposits).toContainEqual({ x: 1, y: 10, item: 'ore' })
    expect(s.planets.mire.deposits).toContainEqual({ x: 1, y: 9, item: 'spores' })
    expect(s.planets.mire.deposits).toContainEqual({ x: 1, y: 10, item: 'spores' })

    const grown = structuredClone(s.planets)
    checkTiers(s, DEFS)
    expect(s.planets).toEqual(grown)
  })

  it('grows a game that completed tier 2 before the grid could grow, on a tick or an offline catch-up', () => {
    const s = setup(3)
    s.milestones.tier2 = 5
    expectGrown(runTicks(s, DEFS, 1))
    expectGrown(applyOffline(s, DEFS, 6000).state)
    expect(shipCapacity(s, DEFS)).toBe(60)
  })

  it('takes a harvester on a new deposit', () => {
    let s = complete(setup(2))
    s.planets.ember.stock = { coal: 50, ore: 50 }
    s.creatures = [{ ...moth, id: 902, species: 'mole', planet: 'ember', feed: DEFS.tuning.hunger.feedMaxUnits }]
    s = run(s, { type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 10, dir: 1 })
    s = run(s, { type: 'rig', creatureId: 902, x: 1, y: 10 })
    s = runTicks(s, DEFS, 200)
    const h = s.planets.ember.buildings.find((b) => b.x === 1 && b.y === 10) as Harness
    expect(h.output.map((i) => i.type)).toContain('ore')
  })

  it('raises the hold and the quota limit from 40 to 60 only after tier 2', () => {
    const quota: Command = { type: 'setManifest', from: 'mire', item: 'cloth', qty: 60 }
    const load = (s: GameState): number => {
      s.ship = { ...s.ship, repaired: true, at: 'mire', manifest: { ember: {}, mire: { cloth: 60 }, rime: {} } }
      s.planets.mire.stock.cloth = 100
      return runTicks(s, DEFS, 1).planets.mire.stock.cloth ?? 0
    }
    expect(shipCapacity(setup(2), DEFS)).toBe(40)
    expect(reason(setup(2), quota)).toBe('quota must be 0 to 40')
    expect(load(setup(2))).toBe(60)

    const after = complete(setup(2))
    expect(shipCapacity(after, DEFS)).toBe(60)
    expect(run(after, quota).ship.manifest.mire.cloth).toBe(60)
    expect(load(after)).toBe(40)
  })
})
