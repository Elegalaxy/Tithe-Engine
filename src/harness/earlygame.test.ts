// Early-game guards found by the scripted player (plan Step 24a): the opening soft-lock and trap bait.
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { applyCommand } from '../sim/commands.ts'
import { createGame } from '../sim/game.ts'
import { runTicks } from '../sim/tick.ts'
import type { Command, GameState } from '../sim/types.ts'

function send(state: GameState, cmd: Command): GameState {
  const out = applyCommand(state, DEFS, cmd)
  expect(out.result.ok, JSON.stringify(out.result)).toBe(true)
  return out.state
}

/** Fresh game: bait one trap with coal, catch a mole, rig it on an ore vein with a coal dispenser. */
function rigFirstMoleOnOre(): GameState {
  let s = createGame(DEFS, 'softlock')
  s = send(s, { type: 'configure', planet: 'ember', x: 2, y: 0, bait: 'coal' })
  s = send(s, { type: 'loadBait', planet: 'ember', x: 2, y: 0, qty: 3 })
  for (let i = 0; i < 200 && s.creatures.length === 0; i += 1) s = runTicks(s, DEFS, 60)
  expect(s.creatures.length).toBe(1)
  // Stop the auto-repeat so only the rigged mole matters.
  s = send(s, { type: 'configure', planet: 'ember', x: 2, y: 0, bait: null })
  s = send(s, { type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 5, dir: 1 })
  s = send(s, { type: 'place', planet: 'ember', kind: 'dispenser', x: 0, y: 5, dir: 1 })
  s = send(s, { type: 'configure', planet: 'ember', x: 0, y: 5, item: 'coal' })
  s = send(s, { type: 'place', planet: 'ember', kind: 'belt', x: 2, y: 5, dir: 1 })
  s = send(s, { type: 'place', planet: 'ember', kind: 'intake', x: 3, y: 5, dir: 1 })
  return send(s, { type: 'rig', creatureId: s.creatures[0].id, x: 1, y: 5 })
}

describe('opening soft-lock', () => {
  it('a mole rigged on ore before any coal mole keeps working: relief coal keeps it fed', () => {
    let s = rigFirstMoleOnOre()
    s = runTicks(s, DEFS, 1200 * 20) // coal runs out somewhere in here
    const ore20 = s.planets.ember.stock.ore ?? 0
    s = runTicks(s, DEFS, 1200 * 20)
    const ore40 = s.planets.ember.stock.ore ?? 0
    // Without relief the mole is dormant and the ore stock stops growing for good.
    expect(ore40 - ore20).toBeGreaterThan(5)
  })

  it('relief coal reaches stock in a batch big enough for a harness plus bait, despite the rigged mole and trough (Step 24d)', () => {
    let s = rigFirstMoleOnOre()
    let peak = 0
    for (let i = 0; i < 40; i += 1) {
      s = runTicks(s, DEFS, 600)
      peak = Math.max(peak, s.planets.ember.stock.coal ?? 0)
    }
    expect(peak).toBeGreaterThanOrEqual(7)
  })

  it('relief stays off while a fed mole works a coal seam', () => {
    let s = rigFirstMoleOnOre()
    s = send(s, { type: 'unrig', creatureId: s.creatures[0].id })
    s = structuredClone(s)
    s.planets.ember.stock = { coal: 10, ore: 10 }
    s = send(s, { type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 2, dir: 1 })
    s = send(s, { type: 'rig', creatureId: s.creatures[0].id, x: 1, y: 2 })
    s = structuredClone(s)
    s.planets.ember.stock.coal = 0
    const next = runTicks(s, DEFS, 400)
    expect(next.planets.ember.stock.coal ?? 0).toBe(0)
  })
})

/** A penned creature added straight to the state (the sim has no other way to get a fast beetle). */
function addCreature(s: GameState, species: 'mole' | 'beetle', speed: number): { state: GameState; id: number } {
  const state = structuredClone(s)
  const id = state.nextId
  state.nextId += 1
  state.creatures.push({
    id, species, planet: 'ember', speed, yield: 1, appetite: 5,
    feed: DEFS.tuning.hunger.feedMaxUnits, rig: null, dropProgress: 0, dropIndex: 0,
  })
  return { state, id }
}

