import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import { buildingWhy, paletteReason, reasonText } from './blockReason.ts'
import { paletteKinds } from './palette.ts'

const game = (): GameState => createGame(DEFS, 'test')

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
  it('lists the nine placeable kinds in order (trap is hotkey 9)', () => {
    expect(paletteKinds(DEFS)).toEqual(['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness', 'trap'])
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
