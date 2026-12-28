// Cumulative per-planet counters of real supply and real use of stock (GAME_DESIGN 4), sampled by the flow window so
// offline catch-up can tell production from drain. Goods moving between planets by ship are neither.
//   made: items automation put into stock (Intake accept, pen drop, coal relief).
//   used: items automation took from stock (dispenser, trough refill, tier 3 feed tube, launch fuel).
// Player commands (build costs, bait, top-ups) and the Assessors' cut are one-offs and are not counted.

import type { ItemId, PlanetState } from './types.ts'

export function noteMade(planet: PlanetState, item: ItemId, qty = 1): void {
  planet.made[item] = (planet.made[item] ?? 0) + qty
}

export function noteUsed(planet: PlanetState, item: ItemId, qty = 1): void {
  planet.used[item] = (planet.used[item] ?? 0) + qty
}
