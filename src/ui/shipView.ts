// Ship panel logic (plan Step 20), pure: where the ship is, its timer, cargo, the fuel check, the
// repair cost with a reason, and the manifest rows with their warnings. Rules come from
// `sim/ship.ts` (status, cargo, hold size) and `defs.tuning.ship`; nothing is hard-coded here.

import { TICKS_PER_SECOND } from '../sim/constants.ts'
import { cargoTotal, destinationOf, fuelNeeded, nextStop, planetCharted, routeFuel, shipCapacity, shipStatus } from '../sim/ship.ts'
import type { Route, ShipStatus } from '../sim/ship.ts'
import type { Defs, GameState, ItemId, PlanetId } from '../sim/types.ts'
import { itemOrder } from './knownItems.ts'

function itemLabel(defs: Defs, id: ItemId): string {
  return defs.items[id]?.name.toLowerCase() ?? id
}

function planetLabel(defs: Defs, id: PlanetId): string {
  return defs.planets[id]?.name ?? id
}

type Flight = Parameters<typeof destinationOf>[0]

export type ShipHead = { status: ShipStatus; word: string; where: string }

/** The status chip word and a plain "where is it" line. */
export function shipHead(state: GameState, defs: Defs): ShipHead {
  const status = shipStatus(state, defs)
  const at = state.ship.at
  switch (status) {
    case 'unrepaired':
      return { status, word: 'Needs repair', where: `Wrecked on ${planetLabel(defs, 'ember')}` }
    case 'traveling':
      return { status, word: 'En route', where: `Heading to ${planetLabel(defs, destinationOf(at as Flight))}` }
    case 'noFuel':
      return { status, word: 'No fuel', where: `Docked at ${planetLabel(defs, at as PlanetId)}` }
    default:
      return { status, word: 'Docked', where: `Docked at ${planetLabel(defs, at as PlanetId)}` }
  }
}

export type ShipTimer = { label: string; secondsLeft: number | null; progress: number }

/** Flight or dock countdown. Unrepaired: nothing. No fuel: the dock wait is over, so it waits for fuel. */
export function shipTimer(state: GameState, defs: Defs): ShipTimer | null {
  const cfg = defs.tuning.ship
  const ship = state.ship
  const status = shipStatus(state, defs)
  if (status === 'unrepaired') return null
  if (status === 'traveling') {
    const dest = planetLabel(defs, destinationOf(ship.at as Flight))
    const left = Math.max(0, cfg.travelTicks - ship.timer)
    return { label: `Lands on ${dest} in`, secondsLeft: Math.ceil(left / TICKS_PER_SECOND), progress: clamp01(ship.timer / cfg.travelTicks) }
  }
  if (status === 'noFuel') return { label: 'Waiting for fuel', secondsLeft: null, progress: 1 }
  const full = cargoTotal(state) >= shipCapacity(state, defs)
  if (full) return { label: 'Hold is full, leaving', secondsLeft: 0, progress: 1 }
  const left = Math.max(0, cfg.dockWaitTicks - ship.timer)
  return { label: 'Leaves when loaded, full, or in', secondsLeft: Math.ceil(left / TICKS_PER_SECOND), progress: clamp01(ship.timer / cfg.dockWaitTicks) }
}

function clamp01(n: number): number {
  return Math.max(0, Math.min(1, n))
}

export type CargoView = { total: number; capacity: number; items: { item: ItemId; name: string; qty: number }[] }

export function cargoView(state: GameState, defs: Defs): CargoView {
  const items: CargoView['items'] = []
  for (const item of defs.itemOrder) {
    const qty = state.ship.cargo[item] ?? 0
    if (qty > 0) items.push({ item, name: defs.items[item]?.name ?? item, qty })
  }
  return { total: cargoTotal(state), capacity: shipCapacity(state, defs), items }
}

export type FuelView = { item: ItemId; name: string; need: number; have: number; enough: boolean }

/** Fuel to leave Ember on the current route against Ember's stock (other departures are free). */
export function fuelView(state: GameState, defs: Defs): FuelView {
  const item = defs.tuning.ship.fuelItem
  const need = fuelNeeded(state, 'ember', defs)
  const have = state.planets.ember.stock[item] ?? 0
  return { item, name: defs.items[item]?.name ?? item, need, have, enough: have >= need }
}

export type RepairRow = { item: ItemId; name: string; need: number; have: number }

/** The repair cost against Ember's stock, in item order. */
export function repairRows(state: GameState, defs: Defs): RepairRow[] {
  const cost = defs.tuning.ship.repairCost
  return defs.itemOrder
    .filter((item) => (cost[item] ?? 0) > 0)
    .map((item) => ({ item, name: defs.items[item]?.name ?? item, need: cost[item] ?? 0, have: state.planets.ember.stock[item] ?? 0 }))
}

