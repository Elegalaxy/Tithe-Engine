// Items the UI lists: `defs.itemOrder` without those whose `unlockTier` the tribute tier has not reached,
// so tier-1 screens never show tier-2 goods. Used by the stock rows, the top-bar chips, the dispenser and
// filter selects and the manifest "Add item".

import type { Defs, GameState, ItemId } from '../sim/types.ts'

export function itemOrder(state: GameState, defs: Defs): ItemId[] {
  return defs.itemOrder.filter((id) => state.tribute.tier >= (defs.items[id]?.unlockTier ?? 1))
}
