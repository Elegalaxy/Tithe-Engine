// Tier 2 content (tribute-tier-2 plan, T2-2): resin and censer, the Cure and Cast recipes, their unlock at
// tribute tier 2, and the drain past the last tier. Lives here because sim tests may not import content.

import { describe, expect, it } from 'vitest'
import { DEFS } from './index.ts'
import { applyCommand } from '../sim/commands.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { acceptAltar, acceptIntake } from '../sim/depot.ts'
import { createGame } from '../sim/game.ts'
import { activeRecipe, unlockedRecipes } from '../sim/harness.ts'
import { checkTiers, shieldDrainPerTick, tierProgress } from '../sim/shield.ts'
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

  it('marks firstResin when made resin reaches an Intake', () => {
    const s = setup(2)
    const intake = { id: 903, kind: 'intake', x: 1, y: 1, dir: 0, status: 'idle' } as Extract<Building, { kind: 'intake' }>
    acceptIntake(s, s.planets.mire, intake, { id: 1, type: 'resin' }, 2)
    expect(s.milestones.firstResin).toBeUndefined()
    acceptIntake(s, s.planets.mire, intake, { id: 2, type: 'resin', made: true }, 2)
    expect(s.milestones.firstResin).toBeDefined()
  })
})
