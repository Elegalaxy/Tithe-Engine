// Item definitions. Order is the fixed tie order (Assessors' cut, GAME_DESIGN 11): coal, ore, spores, salt, ingot, cloth, resin, shroud, fuel, seal, censer, reliquary.

import type { ItemDef, ItemId } from '../sim/types.ts'
import { TIER3_UNLOCK } from './release.ts'

export const ITEM_ORDER: ItemId[] = ['coal', 'ore', 'spores', 'salt', 'ingot', 'cloth', 'resin', 'shroud', 'fuel', 'seal', 'censer', 'reliquary']

export const ITEMS: Record<ItemId, ItemDef> = {
  coal: { id: 'coal', name: 'Coal' },
  ore: { id: 'ore', name: 'Ore' },
  spores: { id: 'spores', name: 'Spores' },
  salt: { id: 'salt', name: 'Salt', unlockTier: TIER3_UNLOCK },
  ingot: { id: 'ingot', name: 'Ingot' },
  cloth: { id: 'cloth', name: 'Cloth' },
  resin: { id: 'resin', name: 'Resin', unlockTier: 2 },
  shroud: { id: 'shroud', name: 'Shroud', unlockTier: TIER3_UNLOCK },
  fuel: { id: 'fuel', name: 'Fuel' },
  // GAME_DESIGN 11: tier-1 tribute good.
  seal: { id: 'seal', name: 'Seal', tributeTier: 1 },
  // GAME_DESIGN 11: tier-2 tribute good.
  censer: { id: 'censer', name: 'Censer', tributeTier: 2, unlockTier: 2 },
  // GAME_DESIGN 11: tier-3 tribute good.
  reliquary: { id: 'reliquary', name: 'Reliquary', tributeTier: 3, unlockTier: TIER3_UNLOCK },
}
