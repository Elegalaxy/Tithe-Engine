// Tests for the canvas visual rules: feed arcs, hunger looks, rib phase, structure signature.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../../content/index.ts'
import { applyCommand } from '../../sim/commands.ts'
import { runTicks } from '../../sim/tick.ts'
import { newGameState } from '../store.ts'
import type { Trap } from '../../sim/types.ts'
import { beltPhase, feedSegments, hungerVisual, hungerVisualFor, structureSignature, trapLook } from './visual.ts'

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
