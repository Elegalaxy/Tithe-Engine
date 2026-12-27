// The harness upgrade row of the Inspector: what tier 2 costs and why it cannot be bought yet.
// The sim's upgradeHarness command stays the source of truth; this only words it.

import { missingItem } from '../sim/grid.ts'
import type { Defs, GameState, PlanetId } from '../sim/types.ts'
import { costText } from './canvas/input.ts'
import { itemName } from './penView.ts'

export type UpgradeView = { cost: string; reason: string | null }

/** Null until tier 2 is permitted (the tier 1 tribute is complete). */
export function upgradeView(state: GameState, defs: Defs, planet: PlanetId): UpgradeView | null {
  if (!state.flags.tier1Complete) return null
  const { upgradeCost, upgradeEssence } = defs.tuning.harness
  const cost = `${costText(defs, upgradeCost)}, ${upgradeEssence} essence`
  const missing = missingItem(state.planets[planet].stock, upgradeCost, defs.itemOrder)
  if (missing !== null) return { cost, reason: `Needs ${missing.amount} more ${itemName(defs, missing.item)} in ${defs.planets[planet].name} stock` }
  const short = upgradeEssence - state.essence
  return { cost, reason: short > 0 ? `Needs ${short} more essence (retire a creature)` : null }
}
