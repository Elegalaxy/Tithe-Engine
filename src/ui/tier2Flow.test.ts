// Tier 2 end to end (tribute-tier-2 plan): a player-like run from "tier 1 done" to tier 2 through
// applyCommand with one furnace beetle and one moth, plus undo on the grown grid and offline catch-up
// across the tier completion.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { linesReceived } from '../content/assessors.ts'
import { parseSave, serialize } from '../persist/save.ts'
import { applyCommand } from '../sim/commands.ts'
import { createGame } from '../sim/game.ts'
import { applyOffline } from '../sim/offline.ts'
import { checkTiers, tierProgress } from '../sim/shield.ts'
import { shipCapacity } from '../sim/ship.ts'
import { runTicks } from '../sim/tick.ts'
import type { Command, Creature, Dir, GameState, PlanetId } from '../sim/types.ts'
import { endView } from './endView.ts'
import { unknownIds } from './session.ts'
import { tutorialView } from './tutorial.ts'
import { applyGroup, EMPTY_HISTORY, inverseOf, pushUndo, redoLast, undoLast } from './undo.ts'
import type { History } from './undo.ts'

const N: Dir = 0
const E: Dir = 1
const S: Dir = 2

function run(s: GameState, ...cmds: Command[]): GameState {
  let state = s
  for (const cmd of cmds) {
    const out = applyCommand(state, DEFS, cmd)
    expect(out.result, JSON.stringify(cmd)).toEqual({ ok: true })
    state = out.state
  }
  return state
}

const creature = (id: number, species: string, planet: PlanetId): Creature => ({
  id, species, planet, speed: 4, yield: 0, appetite: 4, feed: DEFS.tuning.hunger.feedMaxUnits, rig: null, dropProgress: 0, dropIndex: 0,
})

/** Tier 1 paid and dismissed, ship repaired and docked on Ember. */
function afterTier1(): GameState {
  const s = createGame(DEFS, 'tier2-flow')
  s.tribute.given.seal = 25
  s.flags.landedOnMire = true
  s.milestones.landedOnMire = 0
  s.milestones.firstSeal = 0
  s.planets.mire.unlocked = true
  s.ship.repaired = true
  checkTiers(s, DEFS)
  s.events = []
  s.flags.receiptSeen = 1
  return s
}

const place = (planet: PlanetId, kind: 'harness' | 'dispenser' | 'intake' | 'altar', x: number, y: number, dir: Dir): Command => ({
  type: 'place', planet, kind, x, y, dir,
})
const give = (planet: PlanetId, x: number, y: number, item: string): Command => ({ type: 'configure', planet, x, y, item })

/** One harness at (5,4) facing east with a dispenser on each listed input side and a sink in front. */
function station(planet: PlanetId, sink: 'intake' | 'altar', inputs: string[]): Command[] {
  const sides: [number, number, Dir][] = [[4, 4, E], [5, 3, S], [5, 5, N]]
  return [
    place(planet, 'harness', 5, 4, E),
    place(planet, sink, 6, 4, E),
    ...inputs.flatMap((item, i) => {
      const [x, y, dir] = sides[i]!
      return [place(planet, 'dispenser', x, y, dir), give(planet, x, y, item)]
    }),
  ]
}

function playable(): GameState {
  const s = afterTier1()
  Object.assign(s.planets.ember.stock, { coal: 1200, ore: 20, seal: 30, fuel: 60 })
  Object.assign(s.planets.mire.stock, { ingot: 20, spores: 400 })
  s.creatures = [creature(900, 'beetle', 'ember'), creature(901, 'moth', 'mire')]
  return run(
    s,
    ...station('mire', 'intake', ['spores']),
    { type: 'rig', creatureId: 901, x: 5, y: 4 },
    { type: 'configure', planet: 'mire', x: 5, y: 4, recipe: 'cure' },
    ...station('ember', 'altar', ['seal', 'resin', 'coal']),
    { type: 'rig', creatureId: 900, x: 5, y: 4 },
    { type: 'configure', planet: 'ember', x: 5, y: 4, recipe: 'cast' },
    { type: 'setManifest', from: 'ember', item: 'coal', qty: 0 },
    { type: 'setManifest', from: 'ember', item: 'ingot', qty: 0 },
    { type: 'setManifest', from: 'mire', item: 'cloth', qty: 20 },
    { type: 'setManifest', from: 'mire', item: 'resin', qty: 20 },
  )
}

