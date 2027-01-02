// Tests for the canvas visual rules: feed arcs, hunger looks, rib phase, belt curves, structure signature.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../../content/index.ts'
import { applyCommand } from '../../sim/commands.ts'
import { runTicks } from '../../sim/tick.ts'
import { newGameState } from '../store.ts'
import type { Building, Creature, Trap } from '../../sim/types.ts'
import { createGame } from '../../sim/game.ts'
import { beltBend, beltPhase, feedSegments, ghostPorts, hungerVisual, hungerVisualFor, itemMark, structureSignature, tileDiscs, trapLook } from './visual.ts'
import type { Disc } from './visual.ts'

describe('feedSegments', () => {
  it('lights 4/4/3/2/1/0 arcs at 120000/90001/90000/60000/1/0 units', () => {
    expect([120000, 90001, 90000, 60000, 1, 0].map((f) => feedSegments(f, DEFS))).toEqual([4, 4, 3, 2, 1, 0])
  })
  it('clamps to 0..4', () => {
    expect(feedSegments(9_999_999, DEFS)).toBe(4)
    expect(feedSegments(-5, DEFS)).toBe(0)
  })
})

describe('hungerVisual', () => {
  it('draws dormant bodies hollow with no glow and no animation', () => {
    const v = hungerVisual('dormant')
    expect(v).toMatchObject({ hollow: true, glowAlpha: 0, animRate: 0, badge: 'dormant' })
  })
  it('keeps well-fed full and hungry dim, half speed, with a badge', () => {
    expect(hungerVisual('wellFed')).toMatchObject({ hollow: false, glowAlpha: 0.55, animRate: 1, badge: null })
    expect(hungerVisual('hungry')).toMatchObject({ hollow: false, glowAlpha: 0.2, animRate: 0.5, badge: 'hungry' })
  })
  it('maps feed to a state through the sim thresholds', () => {
    expect(hungerVisualFor(0, DEFS).state).toBe('dormant')
    expect(hungerVisualFor(1, DEFS).state).toBe('hungry')
    expect(hungerVisualFor(DEFS.tuning.hunger.feedMaxUnits, DEFS).state).toBe('wellFed')
  })
})

