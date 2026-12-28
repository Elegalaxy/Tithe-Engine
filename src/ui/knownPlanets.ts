// Planets the UI lists: those already unlocked, or whose `unlockTier` the tribute tier has reached, so a
// later world (Rime) gets no tab and no manifest until it is charted. Mire is always listed (shown locked).

import { PLANET_IDS } from '../sim/types.ts'
import type { Defs, GameState, PlanetId } from '../sim/types.ts'

export function knownPlanets(state: GameState, defs: Defs): PlanetId[] {
  return PLANET_IDS.filter((id) => state.planets[id].unlocked || state.tribute.tier >= (defs.planets[id].unlockTier ?? 1))
}
