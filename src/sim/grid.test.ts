// Placement and logistics commands (plan Step 3). Sim tests may not import content, so this
// file builds a tiny Defs fixture mirroring the real costs.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { buildingAt, inBounds, neighbor, tileIndex } from './grid.ts'
import type { BuildingDef, BuildingKind, Command, Defs, GameState, PlanetId } from './types.ts'

const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']

function makeDefs(): Defs {
  const free = { ember: {}, mire: {}, rime: {} }
  const buildings = {} as Record<BuildingKind, BuildingDef>
  for (const kind of KINDS) buildings[kind] = { kind, name: kind, cost: free }
  buildings.altar = { ...buildings.altar, planets: ['ember'] }
  buildings.harness = {
    kind: 'harness',
    name: 'harness',
    cost: { ember: { ore: 6, coal: 4 }, mire: { ingot: 4 }, rime: { cloth: 6 } },
  }
  const planet = (id: PlanetId, unlocked: boolean, startStock: Record<string, number>) => ({
    id,
    name: id,
    width: 12,
    height: 8,
    deposits: [{ x: 1, y: 1, item: 'coal' }],
    slots: 8,
    freeTraps: 0,
    startStock,
    startsUnlocked: unlocked,
  })
  return {
    buildings,
    items: {
      coal: { id: 'coal', name: 'Coal' },
      ore: { id: 'ore', name: 'Ore' },
      ingot: { id: 'ingot', name: 'Ingot' },
    },
    itemOrder: ['coal', 'ore', 'ingot'],
    species: {},
    recipes: { smelt: { id: 'smelt', name: 'Smelt', inputs: { ore: 1 }, output: 'ingot', baseTicks: 60 } },
    harvestTicks: 60,
    planets: {
      ember: planet('ember', true, { coal: 12, ore: 6 }),
      mire: planet('mire', false, {}),
      rime: planet('rime', false, {}),
    },
    tuning: {
      logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
      ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
      shield: { startPoints: 100 },
    } as unknown as Defs['tuning'],
  }
}

const defs = makeDefs()
const fresh = (): GameState => createGame(defs, 's')
const place = (kind: BuildingKind, x: number, y: number, planet: PlanetId = 'ember'): Extract<Command, { type: 'place' }> => ({
  type: 'place',
  planet,
  kind,
  x,
  y,
  dir: 0,
})

function expectReject(state: GameState, cmd: Command, reason: RegExp | string) {
  const before = stateHash(state)
  const { state: after, result } = applyCommand(state, defs, cmd)
  expect(result.ok).toBe(false)
  if (result.ok) return
  expect(result.reason).toMatch(reason)
  expect(result.event).toMatchObject({ type: 'commandRejected', reason: result.reason })
  expect(stateHash(after)).toBe(before)
}

function must(state: GameState, cmd: Command): GameState {
  const out = applyCommand(state, defs, cmd)
  expect(out.result).toEqual({ ok: true })
  return out.state
}

describe('grid helpers', () => {
  it('indexes row-major and checks bounds', () => {
    const p = fresh().planets.ember
    expect(tileIndex(p, 3, 2)).toBe(27)
    expect(inBounds(p, 11, 7)).toBe(true)
    expect(inBounds(p, 12, 0)).toBe(false)
    expect(inBounds(p, -1, 0)).toBe(false)
    expect(inBounds(p, 1.5, 0)).toBe(false)
    expect(neighbor(5, 5, 0)).toEqual({ x: 5, y: 4 })
    expect(neighbor(5, 5, 1)).toEqual({ x: 6, y: 5 })
  })
})

