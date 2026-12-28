// Grid geometry and placement rules (plan Step 3). Tiles are indexed row-major (y * width + x)
// per planet. Dir is N E S W = 0 1 2 3 and y grows downward, so N is (0, -1). A building's
// "front" is its dir. Every footprint is 1 x 1. canPlace returns the first reason a place
// command is invalid, or null. Deposit tiles accept only harnesses.

import { PLANET_IDS } from './types.ts'
import type { BuildingKind, Command, Defs, Dir, GameState, ItemId, PlanetId, PlanetState } from './types.ts'

const DX = [0, 1, 0, -1] as const
const DY = [-1, 0, 1, 0] as const

export type Point = { x: number; y: number }
export type PlaceCommand = Extract<Command, { type: 'place' }>

export function isDir(value: unknown): value is Dir {
  return value === 0 || value === 1 || value === 2 || value === 3
}

export function isPlanetId(value: unknown): value is PlanetId {
  return (PLANET_IDS as readonly unknown[]).includes(value)
}

export function tileIndex(planet: Pick<PlanetState, 'size'>, x: number, y: number): number {
  return y * planet.size.width + x
}

export function inBounds(planet: Pick<PlanetState, 'size'>, x: number, y: number): boolean {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 0 &&
    y >= 0 &&
    x < planet.size.width &&
    y < planet.size.height
  )
}

export function neighbor(x: number, y: number, dir: Dir): Point {
  return { x: x + DX[dir], y: y + DY[dir] }
}

/** Id of the building covering (x, y), or null (also null when out of bounds). */
export function buildingAt(planet: PlanetState, x: number, y: number): number | null {
  if (!inBounds(planet, x, y)) return null
  return planet.tiles[tileIndex(planet, x, y)] ?? null
}

/** The deposit item under (x, y), or null. */
export function depositAt(planet: PlanetState, x: number, y: number): ItemId | null {
  const d = planet.deposits.find((dep) => dep.x === x && dep.y === y)
  return d === undefined ? null : d.item
}

/** First item and amount missing from `stock` to pay `cost`, or null when affordable. */
export function missingItem(
  stock: Record<ItemId, number>,
  cost: Record<ItemId, number>,
  itemOrder: ItemId[],
): { item: ItemId; amount: number } | null {
  const ids = [...itemOrder, ...Object.keys(cost).filter((k) => !itemOrder.includes(k))]
  for (const item of ids) {
    const need = cost[item] ?? 0
    const have = stock[item] ?? 0
    if (need > have) return { item, amount: need - have }
  }
  return null
}

/** Number of trap buildings on the planet. */
export function trapCount(planet: PlanetState): number {
  return planet.buildings.filter((b) => b.kind === 'trap').length
}

/** What placing `kind` costs now: traps are free while the planet has fewer trap buildings than `freeTraps`. */
export function placeCost(state: GameState, defs: Defs, planet: PlanetId, kind: BuildingKind): Record<ItemId, number> {
  if (kind === 'trap' && trapCount(state.planets[planet]) < defs.planets[planet].freeTraps) return {}
  return defs.buildings[kind].cost[planet]
}

/** What removing a building of `kind` refunds (its cost; a trap only while above `freeTraps`). Call before removal. */
export function removeRefund(state: GameState, defs: Defs, planet: PlanetId, kind: BuildingKind): Record<ItemId, number> {
  if (kind === 'trap' && trapCount(state.planets[planet]) <= defs.planets[planet].freeTraps) return {}
  return defs.buildings[kind].cost[planet]
}

/** Why `cmd` cannot be placed right now, or null if it can. */
export function canPlace(state: GameState, defs: Defs, cmd: PlaceCommand): string | null {
  if (!isPlanetId(cmd.planet)) return 'invalid command'
  const def = typeof cmd.kind === 'string' ? defs.buildings[cmd.kind] : undefined
  if (def === undefined || !isDir(cmd.dir)) return 'invalid command'
  if (!Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) return 'invalid command'
  const planet = state.planets[cmd.planet]
  if (!planet.unlocked) return 'planet locked'
  if (!inBounds(planet, cmd.x, cmd.y)) return 'out of bounds'
  if (planet.tiles[tileIndex(planet, cmd.x, cmd.y)] !== null) return 'occupied'
  if (def.planets !== undefined && !def.planets.includes(cmd.planet)) {
    return `${def.kind} only on ${def.planets.join(', ')}`
  }
  if (cmd.kind !== 'harness' && depositAt(planet, cmd.x, cmd.y) !== null) return 'deposit accepts only harness'
  const missing = missingItem(planet.stock, placeCost(state, defs, cmd.planet, cmd.kind), defs.itemOrder)
  if (missing !== null) return `cannot afford: missing ${missing.amount} ${missing.item}`
  return null
}
