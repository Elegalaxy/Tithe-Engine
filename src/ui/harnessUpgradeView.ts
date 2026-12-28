// The harness upgrade row of the Inspector: what the next tier costs and why it cannot be bought yet.
// The sim's upgradeHarness command stays the source of truth; this only words it.

import { missingItem } from '../sim/grid.ts'
import { tierCompleted } from '../sim/harness.ts'
import type { Defs, GameState, HarnessTier, PlanetId } from '../sim/types.ts'
import { costText } from './canvas/input.ts'
import { itemName } from './penView.ts'

export type UpgradeView = { to: number; cost: string; reason: string | null }

/** The upgrade of a harness at `tier`, or null when there is none or its tribute tier is not complete. */
export function upgradeView(state: GameState, defs: Defs, planet: PlanetId, tier: HarnessTier = 1): UpgradeView | null {
  const up = defs.tuning.harness.upgrades[tier - 1]
  if (up === undefined || !tierCompleted(state, up.completedTier)) return null
  const to = tier + 1
  const cost = `${costText(defs, up.cost)}, ${up.essence} essence`
  const missing = missingItem(state.planets[planet].stock, up.cost, defs.itemOrder)
  if (missing !== null) return { to, cost, reason: `Needs ${missing.amount} more ${itemName(defs, missing.item)} in ${defs.planets[planet].name} stock` }
  const short = up.essence - state.essence
  return { to, cost, reason: short > 0 ? `Needs ${short} more essence (retire a creature)` : null }
}
