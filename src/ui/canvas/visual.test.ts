// Tests for the canvas visual rules: feed arcs, hunger looks, rib phase, structure signature.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../../content/index.ts'
import { applyCommand } from '../../sim/commands.ts'
import { runTicks } from '../../sim/tick.ts'
import { newGameState } from '../store.ts'
import { beltPhase, feedSegments, hungerVisual, hungerVisualFor, structureSignature } from './visual.ts'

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
