import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { LAYOUT_SETUP, LAYOUTS } from '../content/layouts.ts'
import { applyCommand } from '../sim/commands.ts'
import { createGame } from '../sim/game.ts'
import { applyLayout } from '../sim/layout.ts'
import { runTicks } from '../sim/tick.ts'
import type { Building, Creature, GameState } from '../sim/types.ts'
import { buildingWhy, paletteReason, reasonText } from './blockReason.ts'
import { paletteKinds } from './palette.ts'

const game = (): GameState => createGame(DEFS, 'test')

type Harness = Extract<Building, { kind: 'harness' }>

function creature(id: number, species: string, over: Partial<Creature> = {}): Creature {
  return {
    id,
    species,
    planet: species === 'moth' || species === 'grub' ? 'mire' : 'ember',
    speed: 2,
    yield: 0,
    appetite: 5,
    feed: DEFS.tuning.hunger.feedMaxUnits,
    rig: null,
    dropProgress: 0,
    dropIndex: 0,
    ...over,
  }
}

function harness(over: Partial<Harness> & Pick<Harness, 'id' | 'x' | 'y'>): Harness {
  return {
    kind: 'harness',
    dir: 1,
    tier: 1,
    creatureId: null,
    recipe: null,
    input: {},
    output: [],
    progress: 0,
    rr: 0,
    side2: false,
    status: 'idle',
    ...over,
  }
}

describe('reasonText', () => {
  it('turns sim reasons into short text', () => {
    expect(reasonText('cannot afford: missing 2 ore', DEFS)).toBe('Needs 2 more ore')
    expect(reasonText('occupied', DEFS)).toBe('Tile is occupied')
    expect(reasonText('out of bounds', DEFS)).toBe('Outside the grid')
    expect(reasonText('planet locked', DEFS)).toBe('Planet is locked')
    expect(reasonText('deposit accepts only harness', DEFS)).toBe('Deposits take only a harness')
    expect(reasonText('altar only on ember', DEFS)).toBe('Altar only on Ember')
    expect(reasonText('need 8 essence', DEFS)).toBe('Needs 8 essence')
    expect(reasonText('need 10 ingot', DEFS)).toBe('Needs 10 ingot')
    expect(reasonText('no free slot', DEFS)).toBe('No free pen slot')
    expect(reasonText('creature is rigged', DEFS)).toBe('Unrig the creature first')
    expect(reasonText('no bait set', DEFS)).toBe('Pick a bait first')
    expect(reasonText('bait full', DEFS)).toBe('Bait store is full')
    expect(reasonText('no coal in stock', DEFS)).toBe('No coal in stock')
    expect(reasonText('something odd', DEFS)).toBe('Something odd')
  })
})

describe('paletteReason', () => {
  it('lists the ten placeable kinds in order (trap is hotkey 9, the Burrow 0)', () => {
    expect(paletteKinds(DEFS)).toEqual(['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness', 'trap', 'burrow'])
  })

  it('is null for affordable entries and names the shortfall otherwise', () => {
    const s = game()
    expect(paletteReason(s, DEFS, 'ember', 'belt')).toBeNull()
    expect(paletteReason(s, DEFS, 'ember', 'harness')).toBeNull()
    s.planets.ember.stock.ore = 4
    expect(paletteReason(s, DEFS, 'ember', 'harness')).toBe('Needs 2 more ore')
  })

  it('prices a trap with the sim: free under the allowance, then the real ingot price', () => {
    const s = game()
    expect(paletteReason(s, DEFS, 'ember', 'trap')).toMatch(/^Needs 5 more ingot/)
    s.planets.ember.stock.ingot = 5
    expect(paletteReason(s, DEFS, 'ember', 'trap')).toBeNull()
    s.planets.mire.unlocked = true
    expect(paletteReason(s, DEFS, 'mire', 'trap')).toMatch(/^Needs 5 more ingot/)
    // Free allowance not used up (one trap removed): no reason even with no ingots.
    const t = s.planets.mire.buildings.find((b) => b.kind === 'trap')
    s.planets.mire.buildings = s.planets.mire.buildings.filter((b) => b !== t)
    s.planets.mire.tiles = s.planets.mire.tiles.map((id) => (id === t?.id ? null : id))
    expect(paletteReason(s, DEFS, 'mire', 'trap')).toBeNull()
  })

  it('explains a locked planet and an Ember-only altar', () => {
    const s = game()
    expect(paletteReason(s, DEFS, 'mire', 'belt')).toBe('Planet is locked')
    s.planets.mire.unlocked = true
    expect(paletteReason(s, DEFS, 'mire', 'altar')).toBe('Altar only on Ember')
    expect(paletteReason(s, DEFS, 'mire', 'harness')).toMatch(/^Needs 4 more ingot/)
  })
})

