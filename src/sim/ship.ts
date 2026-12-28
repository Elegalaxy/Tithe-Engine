// The ship (GAME_DESIGN 10, 15 D5; plan Step 12). One ship, one repeating route: 'short' is
// Ember <-> Mire, 'long' is the loop Ember -> Mire -> Rime -> Ember (opt-in once Rime is charted).
// `ship.at` is a planet id when docked, or 'toMire' / 'toRime' / 'toEmber' in flight (so a route
// switch mid-flight applies at the next departure); `ship.timer` counts
// ticks in the current phase (docked: ticks since arrival, capped at dockWaitTicks; flight: ticks
// flown). `ship.trips` counts completed round trips (arrivals back at Ember).
//   - Unrepaired: nothing happens. `repairShip` pays the repair cost from Ember stock.
//   - Arrival: all cargo goes into the destination planet's stock. The first arrival on Mire sets
//     `flags.landedOnMire`, unlocks Mire and sets milestone `landedOnMire`; the first arrival on Rime
//     unlocks Rime and sets milestone `landedOnRime`.
//   - Docked, every tick: load per the manifest of this planet (item order, each item up to its
//     quota in cargo, never above `shipCapacity`, from this planet's stock). Leave when cargo is full, every
//     quota of this planet's manifest is met (at least one quota > 0; an empty manifest never counts as
//     met and waits the dock timer), or the dock wait is over. Leaving Ember burns the route's fuel
//     (`fuelPerTrip`, or `longRouteFuel` on the loop) from Ember stock; without it the
//     ship waits (status `noFuel`). Leaving Mire or Rime is free. First departure sets milestone `firstLaunch`.
// Status is derived (`shipStatus`), not stored, so the ShipState shape and stateHash stay unchanged.

import { noteUsed } from './tally.ts'
import { PLANET_IDS } from './types.ts'
import type { Defs, GameState, ItemId, PlanetId, ShipLocation, ShipState } from './types.ts'

export type ShipStatus = 'unrepaired' | 'docked' | 'noFuel' | 'traveling'
export type Route = ShipState['route']
type Flight = Exclude<ShipLocation, PlanetId>

const FLIGHT_TO: Record<PlanetId, Flight> = { ember: 'toEmber', mire: 'toMire', rime: 'toRime' }
const DESTINATION: Record<Flight, PlanetId> = { toEmber: 'ember', toMire: 'mire', toRime: 'rime' }

/** The planet a ship in flight is heading to. */
export function destinationOf(at: Flight): PlanetId {
  return DESTINATION[at]
}

/** The stop after `at` on `route`. */
export function nextStop(at: PlanetId, route: Route): PlanetId {
  if (at === 'ember') return 'mire'
  if (at === 'mire' && route === 'long') return 'rime'
  return 'ember'
}

/** True once the tribute tier has reached the planet's `unlockTier`. */
export function planetCharted(state: GameState, defs: Defs, id: PlanetId): boolean {
  return state.tribute.tier >= (defs.planets[id].unlockTier ?? 1)
}

/** Fuel one round of `route` costs, burned when leaving Ember. */
export function routeFuel(route: Route, defs: Defs): number {
  return route === 'long' ? defs.tuning.ship.longRouteFuel : defs.tuning.ship.fuelPerTrip
}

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

/** Fuel the ship needs to leave `planet` on its current route; 0 away from Ember. */
export function fuelNeeded(state: GameState, planet: PlanetId, defs: Defs): number {
  return planet === 'ember' ? routeFuel(state.ship.route, defs) : 0
}

/** Derived ship status for the UI. */
export function shipStatus(state: GameState, defs: Defs): ShipStatus {
  const ship = state.ship
  if (!ship.repaired) return 'unrepaired'
  if (!isDocked(ship.at)) return 'traveling'
  const cfg = defs.tuning.ship
  const ready = cargoTotal(state) >= shipCapacity(state, defs) || ship.timer >= cfg.dockWaitTicks || quotasMet(state, ship.at)
  if (ready && (state.planets[ship.at].stock[cfg.fuelItem] ?? 0) < fuelNeeded(state, ship.at, defs)) return 'noFuel'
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
  if (at === 'rime' && state.milestones.landedOnRime === undefined) {
    planet.unlocked = true
    state.milestones.landedOnRime = state.tick
    state.events.push({ type: 'milestone', tick: state.tick, id: 'landedOnRime' })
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
  const fuel = fuelNeeded(state, from, defs)
  if (fuel > 0) {
    const planet = state.planets[from]
    planet.stock[cfg.fuelItem] = (planet.stock[cfg.fuelItem] ?? 0) - fuel
    noteUsed(planet, cfg.fuelItem, fuel)
  }
  const to = nextStop(from, ship.route)
  ship.at = FLIGHT_TO[to]
  ship.timer = 0
  state.events.push({ type: 'shipLaunched', tick: state.tick, from, to })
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
    if (ship.timer >= cfg.travelTicks) arrive(state, destinationOf(ship.at))
    return
  }
  const at = ship.at
  if (ship.timer < cfg.dockWaitTicks) ship.timer += 1
  load(state, defs, at)
  if (cargoTotal(state) < shipCapacity(state, defs) && ship.timer < cfg.dockWaitTicks && !quotasMet(state, at)) return
  if ((state.planets[at].stock[cfg.fuelItem] ?? 0) < fuelNeeded(state, at, defs)) return
  depart(state, defs, at)
}

/** Items a manifest quota can be set for: any item in `defs.itemOrder`. */
export function isManifestItem(item: ItemId, defs: Defs): boolean {
  return defs.itemOrder.includes(item)
}
