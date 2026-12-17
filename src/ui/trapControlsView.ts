// Pure view-model helpers for the trap Inspector controls (TB5): why Load bait cannot act, how much it
// moves, what Remove refunds. Reasons mirror the sim's own checks (commands.ts loadBait) and are
// worded through `reasonText`; the refund uses the sim's `removeRefund`. No React, no DOM.

import { removeRefund } from '../sim/grid.ts'
import type { Defs, GameState, PlanetId, Trap } from '../sim/types.ts'
import { reasonText } from './blockReason.ts'
import { costText } from './canvas/input.ts'
import { itemName } from './penView.ts'

/**
 * Why Load bait cannot act on this trap right now, or null. Same checks and order as the sim's
 * `loadBait` (commands.ts), worded through `reasonText`.
 */
export function loadBaitReason(state: GameState, defs: Defs, planet: PlanetId, trap: Trap): string | null {
  if (trap.bait === null) return reasonText('no bait set', defs)
  if (defs.tuning.trap.bufferCap - trap.buffer <= 0) return reasonText('bait full', defs)
  if ((state.planets[planet].stock[trap.bait] ?? 0) <= 0) return reasonText(`no ${trap.bait} in stock`, defs)
  return null
}

/** How many bait a Load bait press moves now (fills to the cap, limited by stock), and what is in stock. */
export function loadBaitPlan(state: GameState, defs: Defs, planet: PlanetId, trap: Trap): { take: number; have: number } {
  if (trap.bait === null) return { take: 0, have: 0 }
  const have = state.planets[planet].stock[trap.bait] ?? 0
  return { take: Math.max(0, Math.min(defs.tuning.trap.bufferCap - trap.buffer, have)), have }
}

/** Bait a removal returns to stock: the buffer plus the batch an armed trap already took (sim `heldItems`). */
export function trapHeldBait(defs: Defs, trap: Trap): number {
  return trap.bait === null ? 0 : trap.buffer + (trap.armed ? defs.tuning.trap.baitCost : 0)
}

/** What Remove refunds for a trap: the sim's `removeRefund` (free traps refund no cost) plus held bait. */
export function trapRefundText(state: GameState, defs: Defs, planet: PlanetId, trap: Trap): string {
  const cost = removeRefund(state, defs, planet, 'trap')
  const held = trapHeldBait(defs, trap)
  const parts: string[] = []
  const costPart = costText(defs, cost)
  if (costPart !== 'Free') parts.push(costPart)
  if (held > 0 && trap.bait !== null) parts.push(`${held} ${itemName(defs, trap.bait)}`)
  return parts.length === 0 ? 'Refunds nothing' : `Refunds ${parts.join(' and ')}`
}
