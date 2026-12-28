// Recipes (GAME_DESIGN 9 base cycles: smelt 8 s, render 10 s, stamp 6 s, weave 8 s, harvest 6 s; 10 ticks per second).
// Tier 2: cure 8 s (moth, Mire) and cast 10 s (beetle, Ember); both locked until tribute tier 2.
// Tier 3: wrap 8 s (spider, Rime) and enshrine 10 s (beetle, Ember); both locked until TIER3_UNLOCK.

import type { RecipeDef, RecipeId } from '../sim/types.ts'
import { TIER3_UNLOCK } from './release.ts'

export const RECIPES: Record<RecipeId, RecipeDef> = {
  smelt: { id: 'smelt', name: 'Smelt', inputs: { ore: 2 }, output: 'ingot', baseTicks: 80 },
  render: { id: 'render', name: 'Render', inputs: { coal: 6 }, output: 'fuel', baseTicks: 100 },
  stamp: { id: 'stamp', name: 'Stamp', inputs: { ingot: 3, cloth: 1 }, output: 'seal', baseTicks: 60 },
  weave: { id: 'weave', name: 'Weave', inputs: { spores: 3 }, output: 'cloth', baseTicks: 80 },
  cure: { id: 'cure', name: 'Cure', inputs: { spores: 4 }, output: 'resin', baseTicks: 80, unlockTier: 2 },
  cast: { id: 'cast', name: 'Cast', inputs: { seal: 1, resin: 1, coal: 30 }, output: 'censer', baseTicks: 100, unlockTier: 2 },
  wrap: { id: 'wrap', name: 'Wrap', inputs: { salt: 4, cloth: 2 }, output: 'shroud', baseTicks: 80, unlockTier: TIER3_UNLOCK },
  enshrine: { id: 'enshrine', name: 'Enshrine', inputs: { censer: 1, shroud: 1 }, output: 'reliquary', baseTicks: 100, unlockTier: TIER3_UNLOCK },
}

/** GAME_DESIGN 9: mole and grub harvest cycle, 6 s. */
export const HARVEST_TICKS = 60