/** Why Repair is disabled ("Needs 12 more ingots, 3 more coal"), or null when it can be paid. */
export function repairReason(state: GameState, defs: Defs): string | null {
  if (state.ship.repaired) return 'Already repaired'
  const missing = repairRows(state, defs).filter((r) => r.have < r.need)
  if (missing.length === 0) return null
  return `Needs ${missing.map((r) => `${r.need - r.have} more ${itemLabel(defs, r.item)}`).join(', ')}`
}

export type ManifestRow = { item: ItemId; name: string; qty: number; stock: number; max: number }
export type ManifestView = {
  from: PlanetId
  to: PlanetId
  /** Items with a quota above 0, in item order. */
  rows: ManifestRow[]
  /** Items still at 0, offered by the "Add item" select. */
  addable: { item: ItemId; name: string }[]
  total: number
  capacity: number
  warnings: string[]
}

/** Quota editor data for the planet the ship loads at, plus the cautions for that route. */
export function manifestView(state: GameState, defs: Defs, from: PlanetId): ManifestView {
  const cfg = defs.tuning.ship
  const quotas = state.ship.manifest[from]
  const stock = state.planets[from].stock
  const capacity = shipCapacity(state, defs)
  const to = nextStop(from, state.ship.route)
  const rows: ManifestRow[] = []
  const addable: ManifestView['addable'] = []
  let total = 0
  const known = itemOrder(state, defs)
  for (const item of defs.itemOrder) {
    const qty = quotas[item] ?? 0
    const name = defs.items[item]?.name ?? item
    if (qty > 0) {
      rows.push({ item, name, qty, stock: stock[item] ?? 0, max: capacity })
      total += qty
    } else if (known.includes(item)) addable.push({ item, name })
  }
  const warnings: string[] = []
  const home = planetLabel(defs, from)
  for (const row of rows) {
    if (row.item === 'coal' && from === 'ember') {
      warnings.push(`Coal quota draws on ${home} stock: traps use coal as bait, so a big quota can leave them without.`)
    } else if (row.item === cfg.fuelItem && from === 'ember') {
      warnings.push(`${row.name} quota draws on ${home} stock: the trip needs ${fuelNeeded(state, 'ember', defs)} ${itemLabel(defs, cfg.fuelItem)} to leave.`)
    }
  }
  // On the loop, an empty Rime can only catch its first snail with bait shipped from Mire.
  const bait = defs.species.snail?.bait
  if (
    from === 'mire' && state.ship.route === 'long' && bait !== undefined &&
    !state.creatures.some((c) => c.planet === 'rime') &&
    (state.ship.cargo[bait] ?? 0) < defs.tuning.trap.baitCost &&
    !state.planets.rime.buildings.some((b) => b.kind === 'trap' && b.bait === bait && (b.armed || b.buffer >= defs.tuning.trap.baitCost)) &&
    (quotas[bait] ?? 0) < defs.tuning.trap.baitCost && (state.planets.rime.stock[bait] ?? 0) < defs.tuning.trap.baitCost
  ) {
    warnings.push(`${planetLabel(defs, 'rime')} has no creatures and no bait: put at least ${defs.tuning.trap.baitCost} ${itemLabel(defs, bait)} in this manifest so its trap can catch one.`)
  }
  if (total > capacity) {
    warnings.push(`Quotas total ${total} but the hold takes ${capacity}; items later in the list may not fit.`)
  }
  return { from, to, rows, addable, total, capacity, warnings }
}

export type RouteOption = { route: Route; name: string; stops: string; fuel: number; flightSeconds: number; selected: boolean }
export type RouteView = { options: RouteOption[]; why: string | null }

/** The two routes with their stops, fuel and flight time; null until Rime is charted. */
export function routeView(state: GameState, defs: Defs): RouteView | null {
  if (!planetCharted(state, defs, 'rime')) return null
  const option = (route: Route, name: string): RouteOption => {
    const stops: PlanetId[] = ['ember']
    do stops.push(nextStop(stops[stops.length - 1], route))
    while (stops[stops.length - 1] !== 'ember')
    return {
      route,
      name,
      stops: stops.map((id) => planetLabel(defs, id)).join(' → '),
      fuel: routeFuel(route, defs),
      flightSeconds: Math.ceil(((stops.length - 1) * defs.tuning.ship.travelTicks) / TICKS_PER_SECOND),
      selected: state.ship.route === route,
    }
  }
  return {
    options: [
      option('short', `${planetLabel(defs, 'ember')} and ${planetLabel(defs, 'mire')}`),
      option('long', `Loop through ${planetLabel(defs, 'rime')}`),
    ],
    why: state.ship.repaired ? null : 'Repair the ship first',
  }
}

/** Next quota after a stepper press, kept inside 0..max. */
export function stepQuota(qty: number, delta: number, max: number): number {
  return Math.max(0, Math.min(max, Math.round(qty + delta)))
}

/** Parse a typed quota; null when it is not a whole number (the field then snaps back). */
export function parseQuota(text: string, max: number): number | null {
  const t = text.trim()
  if (!/^\d+$/.test(t)) return null
  return Math.min(max, Number(t))
}
