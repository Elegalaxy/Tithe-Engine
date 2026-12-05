// Ledger strip logic (UI_DESIGN section 2), pure. The Assessors' account has five stages:
// grace (no landing yet, no levy), standing (>= the first warning), notice (below it),
// levy (below the cut line) and lockdown (`state.shield.lockdown`, which wins over the
// points). Thresholds come from `defs.tuning.shield`; nothing is hard-coded here.

import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import type { Defs, GameState } from '../sim/types.ts'

export type LedgerStage = 'grace' | 'standing' | 'notice' | 'levy' | 'lockdown'

/** Shield as points (units / SHIELD_UNITS_PER_POINT), fractional. */
export function shieldPoints(state: GameState): number {
  return state.shield.units / SHIELD_UNITS_PER_POINT
}

/** The first (highest) warning threshold: below it the account is in arrears. */
export function noticeBelowPoints(defs: Defs): number {
  return Math.max(...defs.tuning.shield.warnAtPoints)
}

export function ledgerStage(state: GameState, defs: Defs): LedgerStage {
  if (state.shield.lockdown) return 'lockdown'
  if (!state.flags.landedOnMire) return 'grace'
  const points = shieldPoints(state)
  if (points < defs.tuning.shield.cutBelowPoints) return 'levy'
  if (points < noticeBelowPoints(defs)) return 'notice'
  return 'standing'
}

/** Seals offered against the current tier's quota (the last tier's quota once past the table). */
export function tributeProgress(state: GameState, defs: Defs): { offered: number; needed: number } {
  const tiers = defs.tuning.tiers
  const tier = tiers[Math.min(Math.max(state.tribute.tier, 1), tiers.length) - 1]
  return { offered: state.tribute.offered, needed: tier?.needed ?? 0 }
}

/** Stamp words per stage, in the Assessors' voice. */
export function stampText(stage: LedgerStage, defs: Defs): string {
  switch (stage) {
    case 'grace':
      return 'GRACE - NO LEVY UNTIL MIRE IS REACHED'
    case 'standing':
      return 'IN GOOD STANDING'
    case 'notice':
      return 'NOTICE OF ARREARS'
    case 'levy':
      return 'LEVY IN FORCE'
    case 'lockdown':
      return `LOCKDOWN - ALL OUTPUT HALVED UNTIL ${defs.tuning.shield.lockdownEndsAtPoints}`
  }
}

/** Short stamp word for the 56px compact bar. */
export function stampShort(stage: LedgerStage): string {
  switch (stage) {
    case 'grace':
      return 'GRACE'
    case 'standing':
      return 'STANDING'
    case 'notice':
      return 'NOTICE'
    case 'levy':
      return 'LEVY'
    case 'lockdown':
      return 'LOCKDOWN'
  }
}
