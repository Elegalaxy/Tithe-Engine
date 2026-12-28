// Overproduction report for the scripted player (plan Step 24, measurement only). Answers "does the
// economy make far more of an item than tier 1 needs?" with hard numbers, using only what the run
// already exposes: the end stock, the intake events (made and landed in stock) and the dispenser
// events (drawn out of stock to feed harnesses). The sim has no production counters and none are added.
//
// "Needed for tier N" is derived from content, in ONE place (`tierNeeds`): the goods tiers 1..N ask for
// (tiers[i].needed) expanded through the recipes, plus the ship repair cost, the harness build costs of
// the stations the player builds, and the fuel of the fewest trips those tiers take (MIN_TIER1_TRIPS and on).
// A run is measured against every tier up to its target (read from its timeline entries).
// Creature feeding is left out (it depends on the run), so the figure is a floor, not an exact need;
// OVERSTOCK_FACTOR gives it the slack: an item is flagged when its end stock exceeds
// OVERSTOCK_FACTOR x needed.
// Pure: no console, no process, no clock.

import { EMBER_CENSER, EMBER_SEALS, EMBER_SHRINE, MIRE_CURE, MIRE_LINE, RIME_LINE, STATIONS } from './player.ts'
import type { PlayerResult } from './player.ts'
import { PLANET_IDS } from '../sim/types.ts'
import type { Defs, ItemId, PlanetId } from '../sim/types.ts'

/** An item is flagged as overproduced when end stock exceeds this many times what tier 1 needs. */
export const OVERSTOCK_FACTOR = 2
/** Fewest ship round trips a tier 1 run takes (the kit trip and the cloth trip); sets the fuel the chain needs. */
export const MIN_TIER1_TRIPS = 2
/** Further round trips tier 2 takes at least (the resin trips). */
export const MIN_TIER2_TRIPS = 2
/** Further loops tier 3 takes at least (the hold forwards 15 shrouds a loop). */
export const MIN_TIER3_TRIPS = 2

/** The highest tier a run aimed at. */
export const targetTier = (r: PlayerResult | undefined): number => {
  if (r === undefined) return 1
  return 'tier3' in r.timeline ? 3 : 'tier2' in r.timeline ? 2 : 1
}

/** Total of each item tiers 1..`upTo` consume over the whole game (gross, with recipe inputs expanded), from content only. */
export function tierNeeds(defs: Defs, upTo: number): Record<ItemId, number> {
  const need: Record<ItemId, number> = {}
  const add = (item: ItemId, qty: number): void => {
    need[item] = (need[item] ?? 0) + qty
  }
  const tiers = defs.tuning.tiers.slice(0, upTo)
  for (const tier of tiers) add(tier.good, tier.needed)
  for (const [item, qty] of Object.entries(defs.tuning.ship.repairCost)) add(item, qty)
  add(defs.tuning.ship.fuelItem, (MIN_TIER1_TRIPS + (upTo > 1 ? MIN_TIER2_TRIPS : 0)) * defs.tuning.ship.fuelPerTrip)
  if (upTo > 2) add(defs.tuning.ship.fuelItem, MIN_TIER3_TRIPS * defs.tuning.ship.longRouteFuel)
  const built = new Set(
    upTo > 2
      ? [...EMBER_SHRINE, ...MIRE_LINE, ...MIRE_CURE, ...RIME_LINE]
      : upTo > 1
        ? [...EMBER_CENSER, ...MIRE_LINE, ...MIRE_CURE]
        : [...EMBER_SEALS, ...MIRE_LINE],
  )
  for (const planet of PLANET_IDS) {
    const count = [...built].filter((id) => STATIONS[id]?.planet === planet).length
    for (const [item, qty] of Object.entries(defs.tuning.harness.buildCost[planet])) add(item, qty * count)
  }
  // Expand recipe outputs into their inputs, last item in the chain first (seal, fuel, cloth, ingot, ...).
  for (const item of [...defs.itemOrder].reverse()) {
    const recipe = Object.values(defs.recipes).find((r) => r.output === item)
    const qty = need[item] ?? 0
    if (recipe === undefined || qty === 0) continue
    for (const [input, per] of Object.entries(recipe.inputs)) add(input, per * qty)
  }
  for (const tier of tiers) delete need[tier.good] // tribute goods are offered, not counted as stock
  return need
}

export type OverRow = {
  planet: PlanetId
  item: ItemId
  /** Stock at the end of the run (at tier 1, or at the minutes cap if tier 1 was not reached). */
  end: number
  /** Total tier 1 needs of this item over the game; 0 when none (not planet-specific). */
  needed: number
  /** end / needed; null when needed is 0. */
  ratio: number | null
  /** Items that landed in stock by intake, items drawn by dispensers, and the rest: start + intake - dispensed - end. */
  intake: number
  dispensed: number
  /** Net use by builds, repair, bait, shipping and cuts (negative = also arrived by ship, pen drops or relief). */
  otherNet: number
  flagged: boolean
}

