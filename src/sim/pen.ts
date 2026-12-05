// Pen rules (GAME_DESIGN 5.2, 5.4 and 15 D2, D11; plan Step 9).
// Population per planet = penned + rigged creatures of that planet + its eggs, capped by planet.slots.
// Trough: a single counter per planet holding that planet's diet item (Ember coal, Mire spores: every
// species of a planet shares one diet). It refills from stock up to troughCap, but only while a penned
// creature lives there, so stock is not locked away for nothing. Each penned creature (id order) whose meter
// has room for a whole item eats one. Rigged creatures never eat from it.
// Pen drops: every penDropTicks each penned harvester adds one item to stock, cycling species.penDrops,
// whatever its hunger (D11: recovery from a no-coal soft-lock). Processors drop nothing.

import { FEED_UNITS_PER_ITEM } from './constants.ts'
import type { Creature, Defs, GameState, ItemId, PlanetId, PlanetState } from './types.ts'

/** Penned + rigged creatures of the planet plus its eggs (each holds one slot). */
export function populationOf(state: GameState, planet: PlanetId): number {
  let n = state.planets[planet].eggs.length
  for (const c of state.creatures) if (c.planet === planet) n += 1
  return n
}

/** Slots still free on the planet (never negative). */
export function freeSlots(state: GameState, planet: PlanetId): number {
  return Math.max(0, state.planets[planet].slots - populationOf(state, planet))
}

/** The diet item of the planet's own species (first in definition order), or null if none. */
export function troughItem(planet: PlanetId, defs: Defs): ItemId | null {
  for (const sp of Object.values(defs.species)) if (sp.planet === planet) return sp.diet
  return null
}

function isPenned(c: Creature): boolean {
  return c.rig === null
}

/** Refill the trough from stock, then let each penned creature eat one item when a whole item fits. */
export function stepTrough(state: GameState, defs: Defs, planet: PlanetState): void {
  const penned = state.creatures.filter((c) => c.planet === planet.id && isPenned(c))
  if (penned.length === 0) return
  const item = troughItem(planet.id, defs)
  if (item === null) return
  const cap = defs.tuning.pen.troughCap
  const take = Math.min(cap - planet.trough, planet.stock[item] ?? 0)
  if (take > 0) {
    planet.stock[item] = (planet.stock[item] ?? 0) - take
    planet.trough += take
  }
  const room = defs.tuning.hunger.feedMaxUnits - FEED_UNITS_PER_ITEM
  for (const c of penned) {
    if (planet.trough <= 0) break
    if (defs.species[c.species]?.diet !== item || c.feed > room) continue
    planet.trough -= 1
    c.feed += FEED_UNITS_PER_ITEM
  }
}

/** Pen drops: penned harvesters count up regardless of hunger and add one item to stock per penDropTicks. */
export function stepPenDrops(state: GameState, defs: Defs, planet: PlanetState): void {
  for (const c of state.creatures) {
    if (c.planet !== planet.id || !isPenned(c)) continue
    const sp = defs.species[c.species]
    if (sp === undefined || sp.role !== 'harvester' || sp.penDrops.length === 0) continue
    c.dropProgress += 1
    if (c.dropProgress < defs.tuning.pen.penDropTicks) continue
    c.dropProgress = 0
    const item = sp.penDrops[c.dropIndex % sp.penDrops.length]
    c.dropIndex = (c.dropIndex + 1) % sp.penDrops.length
    planet.stock[item] = (planet.stock[item] ?? 0) + 1
  }
}
