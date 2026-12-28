// Rime has no tab or manifest until the tribute tier charts it; Mire is always listed.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { TIER3_UNLOCK } from '../content/release.ts'
import { createGame } from '../sim/game.ts'
import { knownPlanets } from './knownPlanets.ts'

describe('knownPlanets', () => {
  it('leaves Rime out at tribute tiers 1 to 3 and past the tier table', () => {
    const s = createGame(DEFS, 'dark')
    for (const tier of [1, 2, 3, 4]) {
      s.tribute.tier = tier
      expect(knownPlanets(s, DEFS)).toEqual(['ember', 'mire'])
    }
    s.tribute.tier = TIER3_UNLOCK
    expect(knownPlanets(s, DEFS)).toEqual(['ember', 'mire', 'rime'])
  })
})
