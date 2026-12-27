// Species (GAME_DESIGN 9). feedBaseTenths: mole 10, grub 10, beetle 15, moth 15 (plan section 4; GAME_DESIGN 5.2 bases 1 / 1.5).
// penDrops (D2): mole alternates coal and ore, grub drops spores.

import type { SpeciesDef, SpeciesId } from '../sim/types.ts'

export const SPECIES: Record<SpeciesId, SpeciesDef> = {
  mole: {
    id: 'mole',
    name: 'Cinder mole',
    planet: 'ember',
    role: 'harvester',
    diet: 'coal',
    bait: 'coal',
    feedBaseTenths: 10,
    recipes: [],
    penDrops: ['coal', 'ore'],
  },
  beetle: {
    id: 'beetle',
    name: 'Furnace beetle',
    planet: 'ember',
    role: 'processor',
    diet: 'coal',
    bait: 'ore',
    feedBaseTenths: 15,
    recipes: ['smelt', 'render', 'stamp', 'cast'],
    penDrops: [],
  },
  grub: {
    id: 'grub',
    name: 'Spore grub',
    planet: 'mire',
    role: 'harvester',
    diet: 'spores',
    bait: 'coal',
    feedBaseTenths: 10,
    recipes: [],
    penDrops: ['spores'],
  },
  moth: {
    id: 'moth',
    name: 'Spinner moth',
    planet: 'mire',
    role: 'processor',
    diet: 'spores',
    bait: 'spores',
    feedBaseTenths: 15,
    recipes: ['weave', 'cure'],
    defaultRecipe: 'weave',
    penDrops: [],
  },
}
