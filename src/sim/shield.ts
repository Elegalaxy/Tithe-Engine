// Shield, tribute progress, the Assessors' cut, lockdown and tier completion (plan Step 13, GAME_DESIGN 11).
// Shield is stored in integer units (SHIELD_UNITS_PER_POINT per point), 0 .. 100 points.
//   Grace: nothing here drains, cuts or locks down until `flags.landedOnMire` (cargo in flight is no one's stock).
//   Drain: tuning.shield.drainUnitsPerTick[tier - 1] every tick (tier 1 = 600 ticks per point). The tier used
//     (`drainTier`) stays one below a planet's `unlockTier` while that planet is charted but not yet landed on.
//   Seals: `addTribute` (called by the altar) adds shieldPerGood points, clamped at 100; tribute counts when full.
//   Warnings: `shieldWarning` when the shield falls from at/above 50 or 25 points to below it.
//   Cut: while below 25 points `cutTimer` counts ticks; at cutIntervalTicks it takes cutPercent (floor, min 1) of
//     every Ember stack, scarce goods included (one `cut` event per item, in item order; items with a tributeTier,
//     i.e. seals, are never taken), then resets.
//     At 25 points or more the timer resets to 0.
//   Lockdown: starts at 0 units, ends at lockdownEndsAtPoints or more (hysteresis); harness workPct reads it.
//   Tier n ends when `tribute.given[tiers[n - 1].good]` reaches its needed count: tribute.tier n + 1,
//     +bonusSlotsPerPlanet slots on each planet, milestone `tier<n>`; tier 1 also sets `flags.tier1Complete`
//     (unlocks harness tier 2 in Step 14). Each tier is applied once, in order. A completed tier with
//     `expandGrid` grows the planets (grow.ts); this is rechecked on every call, so a save that completed the
//     tier before growth existed grows too.
//   `tuning.shield.enabled` off skips drain, warnings, cut and lockdown (tribute still counts).

import { SHIELD_MAX_POINTS, SHIELD_UNITS_PER_POINT } from './constants.ts'
import { growPlanet } from './grow.ts'
import { planetCharted } from './ship.ts'
import { PLANET_IDS } from './types.ts'
import type { Defs, GameState, ItemId } from './types.ts'

export function shieldPoints(state: GameState): number {
  return state.shield.units / SHIELD_UNITS_PER_POINT
}

/** The tier the drain is read at: the tribute tier, held at `unlockTier - 1` while a charted planet is still locked. */
export function drainTier(state: GameState, defs: Defs): number {
  let tier = state.tribute.tier
  for (const id of PLANET_IDS) {
    const at = defs.planets[id].unlockTier
    if (at !== undefined && !state.planets[id].unlocked && planetCharted(state, defs, id)) tier = Math.min(tier, at - 1)
  }
  return tier
}

/** Drain per tick in units for the current drain tier (0 during grace). */
export function shieldDrainPerTick(state: GameState, defs: Defs): number {
  const list = defs.tuning.shield.drainUnitsPerTick
  if (!state.flags.landedOnMire || list.length === 0) return 0
  return list[Math.min(Math.max(drainTier(state, defs), 1), list.length) - 1] ?? 0
}

/** Every good accepted at the altar, of any kind. */
export function givenTotal(state: GameState): number {
  return Object.values(state.tribute.given).reduce((sum, n) => sum + n, 0)
}

/** The current tier's good and count against its quota (the last tier's once past the table). */
export function tierProgress(state: GameState, defs: Defs): { good: ItemId; offered: number; needed: number } {
  const tiers = defs.tuning.tiers
  const tier = tiers[Math.min(Math.max(state.tribute.tier, 1), tiers.length) - 1]
  const good = tier?.good ?? 'seal'
  const needed = tier?.needed ?? 0
  // Goods keep being taken after the last tier; the quota display stays at full.
  return { good, offered: Math.min(state.tribute.given[good] ?? 0, needed), needed }
}

/** Seals still needed for tier 1 (0 once complete). */
export function tier1Remaining(state: GameState, defs: Defs): number {
  const tier = defs.tuning.tiers[0]
  if (tier === undefined || state.flags.tier1Complete) return 0
  return Math.max(0, tier.needed - (state.tribute.given[tier.good] ?? 0))
}

/** Called by the altar for each accepted good of `goodTier`: adds shield, clamped at the maximum. */
export function addTribute(state: GameState, defs: Defs, goodTier: number): void {
  const points = defs.tuning.tiers?.[goodTier - 1]?.shieldPerGood ?? defs.tuning.shield?.sealShieldPoints ?? 0
  const max = SHIELD_MAX_POINTS * SHIELD_UNITS_PER_POINT
  state.shield.units = Math.min(max, state.shield.units + points * SHIELD_UNITS_PER_POINT)
}

function applyCut(state: GameState, defs: Defs): void {
  const stock = state.planets.ember.stock
  for (const item of defs.itemOrder) {
    if (defs.items[item]?.tributeTier !== undefined) continue
    const qty = stock[item] ?? 0
    if (qty <= 0) continue
    const take = Math.min(qty, Math.max(1, Math.floor((qty * defs.tuning.shield.cutPercent) / 100)))
    stock[item] = qty - take
    state.events.push({ type: 'cut', tick: state.tick, item, qty: take })
  }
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

/** Grows the planets when a completed tier asks for it; `growPlanet` does nothing on a grown planet. */
function growForTiers(state: GameState, defs: Defs): void {
  const completed = defs.tuning.tiers?.slice(0, state.tribute.tier - 1) ?? []
  if (!completed.some((t) => t.expandGrid === true)) return
  for (const id of PLANET_IDS) {
    const expansion = defs.planets[id].expansion
    if (expansion !== undefined) growPlanet(state.planets[id], expansion)
  }
}

/** Completes every tier whose quota is met, in order (also used by offline catch-up). */
export function checkTiers(state: GameState, defs: Defs): void {
  for (;;) {
    const n = state.tribute.tier
    const tier = defs.tuning.tiers?.[n - 1]
    if (tier === undefined || (state.tribute.given[tier.good] ?? 0) < tier.needed) break
    state.tribute.tier = n + 1
    if (n === 1) state.flags.tier1Complete = true
    for (const id of PLANET_IDS) state.planets[id].slots += tier.bonusSlotsPerPlanet
    state.milestones[`tier${n}`] = state.tick
    state.events.push({ type: 'tierComplete', tick: state.tick, tier: n })
    state.events.push({ type: 'milestone', tick: state.tick, id: `tier${n}` })
  }
  growForTiers(state, defs)
}

/** Shield and tribute hook, run after the ship each tick. Mutates `state`. */
export function stepShield(state: GameState, defs: Defs): void {
  if (defs.tuning.shield?.enabled === true && state.flags.landedOnMire) stepDrain(state, defs)
  checkTiers(state, defs)
}