export type OverproductionReport = { reachedTier1: boolean; threshold: number; rows: OverRow[] }

export function overproductionReport(r: PlayerResult, defs: Defs): OverproductionReport {
  const needs = tierNeeds(defs, targetTier(r))
  const rows: OverRow[] = []
  for (const planet of PLANET_IDS) {
    for (const item of defs.itemOrder) {
      if (defs.items[item]?.tributeTier !== undefined) continue
      const end = r.stock[planet][item] ?? 0
      const f = r.flow[planet][item] ?? { intake: 0, dispensed: 0 }
      const start = r.startStock[planet][item] ?? 0
      const needed = needs[item] ?? 0
      if (end === 0 && f.intake === 0 && f.dispensed === 0 && start === 0) continue
      rows.push({
        planet,
        item,
        end,
        needed,
        ratio: needed === 0 ? null : end / needed,
        intake: f.intake,
        dispensed: f.dispensed,
        otherNet: start + f.intake - f.dispensed - end,
        flagged: needed > 0 && end > OVERSTOCK_FACTOR * needed,
      })
    }
  }
  return { reachedTier1: r.completed, threshold: OVERSTOCK_FACTOR, rows }
}

// ---------------------------------------------------------------- batch

export type OverBatchRow = {
  planet: PlanetId
  item: ItemId
  needed: number
  /** End stock percentiles over the seeds. */
  p10: number
  median: number
  p90: number
  /** Seeds whose end stock exceeds OVERSTOCK_FACTOR x needed. */
  seedsOver: number
  /** The median end stock exceeds the threshold. */
  flagged: boolean
}

export type OverBatch = { threshold: number; seeds: number; rows: OverBatchRow[] }

/** Percentiles of end stock per planet and item over a batch (`pct` is the nearest-rank percentile function). */
export function overproductionBatch(results: PlayerResult[], defs: Defs, pct: (sorted: number[], p: number) => number): OverBatch {
  const needs = tierNeeds(defs, targetTier(results[0]))
  const rows: OverBatchRow[] = []
  for (const planet of PLANET_IDS) {
    for (const item of defs.itemOrder) {
      if (defs.items[item]?.tributeTier !== undefined) continue
      const ends = results.map((r) => r.stock[planet][item] ?? 0).sort((a, b) => a - b)
      if (ends.every((n) => n === 0)) continue
      const needed = needs[item] ?? 0
      const median = pct(ends, 50)
      rows.push({
        planet,
        item,
        needed,
        p10: pct(ends, 10),
        median,
        p90: pct(ends, 90),
        seedsOver: needed === 0 ? 0 : ends.filter((n) => n > OVERSTOCK_FACTOR * needed).length,
        flagged: needed > 0 && median > OVERSTOCK_FACTOR * needed,
      })
    }
  }
  return { threshold: OVERSTOCK_FACTOR, seeds: results.length, rows }
}

// ---------------------------------------------------------------- text

const pad = (v: string | number, n: number): string => String(v).padStart(n)

export function formatOverproduction(o: OverproductionReport, tier = 1): string[] {
  const where = o.reachedTier1 ? `at tier ${tier}` : `at the minutes cap (tier ${tier} not reached)`
  const out = [`[overstock] stock left unused ${where}; flagged when end > ${o.threshold} x needed for tier ${tier}`]
  out.push('[overstock] planet item   end  needed  ratio  intake  drawn  otherNet')
  for (const r of o.rows) {
    const ratio = r.ratio === null ? '-' : `${r.ratio.toFixed(1)}x`
    out.push(`[overstock] ${r.planet.padEnd(6)} ${r.item.padEnd(7)}${pad(r.end, 4)}${pad(r.needed || '-', 8)}${pad(ratio, 7)}${pad(r.intake, 8)}${pad(r.dispensed, 7)}${pad(r.otherNet, 10)}${r.flagged ? '  OVERPRODUCED' : ''}`)
  }
  return out
}

export function formatOverBatch(b: OverBatch, tier = 1): string[] {
  const out = [`[overstock] end stock over ${b.seeds} seeds (at tier ${tier}, or at the cap if not reached); flagged when median > ${b.threshold} x needed for tier ${tier}`]
  out.push('[overstock] planet item   needed     p10  median     p90  seeds over')
  for (const r of b.rows) {
    out.push(`[overstock] ${r.planet.padEnd(6)} ${r.item.padEnd(7)}${pad(r.needed || '-', 6)}${pad(r.p10, 8)}${pad(r.median, 8)}${pad(r.p90, 8)}${pad(`${r.seedsOver}/${b.seeds}`, 12)}${r.flagged ? '  OVERPRODUCED' : ''}`)
  }
  return out
}
