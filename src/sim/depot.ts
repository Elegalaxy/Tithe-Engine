// Depot tiles (plan Step 4, GAME_DESIGN 8.3): intake, dispenser and altar.
//   Intake: accepts any item from its back, left or right into the planet's stock; emits `intake`.
//     The first harness-made item (`made`) sets the `firstLine` milestone.
//   Dispenser: counts its cooldown down; at 0, if an item is set, stock > 0 and the front tile
//     accepts, it takes 1 from stock and pushes it (emits `dispensed`), then waits
//     tuning.logistics.dispenserIntervalTicks. It also holds (`blocked`) while a trap waits for its bait item (traps.ts baitReserved). Otherwise it retries next tick (status `blocked`/`empty`).
//   Altar (Ember only): accepts only items whose def has tributeTier <= the current tribute tier
//     (the seal); adds to tribute.offered and offeredTotal; emits `offered`. Each seal also adds shield (shield.ts).

import { buildingAt, neighbor } from './grid.ts'
import { addTribute } from './shield.ts'
import { baitReserved } from './traps.ts'
import { opposite, tryInsert } from './transfer.ts'
import type { Building, Defs, Dir, GameState, Item, PlanetState } from './types.ts'

type Of<K extends Building['kind']> = Extract<Building, { kind: K }>

export function acceptIntake(
  state: GameState,
  planet: PlanetState,
  b: Of<'intake'>,
  item: Item,
  fromDir: Dir,
): boolean {
  if (fromDir === b.dir) return false
  planet.stock[item.type] = (planet.stock[item.type] ?? 0) + 1
  b.status = 'ok'
  state.events.push({ type: 'intake', tick: state.tick, planet: planet.id, item: item.type })
  if (item.made === true && state.milestones.firstLine === undefined) {
    state.milestones.firstLine = state.tick
    state.events.push({ type: 'milestone', tick: state.tick, id: 'firstLine' })
  }
  return true
}

export function acceptAltar(
  state: GameState,
  defs: Defs,
  planet: PlanetState,
  b: Of<'altar'>,
  item: Item,
  fromDir: Dir,
): boolean {
  if (planet.id !== 'ember' || fromDir === b.dir) return false
  const tier = defs.items[item.type]?.tributeTier
  if (tier === undefined || tier > state.tribute.tier) return false
  state.tribute.offered += 1
  state.tribute.offeredTotal += 1
  addTribute(state, defs, tier)
  b.status = 'ok'
  state.events.push({ type: 'offered', tick: state.tick, item: item.type })
  return true
}

export function stepDispenser(
  state: GameState,
  defs: Defs,
  planet: PlanetState,
  b: Of<'dispenser'>,
  moved: Set<number>,
): void {
  if (b.cooldown > 0) b.cooldown -= 1
  if (b.cooldown > 0) {
    b.status = 'ok'
    return
  }
  if (b.item === null || (planet.stock[b.item] ?? 0) <= 0) {
    b.status = 'empty'
    return
  }
  if (baitReserved(planet, defs, b.item)) {
    b.status = 'blocked'
    return
  }
  const n = neighbor(b.x, b.y, b.dir)
  const targetId = buildingAt(planet, n.x, n.y)
  const target = targetId === null ? undefined : planet.buildings.find((o) => o.id === targetId)
  const item: Item = { id: state.nextId, type: b.item }
  if (target === undefined || !tryInsert(state, defs, planet, target, item, opposite(b.dir))) {
    b.status = 'blocked'
    return
  }
  state.nextId += 1
  moved.add(item.id)
  planet.stock[b.item] = (planet.stock[b.item] ?? 0) - 1
  b.cooldown = defs.tuning.logistics.dispenserIntervalTicks
  b.status = 'ok'
  state.events.push({ type: 'dispensed', tick: state.tick, planet: planet.id, item: item.type })
}