describe('buildingWhy', () => {
  it('explains blocked, dormant and unconfigured buildings, and is null when fine', () => {
    const s = game()
    const planet = s.planets.ember
    const base = { id: 1, x: 11, y: 0, dir: 1 as const }
    const belt = { ...base, kind: 'belt' as const, slots: [null, null], stalled: true, status: 'blocked' as const }
    expect(buildingWhy(s, DEFS, 'ember', belt)).toBe('It faces the edge of the grid.')
    expect(buildingWhy(s, DEFS, 'ember', { ...belt, x: 3, y: 3 })).toMatch(/Nothing is on the tile it faces \(east\)/)
    const disp = { ...base, kind: 'dispenser' as const, item: null, cooldown: 0, status: 'idle' as const }
    expect(buildingWhy(s, DEFS, 'ember', disp)).toMatch(/pick what to dispense/)
    expect(buildingWhy(s, DEFS, 'ember', { ...disp, item: 'coal' })).toBeNull()
    const harness = {
      ...base,
      kind: 'harness' as const,
      tier: 1 as const,
      creatureId: null,
      recipe: null,
      input: {},
      output: [],
      progress: 0,
      rr: 0 as const,
      side2: false,
      status: 'dormant' as const,
    }
    expect(buildingWhy(s, DEFS, 'ember', harness)).toMatch(/dormant/)
    expect(planet.size.width).toBe(12)
  })

  it('names the missing batch for an idle smelter, not the input buffer cap', () => {
    const s = game()
    const beetle = creature(20, 'beetle', { rig: 8 })
    s.creatures.push(beetle)
    const empty = harness({ id: 8, x: 5, y: 5, creatureId: 20, recipe: 'smelt', input: {}, status: 'idle' })
    expect(buildingWhy(s, DEFS, 'ember', empty)).toBe('Smelt needs 2 ore.')
    expect(buildingWhy(s, DEFS, 'ember', empty)).not.toMatch(/4/)
    const one = { ...empty, input: { ore: 1 } }
    expect(buildingWhy(s, DEFS, 'ember', one)).toBe('Smelt needs 1 more ore.')
  })

  it('names the missing Weave batch for a moth, and reports no recipe once it is cleared', () => {
    const s = game()
    s.planets.mire.unlocked = true
    s.creatures.push(creature(21, 'moth', { rig: 9 }))
    const moth = harness({ id: 9, x: 4, y: 4, creatureId: 21, recipe: 'weave', input: { spores: 1 }, status: 'idle' })
    expect(buildingWhy(s, DEFS, 'mire', moth)).toBe('Weave needs 2 more spores.')
    expect(buildingWhy(s, DEFS, 'mire', { ...moth, recipe: null, status: 'noRecipe' })).toMatch(/recipe/i)
  })

  it('does not warn about missing inputs while a batch is running, and keeps blocked and dormant first', () => {
    const s = game()
    s.creatures.push(creature(20, 'beetle', { rig: 8 }))
    const running = harness({
      id: 8, x: 5, y: 5, creatureId: 20, recipe: 'smelt', input: {}, progress: 40, status: 'ok',
    })
    expect(buildingWhy(s, DEFS, 'ember', running)).toBeNull()
    const blocked = harness({
      id: 8, x: 11, y: 0, creatureId: 20, recipe: 'smelt', input: {}, status: 'blocked',
      output: [{ id: 90, type: 'ingot', made: true }],
    })
    expect(buildingWhy(s, DEFS, 'ember', blocked)).toBe('It faces the edge of the grid.')
    s.creatures[0]!.feed = 0
    const dormant = harness({ id: 8, x: 5, y: 5, creatureId: 20, recipe: 'smelt', input: {}, status: 'dormant' })
    expect(buildingWhy(s, DEFS, 'ember', dormant)).toBe('The creature is dormant (out of coal). Top up, or belt coal into the harness.')
  })

  it('explains an idle smelter after the ore belt is cut on the ingot line', () => {
    const laid = applyLayout(createGame(DEFS, 'ingot-why'), DEFS, LAYOUTS.ingotLine ?? [], LAYOUT_SETUP.ingotLine)
    expect(laid.rejected).toEqual([])
    let s = laid.state
    for (let i = 0; i < 400 && s.milestones.firstIngot === undefined; i += 1) s = runTicks(s, DEFS, 1)
    expect(s.milestones.firstIngot).toBeDefined()
    const cut = applyCommand(s, DEFS, { type: 'remove', planet: 'ember', x: 4, y: 5 })
    expect(cut.result.ok).toBe(true)
    s = cut.state
    const beetleOf = (state: GameState) => {
      const b = state.planets.ember.buildings.find((o) => o.kind === 'harness' && o.x === 5 && o.y === 5)
      if (b?.kind !== 'harness') throw new Error('no smelter')
      return b
    }
    for (let i = 0; i < 400; i += 1) {
      s = runTicks(s, DEFS, 1)
      const b = beetleOf(s)
      if (b.status === 'idle' && b.progress === 0 && (b.input.ore ?? 0) < 2) break
    }
    const idle = beetleOf(s)
    const have = idle.input.ore ?? 0
    expect(idle.status).toBe('idle')
    expect(have).toBeLessThan(2)
    expect(buildingWhy(s, DEFS, 'ember', idle)).toBe(have === 0 ? 'Smelt needs 2 ore.' : 'Smelt needs 1 more ore.')
  })
})

describe('buildingWhy for a trap', () => {
  it('explains no bait, a short store and a full pen, and is silent while armed', () => {
    const s = game()
    const trap = s.planets.ember.buildings.find((b) => b.kind === 'trap')
    if (trap?.kind !== 'trap') throw new Error('no trap')
    expect(buildingWhy(s, DEFS, 'ember', trap)).toBe('Pick a bait to start catching.')
    trap.bait = 'coal'
    trap.buffer = 1
    expect(buildingWhy(s, DEFS, 'ember', trap)).toBe(`Needs ${DEFS.tuning.trap.baitCost - 1} more coal loaded.`)
    trap.armed = true
    trap.progress = 5
    expect(buildingWhy(s, DEFS, 'ember', trap)).toBeNull()
  })
})