describe('tier 2 played through commands', () => {
  it('goes from tier 1 done to 30 censers with one beetle and one moth, then grows and holds 60', () => {
    let s = playable()
    const stages: number[] = []
    for (let i = 0; i < 1500 && s.tribute.tier < 3; i += 1) {
      s = runTicks(s, DEFS, 20)
      const c = tutorialView(s).chapter
      if (c !== null && c.name === 'Censer') stages.push(c.step)
    }
    expect(s.tribute.tier).toBe(3)
    expect(s.tribute.given.censer).toBeGreaterThanOrEqual(30)
    expect(stages.length).toBeGreaterThan(0)
    expect(s.planets.ember.size).toEqual({ width: 12, height: 12 })
    expect(s.planets.mire.size).toEqual({ width: 12, height: 12 })
    expect(shipCapacity(s, DEFS)).toBe(60)
    run(s, { type: 'setManifest', from: 'mire', item: 'cloth', qty: 60 })
    expect(endView(s, DEFS).title).toBe('Second tithe received')
    // All five tier 2 lines, then the third account opens and its tutorial chapter starts.
    expect(linesReceived(s).map((l) => l.tier)).toEqual([2, 2, 2, 2, 2, 3])
    const tutorial = tutorialView(s)
    expect(tutorial.current === null ? null : tutorial.steps[tutorial.current]?.id).toBe('route')
    const saved = parseSave(serialize(s))
    expect(saved.ok && unknownIds(saved.state, DEFS)).toBeNull()
  })

  it('lets one beetle swap between Stamp and Cast without losing held items', () => {
    let s = playable()
    s = runTicks(s, DEFS, 60)
    const total = (st: GameState): number => {
      const h = st.planets.ember.buildings.find((b) => b.kind === 'harness')
      return (st.planets.ember.stock.coal ?? 0) + (h?.kind === 'harness' ? (h.input.coal ?? 0) : 0)
    }
    const before = total(s)
    s = run(s, { type: 'configure', planet: 'ember', x: 5, y: 4, recipe: 'stamp' })
    expect(s.planets.ember.stock.coal).toBe(before)
    run(s, { type: 'configure', planet: 'ember', x: 5, y: 4, recipe: 'cast' })
  })
})

describe('undo on the grown grid', () => {
  function act(s: GameState, h: History, cmd: Command): { s: GameState; h: History } {
    const out = applyGroup(s, DEFS, [cmd])
    if (!out.ok) throw new Error(out.reason)
    const inverse = inverseOf(s, cmd)
    expect(inverse).not.toBeNull()
    return {
      s: out.state,
      h: pushUndo(h, { label: cmd.type, forward: [cmd], inverse: out.inverse, idBefore: s.nextId, idAfter: out.state.nextId }),
    }
  }

  it('places, rotates, configures and removes a Cast harness in the new rows and takes it all back', () => {
    const start = afterTier1()
    start.tribute.given.censer = 30
    checkTiers(start, DEFS)
    Object.assign(start.planets.ember.stock, { coal: 50, ore: 50 })
    const at = { planet: 'ember' as const, x: 11, y: 11 }
    let cur: { s: GameState; h: History } = { s: start, h: EMPTY_HISTORY }
    for (const cmd of [
      place('ember', 'harness', 11, 11, E),
      { type: 'configure', ...at, recipe: 'cast' },
      { type: 'rotate', ...at },
      { type: 'remove', ...at },
    ] satisfies Command[]) cur = act(cur.s, cur.h, cmd)

    const removed = undoLast(cur.s, DEFS, cur.h)
    expect(removed.ok).toBe(true)
    expect(removed.state.planets.ember.buildings.find((b) => b.x === 11 && b.y === 11)).toMatchObject({ recipe: 'cast', dir: S })
    let back = removed
    for (let i = 0; i < 3; i += 1) back = undoLast(back.state, DEFS, back.history)
    expect(back.ok).toBe(true)
    expect(back.state.planets).toEqual(start.planets)
    let forward = back
    for (let i = 0; i < 4; i += 1) forward = redoLast(forward.state, DEFS, forward.history)
    expect(forward.ok).toBe(true)
    expect(forward.state.planets.ember.tiles[11 * 12 + 11]).toBeNull()
  })
})

describe('offline catch-up across the tier 2 completion', () => {
  it('completes the tier once, grows both planets and queues the second receipt', () => {
    const s = afterTier1()
    s.tribute.given.censer = 20
    s.tick = 6000
    s.planets.ember.flow = [
      { tick: 0, stock: {}, offered: { seal: 25, censer: 10 }, made: {}, used: {} },
      { tick: 6000, stock: {}, offered: { seal: 25, censer: 20 }, made: {}, used: {} },
    ]
    const { state, report } = applyOffline(s, DEFS, 36_000)
    expect(report.tiersCompleted).toEqual([2])
    expect(report.offered).toEqual({ censer: 60 })
    expect(state.tribute.tier).toBe(3)
    expect(state.planets.mire.size.height).toBe(12)
    expect(endView(state, DEFS).title).toBe('Second tithe received')
    expect(parseSave(serialize(state)).ok).toBe(true)
  })
})

describe('small display rules', () => {
  it('holds the tribute count at its quota after the last tier', () => {
    const state = createGame(DEFS, 'cap')
    state.tribute.tier = 4
    state.tribute.given.reliquary = 45
    expect(tierProgress(state, DEFS)).toMatchObject({ offered: 30, needed: 30 })
  })
})
