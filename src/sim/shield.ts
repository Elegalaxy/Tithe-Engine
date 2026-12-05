// Shield, tribute progress, the Assessors' cut, lockdown and the tier-1 end (plan Step 13, GAME_DESIGN 11).
// Shield is stored in integer units (SHIELD_UNITS_PER_POINT per point), 0 .. 100 points.
//   Grace: nothing here drains, cuts or locks down until `flags.landedOnMire` (cargo in flight is no one's stock).
//   Drain: tuning.shield.drainUnitsPerTick[tier - 1] every tick (tier 1 = 600 ticks per point).
//   Seals: `addTribute` (called by the altar) adds shieldPerGood points, clamped at 100; tribute counts when full.
//   Warnings: `shieldWarning` when the shield falls from at/above 50 or 25 points to below it.
//   Cut: while below 25 points `cutTimer` counts ticks; at cutIntervalTicks it takes cutPercent (floor, min 1) of
//     Ember's largest stack (ties by item order; items with a tributeTier, i.e. seals, are never taken), then resets.
//     At 25 points or more the timer resets to 0.
//   Lockdown: starts at 0 units, ends at lockdownEndsAtPoints or more (hysteresis); harness workPct reads it.
//   Tier 1 ends when offeredTotal reaches tiers[0].needed: tribute.tier 2, +bonusSlotsPerPlanet slots on each
//     planet, `flags.tier1Complete` (unlocks harness tier 2 in Step 14), milestone `tier1`. Applied once.
//   `tuning.shield.enabled` off skips drain, warnings, cut and lockdown (tribute still counts).

import { SHIELD_MAX_POINTS, SHIELD_UNITS_PER_POINT } from './constants.ts'
import type { Defs, GameState, PlanetId } from './types.ts'

const PLANETS: PlanetId[] = ['ember', 'mire']

export function shieldPoints(state: GameState): number {
  return state.shield.units / SHIELD_UNITS_PER_POINT
}

/** Drain per tick in units for the current tribute tier (0 during grace). */
export function shieldDrainPerTick(state: GameState, defs: Defs): number {
  const list = defs.tuning.shield.drainUnitsPerTick
  if (!state.flags.landedOnMire || list.length === 0) return 0
  return list[Math.min(Math.max(state.tribute.tier, 1), list.length) - 1] ?? 0
}

/** Seals still needed for tier 1 (0 once complete). */
export function tier1Remaining(state: GameState, defs: Defs): number {
  const needed = defs.tuning.tiers[0]?.needed ?? 0
  return state.flags.tier1Complete ? 0 : Math.max(0, needed - state.tribute.offeredTotal)
}

/** Called by the altar for each accepted good of `goodTier`: adds shield, clamped at the maximum. */
export function addTribute(state: GameState, defs: Defs, goodTier: number): void {
  const points = defs.tuning.tiers?.[goodTier - 1]?.shieldPerGood ?? defs.tuning.shield?.sealShieldPoints ?? 0
  const max = SHIELD_MAX_POINTS * SHIELD_UNITS_PER_POINT
  state.shield.units = Math.min(max, state.shield.units + points * SHIELD_UNITS_PER_POINT)
}

function applyCut(state: GameState, defs: Defs): void {
  const stock = state.planets.ember.stock
  let best: string | null = null
  let bestQty = 0
  for (const item of defs.itemOrder) {
    if (defs.items[item]?.tributeTier !== undefined) continue
    const qty = stock[item] ?? 0
    if (qty > bestQty) {
      best = item
      bestQty = qty
    }
  }
  if (best === null) return
  const take = Math.min(bestQty, Math.max(1, Math.floor((bestQty * defs.tuning.shield.cutPercent) / 100)))
  stock[best] = bestQty - take
  state.events.push({ type: 'cut', tick: state.tick, item: best, qty: take })
}

function stepDrain(state: GameState, defs: Defs): void {
  const cfg = defs.tuning.shield
  const sh = state.shield
  const prev = sh.units
  sh.units = Math.max(0, prev - shieldDrainPerTick(state, defs))
  for (const at of cfg.warnAtPoints) {
    const t = at * SHIELD_UNITS_PER_POINT
    if (prev >= t && sh.units < t) state.events.push({ type: 'shieldWarning', tick: state.tick, atPoints: at })
  }
  if (sh.units < cfg.cutBelowPoints * SHIELD_UNITS_PER_POINT) {
    sh.cutTimer += 1
    if (sh.cutTimer >= cfg.cutIntervalTicks) {
      sh.cutTimer = 0
      applyCut(state, defs)
    }
  } else {
    sh.cutTimer = 0
  }
  if (!sh.lockdown && sh.units <= 0) {
    sh.lockdown = true
    state.events.push({ type: 'lockdown', tick: state.tick, active: true })
  } else if (sh.lockdown && sh.units >= cfg.lockdownEndsAtPoints * SHIELD_UNITS_PER_POINT) {
    sh.lockdown = false
    state.events.push({ type: 'lockdown', tick: state.tick, active: false })
  }
}

/** Completes tier 1 once enough seals were offered (also used by offline catch-up). */
export function checkTier1(state: GameState, defs: Defs): void {
  const tier = defs.tuning.tiers?.[0]
  if (tier === undefined || state.flags.tier1Complete || state.tribute.offeredTotal < tier.needed) return
  state.flags.tier1Complete = true
  state.tribute.tier = 2
  for (const id of PLANETS) state.planets[id].slots += tier.bonusSlotsPerPlanet
  state.milestones.tier1 = state.tick
  state.events.push({ type: 'tierComplete', tick: state.tick, tier: 1 })
  state.events.push({ type: 'milestone', tick: state.tick, id: 'tier1' })
}

/** Shield and tribute hook, run after the ship each tick. Mutates `state`. */
export function stepShield(state: GameState, defs: Defs): void {
  if (defs.tuning.shield?.enabled === true && state.flags.landedOnMire) stepDrain(state, defs)
  checkTier1(state, defs)
}
