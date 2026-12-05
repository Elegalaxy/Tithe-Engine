// Bait traps (GAME_DESIGN 6, 15 D4; plan Step 10). Traps live in the pen panel, not on the grid.
// A trap with bait set and `baitCost` of that item in the planet's stock consumes it and arms.
// An armed trap counts up to `catchTicks`; when due and a pen slot is free it rolls a wild creature
// of the species whose `bait` is the trap's bait on this planet (the 'catch' stream), pens it with
// a full meter, and disarms; the next tick it re-arms if bait is still in stock (D4 auto-repeat).
// With no free slot the trap holds the finished catch (progress stays at catchTicks) until one frees.
// Status is derived (`trapStatus`), not stored, so the Trap shape and stateHash stay unchanged.

import { rollWild } from './creatures.ts'
import { freeSlots } from './pen.ts'
import type { Defs, GameState, ItemId, PlanetId, PlanetState, SpeciesId, Trap } from './types.ts'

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
    const wild = rollWild(state.rng.catch, species, defs)
    const id = state.nextId
    state.nextId += 1
    state.creatures.push({
      id,
      species,
      planet: planet.id,
      speed: wild.speed,
      yield: wild.yield,
      appetite: wild.appetite,
      feed: wild.feed,
      rig: null,
      dropProgress: 0,
      dropIndex: 0,
    })
    state.events.push({ type: 'caught', tick: state.tick, planet: planet.id, creatureId: id, species })
    if (state.milestones.firstCatch === undefined) {
      state.milestones.firstCatch = state.tick
      state.events.push({ type: 'milestone', tick: state.tick, id: 'firstCatch' })
    }
  }
}
