// Depot tiles (plan Step 4, GAME_DESIGN 8.3): intake, dispenser and altar.
//   Intake: accepts any item from its back, left or right into the planet's stock; emits `intake`.
//     With a `limit`, it refuses an item (`blocked`) while the planet's stock of that item is at or above it.
//     The first harness-made item (`made`) sets the `firstLine` milestone; the first made ingot, fuel and
//     cloth set `firstIngot`, `firstFuel` and `firstCloth`, the first made resin `firstResin` and the first made
//     shroud `firstShroud` (passive, read by the tutorial and end summary).
//   Dispenser: counts its cooldown down; at 0, if an item is set, stock > 0 and the front tile
//     accepts, it takes 1 from stock and pushes it (emits `dispensed`), then waits
//     tuning.logistics.dispenserIntervalTicks. It also holds (`blocked`) while a trap waits for its bait item (traps.ts baitReserved). Otherwise it retries next tick (status `blocked`/`empty`).
//   Altar (Ember only): accepts only items whose def has tributeTier <= the current tribute tier
//     (seals always, censers from tier 2); counts it in tribute.given[item]; emits `offered`. Each good also adds shield (shield.ts).
//     The censer is accepted from tier 2. The first made seal sets the `firstSeal` milestone, the first made
//     censer `firstCenser`, the first made reliquary `firstReliquary`.

import { buildingAt, neighbor } from './grid.ts'
import { addTribute } from './shield.ts'
import { noteMade, noteUsed } from './tally.ts'
import { baitReserved } from './traps.ts'
import { opposite, tryInsert } from './transfer.ts'
import type { Building, Defs, Dir, GameState, Item, PlanetState } from './types.ts'

type Of<K extends Building['kind']> = Extract<Building, { kind: K }>

/** Item that sets its own first-made milestone when a made one reaches an Intake. */
const INTAKE_MILESTONES: Partial<Record<string, string>> = { ingot: 'firstIngot', fuel: 'firstFuel', cloth: 'firstCloth', resin: 'firstResin', shroud: 'firstShroud' }

/** Set a milestone the first time only, with the same `milestone` event as `firstLine`. */
function markMilestone(state: GameState, id: string): void {
  if (state.milestones[id] !== undefined) return
  state.milestones[id] = state.tick
  state.events.push({ type: 'milestone', tick: state.tick, id })
}

export function acceptIntake(
  state: GameState,
  planet: PlanetState,
  b: Of<'intake'>,
  item: Item,
  fromDir: Dir,
): boolean {
  if (fromDir === b.dir) return false
  if (b.limit !== null && (planet.stock[item.type] ?? 0) >= b.limit) {
    b.status = 'blocked'
    return false
  }
  planet.stock[item.type] = (planet.stock[item.type] ?? 0) + 1
  noteMade(planet, item.type)
  b.status = 'ok'
  state.events.push({ type: 'intake', tick: state.tick, planet: planet.id, item: item.type })
  if (item.made === true) {
    markMilestone(state, 'firstLine')
    const id = INTAKE_MILESTONES[item.type]
    if (id !== undefined) markMilestone(state, id)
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
  state.tribute.given[item.type] = (state.tribute.given[item.type] ?? 0) + 1
  addTribute(state, defs, tier)
  if (item.made === true && item.type === 'seal') markMilestone(state, 'firstSeal')
  if (item.made === true && item.type === 'censer') markMilestone(state, 'firstCenser')
  if (item.made === true && item.type === 'reliquary') markMilestone(state, 'firstReliquary')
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
  if (baitReserved(planet, defs, b.item, b)) {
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
  noteUsed(planet, b.item)
  b.cooldown = defs.tuning.logistics.dispenserIntervalTicks
  b.status = 'ok'
  state.events.push({ type: 'dispensed', tick: state.tick, planet: planet.id, item: item.type })
}
