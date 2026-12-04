// Recipes (GAME_DESIGN 9 base cycles: smelt 8 s, render 10 s, stamp 6 s, weave 8 s, harvest 6 s; 10 ticks per second).

import type { RecipeDef, RecipeId } from '../sim/types.ts'

export const RECIPES: Record<RecipeId, RecipeDef> = {
  smelt: { id: 'smelt', name: 'Smelt', inputs: { ore: 2 }, output: 'ingot', baseTicks: 80 },
  render: { id: 'render', name: 'Render', inputs: { coal: 3 }, output: 'fuel', baseTicks: 100 },
  stamp: { id: 'stamp', name: 'Stamp', inputs: { ingot: 1, cloth: 1 }, output: 'seal', baseTicks: 60 },
  weave: { id: 'weave', name: 'Weave', inputs: { spores: 3 }, output: 'cloth', baseTicks: 80 },
}

/** GAME_DESIGN 9: mole and grub harvest cycle, 6 s. */
export const HARVEST_TICKS = 60
