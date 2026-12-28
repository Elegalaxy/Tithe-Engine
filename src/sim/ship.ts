// The ship (GAME_DESIGN 10, 15 D5; plan Step 12). One ship, one repeating route Ember <-> Mire.
// `ship.at` is a planet id when docked, or 'toMire' / 'toEmber' in flight; `ship.timer` counts
// ticks in the current phase (docked: ticks since arrival, capped at dockWaitTicks; flight: ticks
// flown). `ship.trips` counts completed round trips (arrivals back at Ember).
//   - Unrepaired: nothing happens. `repairShip` pays the repair cost from Ember stock.
//   - Arrival: all cargo goes into the destination planet's stock. The first arrival on Mire sets
//     `flags.landedOnMire`, unlocks Mire and sets milestone `landedOnMire`.
//   - Docked, every tick: load per the manifest of this planet (item order, each item up to its
//     quota in cargo, never above `shipCapacity`, from this planet's stock). Leave when cargo is full, every
//     quota of this planet's manifest is met (at least one quota > 0; an empty manifest never counts as
//     met and waits the dock timer), or the dock wait is over. Leaving Ember burns `fuelPerTrip` fuel from Ember stock; without it the
//     ship waits (status `noFuel`). Leaving Mire is free. First departure sets milestone `firstLaunch`.
// Status is derived (`shipStatus`), not stored, so the ShipState shape and stateHash stay unchanged.

import { PLANET_IDS } from './types.ts'
import type { Defs, GameState, ItemId, PlanetId } from './types.ts'

export type ShipStatus = 'unrepaired' | 'docked' | 'noFuel' | 'traveling'

/** Items in the hold. */
export function cargoTotal(state: GameState): number {
  let n = 0
  for (const qty of Object.values(state.ship.cargo)) n += qty
  return n
}

/** The hold size: the base, or the largest one among completed tribute tiers. Also the quota limit. */
export function shipCapacity(state: GameState, defs: Defs): number {
  const completed = defs.tuning.tiers?.slice(0, state.tribute.tier - 1) ?? []
  return Math.max(defs.tuning.ship.capacity, ...completed.map((t) => t.shipCapacity ?? 0))
}

/** True when the manifest of `at` has at least one quota and the hold meets every quota. */
export function quotasMet(state: GameState, at: PlanetId): boolean {
  const quotas = state.ship.manifest[at]
  let any = false
  for (const [item, quota] of Object.entries(quotas)) {
    if (quota <= 0) continue
    any = true
    if ((state.ship.cargo[item] ?? 0) < quota) return false
  }
  return any
}

function isDocked(at: GameState['ship']['at']): at is PlanetId {
  return (PLANET_IDS as readonly string[]).includes(at)
}

/** Fuel the ship still needs to leave `planet`; 0 on Mire. */
export function fuelNeeded(planet: PlanetId, defs: Defs): number {
  return planet === 'ember' ? defs.tuning.ship.fuelPerTrip : 0
}

/** Derived ship status for the UI. */
export function shipStatus(state: GameState, defs: Defs): ShipStatus {
  const ship = state.ship
  if (!ship.repaired) return 'unrepaired'
  if (!isDocked(ship.at)) return 'traveling'
  const cfg = defs.tuning.ship
  const ready = cargoTotal(state) >= shipCapacity(state, defs) || ship.timer >= cfg.dockWaitTicks || quotasMet(state, ship.at)
  if (ready && (state.planets[ship.at].stock[cfg.fuelItem] ?? 0) < fuelNeeded(ship.at, defs)) return 'noFuel'
  return 'docked'
}

function arrive(state: GameState, at: PlanetId): void {
  const ship = state.ship
  ship.at = at
  ship.timer = 0
  const planet = state.planets[at]
  if (at === 'mire' && !state.flags.landedOnMire) {
    state.flags.landedOnMire = true
    planet.unlocked = true
    state.milestones.landedOnMire = state.tick
    state.events.push({ type: 'milestone', tick: state.tick, id: 'landedOnMire' })
  }
  for (const [item, qty] of Object.entries(ship.cargo)) {
    if (qty > 0) planet.stock[item] = (planet.stock[item] ?? 0) + qty
  }
  ship.cargo = {}
  if (at === 'ember') ship.trips += 1
  state.events.push({ type: 'shipLanded', tick: state.tick, at })
}

function load(state: GameState, defs: Defs, at: PlanetId): void {
  const ship = state.ship
  const planet = state.planets[at]
  const quotas = ship.manifest[at]
  let room = shipCapacity(state, defs) - cargoTotal(state)
  for (const item of defs.itemOrder) {
    if (room <= 0) return
    const want = (quotas[item] ?? 0) - (ship.cargo[item] ?? 0)
    const take = Math.min(want, planet.stock[item] ?? 0, room)
    if (take <= 0) continue
    planet.stock[item] = (planet.stock[item] ?? 0) - take
    ship.cargo[item] = (ship.cargo[item] ?? 0) + take
    room -= take
  }
}

function depart(state: GameState, defs: Defs, from: PlanetId): void {
  const cfg = defs.tuning.ship
  const ship = state.ship
  if (from === 'ember') {
    const planet = state.planets.ember
    planet.stock[cfg.fuelItem] = (planet.stock[cfg.fuelItem] ?? 0) - cfg.fuelPerTrip
  }
  ship.at = from === 'ember' ? 'toMire' : 'toEmber'
  ship.timer = 0
  state.events.push({ type: 'shipLaunched', tick: state.tick, from })
  if (state.milestones.firstLaunch === undefined) {
    state.milestones.firstLaunch = state.tick
    state.events.push({ type: 'milestone', tick: state.tick, id: 'firstLaunch' })
  }
}

/** Advance the ship by one tick. Mutates `state`. */
export function stepShip(state: GameState, defs: Defs): void {
  const ship = state.ship
  if (!ship.repaired) return
  const cfg = defs.tuning.ship
  if (!isDocked(ship.at)) {
    ship.timer += 1
    if (ship.timer >= cfg.travelTicks) arrive(state, ship.at === 'toMire' ? 'mire' : 'ember')
    return
  }
  const at = ship.at
  if (ship.timer < cfg.dockWaitTicks) ship.timer += 1
  load(state, defs, at)
  if (cargoTotal(state) < shipCapacity(state, defs) && ship.timer < cfg.dockWaitTicks && !quotasMet(state, at)) return
  if ((state.planets[at].stock[cfg.fuelItem] ?? 0) < fuelNeeded(at, defs)) return
  depart(state, defs, at)
}

/** Items a manifest quota can be set for: any item in `defs.itemOrder`. */
export function isManifestItem(item: ItemId, defs: Defs): boolean {
  return defs.itemOrder.includes(item)
}