describe('beetle bait', () => {
  it('a trap waiting for ore bait is not starved by a smelter dispenser that eats every ore (ore only from a a penned mole drops)', () => {
    let s = createGame(DEFS, 'bait')
    s.planets.ember.stock = { coal: 60, ore: 30 }
    s.planets.ember.slots = 8
    const mole = addCreature(s, 'mole', 1)
    const beetle = addCreature(mole.state, 'beetle', 10)
    s = beetle.state
    const place = (kind: 'harness' | 'dispenser' | 'belt' | 'intake', x: number, y: number, dir: 0 | 1 | 2 | 3) => {
      s = send(s, { type: 'place', planet: 'ember', kind, x, y, dir })
    }
    const dispense = (x: number, y: number, item: string) => {
      s = send(s, { type: 'configure', planet: 'ember', x, y, item })
    }
    // smelter beetle at (6,1): ore dispenser, coal dispenser above it, output to intake
    place('harness', 6, 1, 1); place('dispenser', 4, 1, 1); dispense(4, 1, 'ore'); place('belt', 5, 1, 1)
    place('dispenser', 6, 0, 2); dispense(6, 0, 'coal'); place('intake', 7, 1, 1)
    s = send(s, { type: 'configure', planet: 'ember', x: 6, y: 1, recipe: 'smelt' })
    s = send(s, { type: 'rig', creatureId: beetle.id, x: 6, y: 1 })
    s = structuredClone(s)
    s.planets.ember.stock.ore = 0
    s = send(s, { type: 'configure', planet: 'ember', x: 2, y: 0, bait: 'ore' })
    // The player (or bot) reloads the unarmed trap whenever the stock can pay the bait cost.
    for (let i = 0; i < 25 * 6; i += 1) {
      s = runTicks(s, DEFS, 200)
      const trap = s.planets.ember.buildings.find((b) => b.kind === 'trap' && b.x === 2 && b.y === 0)
      if (trap?.kind !== 'trap' || trap.armed || trap.buffer >= 3 || (s.planets.ember.stock.ore ?? 0) < 3 - trap.buffer) continue
      s = send(s, { type: 'loadBait', planet: 'ember', x: 2, y: 0, qty: 3 - trap.buffer })
    }
    const beetles = s.creatures.filter((c) => c.species === 'beetle').length
    expect(beetles).toBeGreaterThan(1)
    expect(mole.id).toBeGreaterThan(0)
  })
})

describe('self-feeding on its own food (GAME_DESIGN 5.2)', () => {
  /** A caught mole rigged on a coal seam with no feed line at all. */
  function loneCoalMole(): GameState {
    let s = rigFirstMoleOnOre()
    s = send(s, { type: 'unrig', creatureId: s.creatures[0].id })
    s = structuredClone(s)
    s.planets.ember.stock = { coal: 10, ore: 10 }
    s = send(s, { type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 2, dir: 1 })
    return send(s, { type: 'rig', creatureId: s.creatures[0].id, x: 1, y: 2 })
  }

  it('a mole on a coal seam stays well fed with no feed line, even with its output blocked', () => {
    const s = runTicks(loneCoalMole(), DEFS, 600 * 30) // 30 minutes, nothing in front of the harness
    expect(s.creatures[0].feed).toBeGreaterThan(DEFS.tuning.hunger.wellFedAboveUnits)
  })

  it('a mole on an ore vein with no feed line still goes hungry and stops', () => {
    let s = rigFirstMoleOnOre()
    s = send(s, { type: 'remove', planet: 'ember', x: 0, y: 5 })
    s = runTicks(s, DEFS, 600 * 30)
    expect(s.creatures[0].feed).toBe(0)
  })
})

describe('relief is announced', () => {
  it('emits a relief event naming what arrived', () => {
    let s = structuredClone(rigFirstMoleOnOre())
    s.planets.ember.stock = {}
    const seen: number[] = []
    for (let i = 0; i < DEFS.tuning.pen.reliefTicks! + 1 && seen.length === 0; i += 1) {
      s = runTicks(s, DEFS, 1)
      for (const e of s.events) if (e.type === 'relief') seen.push(e.qty)
    }
    expect(seen).toEqual([DEFS.tuning.pen.reliefAmount])
  })
})