describe('place and remove', () => {
  it('round-trips stock for every building kind', () => {
    for (const kind of KINDS) {
      const s0 = fresh()
      const s1 = must(s0, place(kind, 5, 4))
      expect(buildingAt(s1.planets.ember, 5, 4)).not.toBeNull()
      const s2 = must(s1, { type: 'remove', planet: 'ember', x: 5, y: 4 })
      expect(s2.planets.ember.stock).toEqual(s0.planets.ember.stock)
      expect(s2.planets.ember.buildings).toHaveLength(0)
      expect(buildingAt(s2.planets.ember, 5, 4)).toBeNull()
    }
  })

  it('charges the harness cost from the planet stock', () => {
    const s = must(fresh(), place('harness', 5, 4))
    expect(s.planets.ember.stock).toEqual({ coal: 8, ore: 0 })
  })

  it('does not mutate its input and assigns increasing ids', () => {
    const s0 = fresh()
    const h = stateHash(s0)
    const s1 = must(s0, place('belt', 3, 3))
    expect(stateHash(s0)).toBe(h)
    const s2 = must(s1, place('belt', 4, 3))
    expect(s2.planets.ember.buildings.map((b) => b.id)).toEqual([1, 2])
  })

  it('removing a harness returns its buffers and unrigs its creature', () => {
    let s = must(fresh(), place('harness', 5, 4))
    const h = s.planets.ember.buildings[0]
    if (h.kind !== 'harness') throw new Error('expected harness')
    s = structuredClone(s)
    const hb = s.planets.ember.buildings[0]
    if (hb.kind !== 'harness') throw new Error('expected harness')
    hb.input = { ore: 2 }
    hb.output = [{ id: 99, type: 'ingot' }]
    hb.creatureId = 7
    s.creatures.push({
      id: 7, species: 'x', planet: 'ember', speed: 1, yield: 1, appetite: 5, feed: 0,
      rig: hb.id, dropProgress: 0, dropIndex: 0,
    })
    const after = must(s, { type: 'remove', planet: 'ember', x: 5, y: 4 })
    expect(after.planets.ember.stock).toEqual({ coal: 12, ore: 6 + 2, ingot: 1 })
    expect(after.creatures[0].rig).toBeNull()
  })

  it('rejects out of bounds, occupied, bad input', () => {
    const s = must(fresh(), place('belt', 3, 3))
    expectReject(s, place('belt', 12, 0), 'out of bounds')
    expectReject(s, place('belt', -1, 0), 'out of bounds')
    expectReject(s, place('belt', 3, 3), 'occupied')
    expectReject(s, { ...place('belt', 4, 4), dir: 9 as 0 }, 'invalid command')
    expectReject(s, place('belt', 4, 4, 'moon' as PlanetId), 'invalid command')
    expectReject(s, { ...place('belt', 4, 4), kind: 'oven' as 'belt' }, 'invalid command')
    expectReject(s, { ...place('belt', 4, 4), x: 1.5 }, 'invalid command')
    expectReject(s, null as unknown as Command, 'invalid command')
    expectReject(s, { type: 'remove', planet: 'ember', x: 8, y: 6 }, 'nothing there')
    expectReject(s, { type: 'remove', planet: 'ember', x: 99, y: 6 }, 'out of bounds')
  })

  it('rejects an unaffordable harness naming the missing item and amount', () => {
    const s0 = fresh()
    expectReject(s0, place('harness', 5, 4, 'mire'), 'planet locked')
    const s = structuredClone(s0)
    s.planets.mire.unlocked = true
    expectReject(s, place('harness', 5, 4, 'mire'), /missing 4 ingot/)
    const poor = structuredClone(s0)
    poor.planets.ember.stock = { coal: 4, ore: 2 }
    expectReject(poor, place('harness', 5, 4), /missing 4 ore/)
  })

  it('rejects the altar on Mire and everything on a locked planet', () => {
    const s = structuredClone(fresh())
    s.planets.mire.unlocked = true
    expectReject(s, place('altar', 5, 4, 'mire'), /only on ember/)
    must(s, place('altar', 5, 4))
    const locked = fresh()
    for (const kind of KINDS) expectReject(locked, place(kind, 5, 4, 'mire'), 'planet locked')
  })

  it('deposit tiles accept only harnesses', () => {
    const s = fresh()
    for (const kind of KINDS.filter((k) => k !== 'harness')) {
      expectReject(s, place(kind, 1, 1), 'deposit accepts only harness')
    }
    must(s, place('harness', 1, 1))
  })
})

describe('rotate', () => {
  it('cycles dir N E S W and back', () => {
    let s = must(fresh(), place('belt', 3, 3))
    const dirs: number[] = []
    for (let i = 0; i < 4; i += 1) {
      s = must(s, { type: 'rotate', planet: 'ember', x: 3, y: 3 })
      dirs.push(s.planets.ember.buildings[0].dir)
    }
    expect(dirs).toEqual([1, 2, 3, 0])
  })

  it('rejects an empty tile and a locked planet', () => {
    const s = fresh()
    expectReject(s, { type: 'rotate', planet: 'ember', x: 3, y: 3 }, 'nothing there')
    expectReject(s, { type: 'rotate', planet: 'mire', x: 3, y: 3 }, 'planet locked')
  })
})

describe('configure', () => {
  it('sets filter item and dispenser item, and rejects wrong kinds', () => {
    let s = must(fresh(), place('filter', 3, 3))
    s = must(s, place('dispenser', 4, 3))
    s = must(s, place('belt', 5, 3))
    s = must(s, { type: 'configure', planet: 'ember', x: 3, y: 3, filterItem: 'coal' })
    s = must(s, { type: 'configure', planet: 'ember', x: 4, y: 3, item: 'ore' })
    const [f, d] = s.planets.ember.buildings
    expect(f.kind === 'filter' && f.filterItem).toBe('coal')
    expect(d.kind === 'dispenser' && d.item).toBe('ore')
    s = must(s, { type: 'configure', planet: 'ember', x: 3, y: 3, filterItem: null })
    expectReject(s, { type: 'configure', planet: 'ember', x: 5, y: 3, filterItem: 'coal' }, 'wrong kind')
    expectReject(s, { type: 'configure', planet: 'ember', x: 3, y: 3, item: 'coal' }, 'wrong kind')
    expectReject(s, { type: 'configure', planet: 'ember', x: 4, y: 3, filterItem: 'coal' }, 'wrong kind')
    expectReject(s, { type: 'configure', planet: 'ember', x: 3, y: 3, filterItem: 'gold' }, 'invalid config')
    expectReject(s, { type: 'configure', planet: 'ember', x: 6, y: 6, item: 'coal' }, 'nothing there')
  })

  it('accepts harness recipe and side2 structurally', () => {
    let s = must(fresh(), place('harness', 5, 4))
    s = must(s, { type: 'configure', planet: 'ember', x: 5, y: 4, recipe: 'smelt', side2: true })
    const h = s.planets.ember.buildings[0]
    expect(h.kind === 'harness' && h.recipe).toBe('smelt')
    expect(h.kind === 'harness' && h.side2).toBe(true)
    expectReject(s, { type: 'configure', planet: 'ember', x: 5, y: 4, recipe: 'nope' }, 'invalid config')
    expectReject(s, { type: 'configure', planet: 'ember', x: 5, y: 4, side2: 'y' as unknown as boolean }, 'invalid config')
  })

  it('rejects unimplemented command types without changing state', () => {
    expectReject(fresh(), { type: 'ship' as never } as never, 'not implemented')
  })
})
