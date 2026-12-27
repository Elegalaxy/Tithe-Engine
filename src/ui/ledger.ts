// Ledger strip logic (UI_DESIGN section 2), pure. The Assessors' account has five stages:
// grace (no landing yet, no levy), standing (>= the first warning), notice (below it),
// levy (below the cut line) and lockdown (`state.shield.lockdown`, which wins over the
// points). Thresholds come from `defs.tuning.shield`; nothing is hard-coded here.

import { SHIELD_UNITS_PER_POINT, TICKS_PER_SECOND } from '../sim/constants.ts'
import { shieldDrainPerTick, tierProgress } from '../sim/shield.ts'
import type { Defs, GameState, ItemId } from '../sim/types.ts'
import type { TierRewards } from './copy.ts'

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

/** A tribute good's plural, lower case ("seals"). */
export function goodsName(defs: Defs, good: ItemId): string {
  return `${(defs.items[good]?.name ?? good).toLowerCase()}s`
}

/** The same with a capital, for the start of a label ("Seals remitted"). */
export function goodsLabel(defs: Defs, good: ItemId): string {
  const name = goodsName(defs, good)
  return name.charAt(0).toUpperCase() + name.slice(1)
}

/** What completing tribute `tier` grants, from the tier table (harness tier 2 comes with tier 1). */
export function tierRewards(defs: Defs, tier: number): TierRewards {
  const entry = defs.tuning.tiers[tier - 1]
  return {
    harnessTier: tier === 1 ? 2 : undefined,
    penSlots: entry?.bonusSlotsPerPlanet,
    shipCapacity: entry?.shipCapacity,
    expandGrid: entry?.expandGrid,
  }
}

/** The current tier's good offered against its quota (the last tier's once past the table). */
export function tributeProgress(state: GameState, defs: Defs): { offered: number; needed: number; goods: string } {
  const { good, offered, needed } = tierProgress(state, defs)
  return { offered, needed, goods: goodsName(defs, good) }
}

/** Shield points lost per minute at the current tribute tier (0 during grace). */
export function drainPerMinute(state: GameState, defs: Defs): number {
  return (shieldDrainPerTick(state, defs) * TICKS_PER_SECOND * 60) / SHIELD_UNITS_PER_POINT
}

/** Ticks until the next cut while the shield is below the cut line (and the account is live), else null. */
export function nextLevyTicks(state: GameState, defs: Defs): number | null {
  const cfg = defs.tuning.shield
  if (!cfg.enabled || !state.flags.landedOnMire) return null
  if (shieldPoints(state) >= cfg.cutBelowPoints) return null
  return Math.max(0, cfg.cutIntervalTicks - state.shield.cutTimer)
}

/** Drain as text: "-1/min", "-1.5/min", or "no drain" in grace. */
export function drainText(perMinute: number): string {
  if (perMinute <= 0) return 'no drain'
  return `-${Math.round(perMinute * 10) / 10}/min`
}

/** Stamp words per stage, in the Assessors' voice. `nextLevy` (a clock text) is appended in the levy stage. */
export function stampText(stage: LedgerStage, defs: Defs, nextLevy: string | null = null): string {
  switch (stage) {
    case 'grace':
      return 'GRACE - NO LEVY UNTIL MIRE IS REACHED'
    case 'standing':
      return 'IN GOOD STANDING'
    case 'notice':
      return 'NOTICE OF ARREARS'
    case 'levy':
      return nextLevy === null ? 'LEVY IN FORCE' : `LEVY IN FORCE - NEXT IN ${nextLevy}`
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
