// Item definitions. Order is the fixed tie order (Assessors' cut, GAME_DESIGN 11): coal, ore, spores, ingot, cloth, fuel, seal.

import type { ItemDef, ItemId } from '../sim/types.ts'

export const ITEM_ORDER: ItemId[] = ['coal', 'ore', 'spores', 'ingot', 'cloth', 'fuel', 'seal']

export const ITEMS: Record<ItemId, ItemDef> = {
  coal: { id: 'coal', name: 'Coal' },
  ore: { id: 'ore', name: 'Ore' },
  spores: { id: 'spores', name: 'Spores' },
  ingot: { id: 'ingot', name: 'Ingot' },
  cloth: { id: 'cloth', name: 'Cloth' },
  fuel: { id: 'fuel', name: 'Fuel' },
  // GAME_DESIGN 11: tier-1 tribute good.
  seal: { id: 'seal', name: 'Seal', tributeTier: 1 },
}
