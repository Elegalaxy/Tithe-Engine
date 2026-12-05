// Assembles the Defs object the sim receives.

import type { Defs } from '../sim/types.ts'
import { BUILDINGS } from './buildings.ts'
import { ITEM_ORDER, ITEMS } from './items.ts'
import { PLANETS } from './planets.ts'
import { HARVEST_TICKS, RECIPES } from './recipes.ts'
import { SPECIES } from './species.ts'
import { TUNING } from './tuning.ts'

export const DEFS: Defs = {
  buildings: BUILDINGS,
  items: ITEMS,
  itemOrder: ITEM_ORDER,
  species: SPECIES,
  recipes: RECIPES,
  harvestTicks: HARVEST_TICKS,
  planets: PLANETS,
  tuning: TUNING,
}