describe('beltPhase', () => {
  const period = DEFS.tuning.logistics.beltStepTicks * 100
  it('is frozen when stalled or when the flow clock is stopped', () => {
    expect(beltPhase(1234, period, true)).toBe(0)
    expect(beltPhase(0, period, false)).toBe(0)
  })
  it('advances and wraps inside [0, 1)', () => {
    const a = beltPhase(period / 4, period, false)
    expect(a).toBeGreaterThan(0)
    expect(a).toBeLessThan(1)
    for (const t of [1, 977, 123456]) {
      const v = beltPhase(t, period, false)
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
  })
})

describe('beltBend', () => {
  const atOf = (buildings: Building[]) => (x: number, y: number) => buildings.find((b) => b.x === x && b.y === y)

  it('curves a belt-to-belt corner and stays straight when fed from the back', () => {
    const s = newGameState(DEFS, 'routingDemo')
    const at = atOf(s.planets.ember.buildings)
    expect(beltBend(at, 8, 2, 2)).toBe(1)
    expect(beltBend(at, 4, 3, 1)).toBe(0)
  })

  it('curves the first belt leaving a splitter side', () => {
    const s = newGameState(DEFS, 'routingDemo')
    const at = atOf(s.planets.ember.buildings)
    expect(beltBend(at, 7, 2, 1)).toBe(1)
    expect(beltBend(at, 7, 4, 1)).toBe(-1)
  })

  it('stays straight when a splitter feeds the belt from the back', () => {
    const buildings: Building[] = [
      { id: 1, kind: 'splitter', x: 3, y: 3, dir: 1, status: 'idle', buf: null, rr: 0 },
      { id: 2, kind: 'belt', x: 3, y: 2, dir: 0, status: 'idle', slots: [null, null], stalled: false },
    ]
    expect(beltBend(atOf(buildings), 3, 2, 0)).toBe(0)
  })

  it('curves a belt fed from the side by a filter, dispenser or harness spout', () => {
    const filter: Building[] = [
      { id: 1, kind: 'filter', x: 4, y: 4, dir: 1, status: 'idle', filterItem: 'ore', buf: null },
      { id: 2, kind: 'belt', x: 4, y: 3, dir: 1, status: 'idle', slots: [null, null], stalled: false },
    ]
    expect(beltBend(atOf(filter), 4, 3, 1)).toBe(1)

    const dispenser: Building[] = [
      { id: 1, kind: 'dispenser', x: 2, y: 2, dir: 1, status: 'idle', item: 'coal', cooldown: 0 },
      { id: 2, kind: 'belt', x: 3, y: 2, dir: 0, status: 'idle', slots: [null, null], stalled: false },
    ]
    expect(beltBend(atOf(dispenser), 3, 2, 0)).toBe(-1)

    const harness: Building[] = [
      { id: 1, kind: 'harness', x: 5, y: 5, dir: 1, status: 'idle', tier: 2, creatureId: null, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: true },
      { id: 2, kind: 'belt', x: 5, y: 6, dir: 1, status: 'idle', slots: [null, null], stalled: false },
    ]
    expect(beltBend(atOf(harness), 5, 6, 1)).toBe(-1)
  })
})

describe('structureSignature', () => {
  const planet = (s: ReturnType<typeof newGameState>) => s.planets.ember

  it('changes on rotate and rig, not on item movement', () => {
    const base = newGameState(DEFS, 'ingotLine')
    const sig0 = structureSignature(planet(base))
    // Items moving along belts: tick the sim without touching structure.
    const moved = runTicks(base, DEFS, 3)
    expect(structureSignature(planet(moved))).toBe(sig0)

    const belt = planet(base).buildings.find((b) => b.kind === 'belt')
    expect(belt).toBeDefined()
    if (belt === undefined) return
    const rotated = applyCommand(base, DEFS, { type: 'rotate', planet: 'ember', x: belt.x, y: belt.y }).state
    expect(structureSignature(planet(rotated))).not.toBe(sig0)

    const harness = planet(base).buildings.find((b) => b.kind === 'harness')
    expect(harness).toBeDefined()
    if (harness === undefined || harness.kind !== 'harness') return
    const rigged = {
      ...base,
      planets: {
        ...base.planets,
        ember: {
          ...planet(base),
          buildings: planet(base).buildings.map((b) => (b.id === harness.id && b.kind === 'harness' ? { ...b, creatureId: 99 } : b)),
        },
      },
    }
    expect(structureSignature(planet(rigged))).not.toBe(sig0)
  })
})

describe('trapLook', () => {
  const cfg = DEFS.tuning.trap
  const trap = (patch: Partial<Trap>): Trap => ({ id: 1, kind: 'trap', x: 2, y: 0, dir: 0, status: 'idle', bait: null, buffer: 0, progress: 0, armed: false, ...patch })

  it('draws a dashed ring and no badge while no bait is chosen', () => {
    expect(trapLook(trap({}), cfg)).toMatchObject({ ring: 'dashed', progress: 0, badge: null, filled: 0, pips: cfg.bufferCap })
  })
  it('shows a track ring and the needs-bait badge while baited but unarmed', () => {
    expect(trapLook(trap({ bait: 'coal', buffer: 1, status: 'empty' }), cfg)).toMatchObject({ ring: 'track', badge: 'needsBait', filled: 1 })
  })
  it('sweeps the arc by progress / catchTicks while armed', () => {
    const look = trapLook(trap({ bait: 'coal', armed: true, status: 'ok', progress: cfg.catchTicks / 4, buffer: 3 }), cfg)
    expect(look).toMatchObject({ ring: 'arc', badge: null, filled: 3 })
    expect(look.progress).toBeCloseTo(0.25)
  })
  it('shows a full arc with the pen-full badge when the catch is held', () => {
    expect(trapLook(trap({ bait: 'coal', armed: true, status: 'blocked', progress: cfg.catchTicks, buffer: 6 }), cfg)).toMatchObject({ ring: 'arc', progress: 1, badge: 'penFull', filled: 6 })
  })
  it('clamps pips and progress', () => {
    const look = trapLook(trap({ bait: 'coal', armed: true, status: 'ok', progress: cfg.catchTicks * 3, buffer: 99 }), cfg)
    expect(look.filled).toBe(cfg.bufferCap)
    expect(look.progress).toBe(1)
  })
  it('puts a trap into the structure signature', () => {
    const a = structureSignature({ id: 'ember', buildings: [] })
    const b = structureSignature({ id: 'ember', buildings: [trap({})] })
    expect(a).not.toBe(b)
  })
})

describe('item marks', () => {
  const planet = createGame(DEFS, 'marks').planets.ember
  const deposit = DEFS.planets.ember.deposits[0]
  const base = { id: 1, x: deposit.x, y: deposit.y, dir: 0 as const, status: 'ok' as const }
  const harness = { ...base, kind: 'harness' as const, tier: 1 as const, creatureId: 1, recipe: null, input: {}, output: [], progress: 0, rr: 0 as const, side2: false }
  const creature = (species: string) => ({ species }) as Creature
  const speciesOf = (role: string, one: boolean) => Object.values(DEFS.species).find((s) => s.role === role && (!one || s.recipes.length === 1))!

  it('shows a harvester its deposit item and a processor its recipe output', () => {
    expect(itemMark(planet, harness, creature(speciesOf('harvester', false).id), DEFS)).toEqual({ kind: 'item', item: deposit.item })
    const processor = speciesOf('processor', true)
    expect(itemMark(planet, harness, creature(processor.id), DEFS)).toEqual({ kind: 'item', item: DEFS.recipes[processor.recipes[0]].output })
    expect(itemMark(planet, harness, undefined, DEFS)).toBeNull()
  })

  it('shows a filter its item and an Intake its limit, and nothing when unset', () => {
    const filter = { ...base, kind: 'filter' as const, filterItem: 'coal', buf: null }
    expect(itemMark(planet, filter, undefined, DEFS)).toEqual({ kind: 'item', item: 'coal' })
    expect(itemMark(planet, { ...filter, filterItem: null }, undefined, DEFS)).toBeNull()
    expect(itemMark(planet, { ...base, kind: 'intake', limit: 40 }, undefined, DEFS)).toEqual({ kind: 'limit', limit: 40 })
    expect(itemMark(planet, { ...base, kind: 'intake', limit: null }, undefined, DEFS)).toBeNull()
    expect(itemMark(planet, { ...base, kind: 'dispenser', item: 'coal', cooldown: 0 }, undefined, DEFS)).toBeNull()
  })

  it('marks splitter, filter and harness ghost ports, and leaves other kinds unmarked', () => {
    expect(ghostPorts('splitter', 1)).toEqual([
      { dir: 3, flow: 'in' },
      { dir: 0, flow: 'out' },
      { dir: 2, flow: 'out' },
    ])
    expect(ghostPorts('filter', 1)).toEqual([
      { dir: 3, flow: 'in' },
      { dir: 1, flow: 'out' },
      { dir: 0, flow: 'out' },
    ])
    expect(ghostPorts('harness', 1)).toEqual([
      { dir: 1, flow: 'out' },
      { dir: 3, flow: 'in' },
      { dir: 0, flow: 'in' },
      { dir: 2, flow: 'in' },
    ])
    expect(ghostPorts('harness', 1, true).find((p) => p.dir === 2)).toEqual({ dir: 2, flow: 'out' })
    expect(ghostPorts('belt', 1)).toEqual([])
    expect(ghostPorts('merger', 1)).toEqual([])
  })

  it.each([24, 29, 44, 64])('keeps badge, count and mark apart at %i px', (tile) => {
    const { badge, count, mark } = tileDiscs(tile)
    const apart = (a: Disc, b: Disc) => Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r
    expect(apart(badge, count)).toBe(true)
    expect(apart(badge, mark)).toBe(true)
    expect(apart(count, mark)).toBe(true)
  })
})
