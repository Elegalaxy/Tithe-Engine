// Tests for the renderer's item easing: stepping, snapping, speed scaling and cleanup.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../../content/index.ts'
import { newGameState } from '../store.ts'
import { runTicks } from '../../sim/tick.ts'
import { createItemMotion, maxTravel, slotTarget, stepToward } from './itemMotion.ts'

const PERIOD = DEFS.tuning.logistics.beltStepTicks

describe('itemMotion', () => {
  it('places slots in the back and front half of the tile along dir', () => {
    expect(slotTarget(2, 3, 1, 0)).toEqual({ x: 2.25, y: 3.5 })
    expect(slotTarget(2, 3, 1, 1)).toEqual({ x: 2.75, y: 3.5 })
    expect(slotTarget(2, 3, 0, 1)).toEqual({ x: 2.5, y: 3.25 })
  })

  it('moves at most maxDist, and snaps when it would arrive or is far away', () => {
    const t = { x: 1, y: 0 }
    expect(stepToward({ x: 0, y: 0 }, t, 0.25)).toEqual({ x: 0.25, y: 0 })
    expect(stepToward({ x: 0.9, y: 0 }, t, 0.25)).toEqual(t)
    expect(stepToward({ x: -5, y: 0 }, t, 0.25)).toEqual(t)
  })

  it('travels half a tile per belt period and scales with speed; paused is frozen', () => {
    expect(maxTravel(300, 1, 3)).toBeCloseTo(0.5)
    expect(maxTravel(300, 4, 3)).toBeCloseTo(2)
    expect(maxTravel(100, 0, 3)).toBe(0)
  })

  it('tracks belt items, glides them, freezes when paused and forgets removed ones', () => {
    let s = newGameState(DEFS, 'beltDemo')
    const motion = createItemMotion()
    s = runTicks(s, DEFS, 12)
    const first = motion.update(s.planets.ember, 16, 1, PERIOD)
    expect(first.length).toBeGreaterThan(0)
    const tracked = first[0]
    s = runTicks(s, DEFS, 3)
    const moved = motion.update(s.planets.ember, 16, 1, PERIOD).find((m) => m.id === tracked.id)
    expect(moved).toBeDefined()
    if (moved !== undefined) {
      expect(moved.pos.x).toBeGreaterThan(tracked.pos.x)
      expect(moved.pos.x - tracked.pos.x).toBeLessThan(0.5)
      // Paused: displayed positions do not change even though the target moved.
      s = runTicks(s, DEFS, 1)
      const frozen = motion.update(s.planets.ember, 16, 0, PERIOD).find((m) => m.id === tracked.id)
      expect(frozen?.pos).toEqual(moved.pos)
    }
    // Items that left the belts are forgotten.
    motion.update({ ...s.planets.ember, buildings: [] }, 16, 1, PERIOD)
    expect(motion.size()).toBe(0)
  })
})
