// Bait traps (GAME_DESIGN 6, 15 D4; plan Step 10). Traps live in the pen panel, not on the grid.
// A trap with bait set and `baitCost` of that item in the planet's stock consumes it and arms.
// An armed trap counts up to `catchTicks`; when due and a pen slot is free it rolls a wild creature
// of the species whose `bait` is the trap's bait on this planet (the 'catch' stream), pens it with
// a full meter, and disarms; the next tick it re-arms if bait is still in stock (D4 auto-repeat).
// With no free slot the trap holds the finished catch (progress stays at catchTicks) until one frees.
// Bait reserve: a dispenser does not take a non-diet bait item (ore) out of stock while a trap is waiting for it
// and stock is at or below `baitCost`, so a hungry smelter cannot keep stock under the cost forever.
// Diet items (coal) are never held back: feeding creatures comes first, and holding could stop a mole for good.
// Status is derived (`trapStatus`), not stored, so the Trap shape and stateHash stay unchanged.
// Trap BUILDINGS (TB1, plan 2026-12-18-trap-building) sit beside the slot traps: bait arrives by belt or the
// loadBait command into `buffer` (acceptTrap, all four sides, only the chosen bait, up to `bufferCap`);
// `stepTrapBuildings` runs right after the slot loop with the same arm/catch/re-arm rules, drawing bait from the
// building's own buffer instead of planet stock. No game holds one yet; TB2 removes the slot traps.

import { rollWild } from './creatures.ts'
import { freeSlots } from './pen.ts'
import type { Defs, GameState, Item, ItemId, PlanetId, PlanetState, SpeciesId, Trap, TrapBuilding } from './types.ts'

export type TrapStatus = 'idle' | 'waitingBait' | 'armed' | 'penFull'

/** The species a bait item catches on a planet (first matching species in definition order), or null. */
export function baitSpecies(planet: PlanetId, bait: ItemId, defs: Defs): SpeciesId | null {
  for (const sp of Object.values(defs.species)) if (sp.planet === planet && sp.bait === bait) return sp.id
  return null
}

/** Bait items that catch something on the planet, in definition order, no duplicates. */
export function baitItems(planet: PlanetId, defs: Defs): ItemId[] {
  const out: ItemId[] = []
  for (const sp of Object.values(defs.species)) {
    if (sp.planet === planet && !out.includes(sp.bait)) out.push(sp.bait)
  }
  return out
}

/** Derived trap status for the UI. */
export function trapStatus(state: GameState, defs: Defs, planet: PlanetId, trap: Trap): TrapStatus {
  if (trap.bait === null) return 'idle'
  if (!trap.armed) return 'waitingBait'
  if (trap.progress >= defs.tuning.trap.catchTicks && freeSlots(state, planet) === 0) return 'penFull'
  return 'armed'
}

/** Roll a wild creature of `species` from the 'catch' stream, pen it and emit the events. */
function spawnCatch(state: GameState, defs: Defs, planetId: PlanetId, species: SpeciesId): void {
  const wild = rollWild(state.rng.catch, species, defs)
  const id = state.nextId
  state.nextId += 1
  state.creatures.push({
    id,
    species,
    planet: planetId,
    speed: wild.speed,
    yield: wild.yield,
    appetite: wild.appetite,
    feed: wild.feed,
    rig: null,
    dropProgress: 0,
    dropIndex: 0,
  })
  state.events.push({ type: 'caught', tick: state.tick, planet: planetId, creatureId: id, species })
  if (state.milestones.firstCatch === undefined) {
    state.milestones.firstCatch = state.tick
    state.events.push({ type: 'milestone', tick: state.tick, id: 'firstCatch' })
  }
}

/** Advance every trap of the planet by one tick. Mutates `state`. */
export function stepTraps(state: GameState, defs: Defs, planet: PlanetState): void {
  const cfg = defs.tuning.trap
  for (const trap of planet.traps) {
    if (trap.bait === null) continue
    if (!trap.armed) {
      if ((planet.stock[trap.bait] ?? 0) < cfg.baitCost) continue
      planet.stock[trap.bait] = (planet.stock[trap.bait] ?? 0) - cfg.baitCost
      trap.armed = true
      trap.progress = 0
    }
    if (trap.progress < cfg.catchTicks) trap.progress += 1
    if (trap.progress < cfg.catchTicks) continue
    if (freeSlots(state, planet.id) === 0) continue
    const species = baitSpecies(planet.id, trap.bait, defs)
    trap.armed = false
    trap.progress = 0
    if (species === null) continue
    spawnCatch(state, defs, planet.id, species)
  }
}

/** Derived status of a trap building (same meaning as `trapStatus`). */
export function trapBuildingStatus(state: GameState, defs: Defs, planet: PlanetId, b: TrapBuilding): TrapStatus {
  if (b.bait === null) return 'idle'
  if (!b.armed) return 'waitingBait'
  if (b.progress >= defs.tuning.trap.catchTicks && freeSlots(state, planet) === 0) return 'penFull'
  return 'armed'
}

const STATUS_OF: Record<TrapStatus, TrapBuilding['status']> = {
  idle: 'idle',
  waitingBait: 'empty',
  armed: 'ok',
  penFull: 'blocked',
}

/** Bait hand-over into a trap building: any side, only the chosen bait, only below `bufferCap`. */
export function acceptTrap(defs: Defs, b: TrapBuilding, item: Item): boolean {
  if (b.bait === null || item.type !== b.bait) return false
  if (b.buffer >= defs.tuning.trap.bufferCap) return false
  b.buffer += 1
  return true
}

/** Advance every trap building of the planet by one tick (ascending id). Mutates `state`. */
export function stepTrapBuildings(state: GameState, defs: Defs, planet: PlanetState): void {
  const cfg = defs.tuning.trap
  const traps = planet.buildings
    .filter((b): b is TrapBuilding => b.kind === 'trap')
    .sort((a, b) => a.id - b.id)
  for (const b of traps) {
    if (b.bait !== null) {
      if (!b.armed && b.buffer >= cfg.baitCost) {
        b.buffer -= cfg.baitCost
        b.armed = true
        b.progress = 0
      }
      if (b.armed) {
        if (b.progress < cfg.catchTicks) b.progress += 1
        if (b.progress >= cfg.catchTicks && freeSlots(state, planet.id) > 0) {
          const species = baitSpecies(planet.id, b.bait, defs)
          b.armed = false
          b.progress = 0
          if (species !== null) spawnCatch(state, defs, planet.id, species)
        }
      }
    }
    b.status = STATUS_OF[trapBuildingStatus(state, defs, planet.id, b)]
  }
}

/** True when a dispenser must leave `item` in stock for a waiting trap (see the header). */
export function baitReserved(planet: PlanetState, defs: Defs, item: ItemId): boolean {
  if (!planet.traps.some((t) => t.bait === item && !t.armed)) return false
  if (Object.values(defs.species).some((sp) => sp.diet === item)) return false
  return (planet.stock[item] ?? 0) <= defs.tuning.trap.baitCost
}
