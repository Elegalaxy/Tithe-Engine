// Offline shield drain at tier 3 with the real content (rime-tier-3 plan, P3-8; GAME_DESIGN 15 D7):
// 8 h away drains about 72 points both before and after the first landing on Rime.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../src/content/index.ts'
import { SHIELD_UNITS_PER_POINT, TICKS_PER_SECOND } from '../src/sim/constants.ts'
import { createGame } from '../src/sim/game.ts'
import { applyOffline } from '../src/sim/offline.ts'
import { shieldDrainPerTick } from '../src/sim/shield.ts'
import type { GameState } from '../src/sim/types.ts'

const EIGHT_HOURS = 8 * 3600 * TICKS_PER_SECOND

function atTier3(landedOnRime: boolean): GameState {
  const s = createGame(DEFS, 'offline-tier3')
  s.flags.landedOnMire = true
  s.flags.tier1Complete = true
  s.tribute.tier = 3
  s.planets.mire.unlocked = true
  s.planets.rime.unlocked = landedOnRime
  return s
}

describe('8 h offline at tier 3', () => {
  it.each([
    ['after the Rime landing (2/min at 7.5%)', true, 4],
    ['before the Rime landing (1.5/min at 10%)', false, 3],
  ])('drains 72 points %s', (_label, landed, unitsPerTick) => {
    const s = atTier3(landed)
    expect(shieldDrainPerTick(s, DEFS)).toBe(unitsPerTick)
    const { report, state } = applyOffline(s, DEFS, EIGHT_HOURS)
    expect(report.shieldDrained).toBe(72 * SHIELD_UNITS_PER_POINT)
    expect(state.shield.units).toBe(28 * SHIELD_UNITS_PER_POINT)
    expect(state.shield.lockdown).toBe(false)
  })
})
