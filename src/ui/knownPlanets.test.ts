// Rime has no tab or manifest until the tribute tier charts it; Mire is always listed.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { TIER3_UNLOCK } from '../content/release.ts'
import { createGame } from '../sim/game.ts'
import { knownPlanets } from './knownPlanets.ts'

describe('knownPlanets', () => {
  it('lists Rime from tribute tier 3 on, not before', () => {
    const s = createGame(DEFS, 'dark')
    for (const tier of [1, 2]) {
      s.tribute.tier = tier
      expect(knownPlanets(s, DEFS)).toEqual(['ember', 'mire'])
    }
    for (const tier of [TIER3_UNLOCK, 4]) {
      s.tribute.tier = tier
      expect(knownPlanets(s, DEFS)).toEqual(['ember', 'mire', 'rime'])
    }
  })
})
