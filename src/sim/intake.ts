// What can reach an Intake, and the stock limits that follow from it (GAME_DESIGN 8.3). Pure, read only.
//   intakeItems  the items held on, or made by, the chain of buildings that push towards one Intake
//   intakeCaps   per item, the stock the planet's Intakes stop at: the highest limit among the Intakes it can
//                reach. An item with an unlimited Intake, or with none, has no entry. Offline catch-up reads it
//                (offline.ts); online the limit is applied item by item in depot.ts.

import { burrowPartner, isBurrowEnd } from './burrow.ts'
import { buildingAt, depositAt, neighbor } from './grid.ts'
import { activeRecipe, side2Dir } from './harness.ts'
import { leftOf, rightOf } from './logistics.ts'
import type { Building, Defs, Dir, GameState, ItemId, PlanetId } from './types.ts'

export function riggedOn(state: GameState, b: Building) {
  if (b.kind !== 'harness' || b.creatureId === null) return undefined
  return state.creatures.find((c) => c.id === b.creatureId)
}

/** The directions a building can push items in. */
function outputDirs(b: Building): Dir[] {
  switch (b.kind) {
    case 'belt':
    case 'burrowExit':
    case 'merger':
    case 'dispenser':
      return [b.dir]
    case 'splitter':
      return [leftOf(b.dir), rightOf(b.dir)]
    case 'filter':
      return b.filterItem === null ? [b.dir] : [b.dir, leftOf(b.dir)]
    case 'harness':
      return b.tier >= 2 && b.side2 ? [b.dir, side2Dir(b.dir)] : [b.dir]
    default:
      return []
  }
}

/** The item a building is trying to hand on right now, or null. */
export function waitingItem(b: Building): ItemId | null {
  switch (b.kind) {
    case 'belt':
    case 'burrow':
    case 'burrowExit':
      return b.slots[b.slots.length - 1]?.type ?? null
    case 'splitter':
    case 'merger':
    case 'filter':
      return b.buf?.type ?? null
    case 'harness':
      return b.output[0]?.type ?? null
    case 'dispenser':
      return b.item
    default:
      return null
  }
}

/** True while a feeder next to the limited Intake is still holding an item whose stock is at the limit. */
export function limitHolds(state: GameState, planet: PlanetId, b: Extract<Building, { kind: 'intake' }>): boolean {
  if (b.limit === null) return false
  const p = state.planets[planet]
  for (const dir of [0, 1, 2, 3] as const) {
    if (dir === b.dir) continue
    const n = neighbor(b.x, b.y, dir)
    const id = buildingAt(p, n.x, n.y)
    const s = id === null ? undefined : p.buildings.find((o) => o.id === id)
    if (s === undefined) continue
    const feeds = outputDirs(s).some((d) => {
      const t = neighbor(s.x, s.y, d)
      return t.x === b.x && t.y === b.y
    })
    const item = feeds ? waitingItem(s) : null
    if (item !== null && (p.stock[item] ?? 0) >= b.limit) return true
  }
  return false
}

/**
 * The items that can reach the Intake `b`: everything held on, or made by, the chain of buildings
 * that push towards it. Walks upstream, so the answer does not flicker while a belt is between items.
 */
export function intakeItems(state: GameState, defs: Defs, planet: PlanetId, b: Building): ItemId[] {
  const p = state.planets[planet]
  const found = new Set<ItemId>()
  const seen = new Set<string>()
  // `pass` narrows what the path down to the Intake lets through (filters).
  const walk = (to: Building, pass: (item: ItemId) => boolean): void => {
    const add = (item: ItemId | null): void => {
      if (item !== null && pass(item)) found.add(item)
    }
    /** What pushes into `to`, and the direction it pushes. An exit is fed by its mouth alone. */
    const feeders: { s: Building; out: Dir }[] = []
    if (to.kind === 'burrowExit') {
      const mouth = burrowPartner(p, to, defs.tuning.logistics.burrowMaxHidden)
      if (mouth !== null) feeders.push({ s: mouth, out: mouth.dir })
    } else {
      for (const dir of [0, 1, 2, 3] as const) {
        // A mouth takes items from its back only.
        if (to.kind === 'burrow' && dir !== (to.dir + 2) % 4) continue
        const n = neighbor(to.x, to.y, dir)
        const id = buildingAt(p, n.x, n.y)
        const s = id === null ? undefined : p.buildings.find((o) => o.id === id)
        if (s === undefined) continue
        const out = outputDirs(s).find((d) => {
          const t = neighbor(s.x, s.y, d)
          return t.x === to.x && t.y === to.y
        })
        if (out !== undefined) feeders.push({ s, out })
      }
    }
    for (const { s, out } of feeders) {
      let through = pass
      if (s.kind === 'filter' && s.filterItem !== null) {
        const filtered = s.filterItem
        const left = out !== s.dir
        through = (item) => (item === filtered) === left && pass(item)
      }
      const key = `${s.id}>${to.id}`
      if (seen.has(key) || seen.size > p.buildings.length * 4) continue
      seen.add(key)
      if (s.kind === 'belt' || isBurrowEnd(s)) for (const slot of s.slots) add(slot?.type ?? null)
      else if (s.kind === 'dispenser') {
        if (s.item !== null && through(s.item)) found.add(s.item)
      } else if (s.kind === 'harness') {
        for (const item of s.output) add(item.type)
        const creature = riggedOn(state, s)
        const species = creature === undefined ? undefined : defs.species[creature.species]
        if (species !== undefined) {
          add(species.role === 'harvester' ? depositAt(p, s.x, s.y) : (activeRecipe(defs, species, s)?.output ?? null))
        }
        continue
      } else if (s.kind !== 'trap') add(waitingItem(s))
      walk(s, through)
    }
  }
  walk(b, () => true)
  return defs.itemOrder.filter((id) => found.has(id))
}

/** Item -> highest Intake stock limit on the planet; absent when an unlimited Intake, or none, can receive it. */
export function intakeCaps(state: GameState, defs: Defs, planet: PlanetId): Map<ItemId, number> {
  const caps = new Map<ItemId, number>()
  for (const b of state.planets[planet].buildings) {
    if (b.kind !== 'intake') continue
    for (const item of intakeItems(state, defs, planet, b)) {
      caps.set(item, Math.max(caps.get(item) ?? 0, b.limit ?? Infinity))
    }
  }
  for (const [item, cap] of caps) if (cap === Infinity) caps.delete(item)
  return caps
}
