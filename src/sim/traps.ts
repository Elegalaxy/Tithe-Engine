// Bait traps (GAME_DESIGN 6, 15 D4; trap-building plan 2026-12-18). A trap is a grid building holding `bait`.
// Bait arrives by belt or the loadBait command into `buffer` (acceptTrap: all four sides, only the chosen bait,
// up to `bufferCap`). With `baitCost` in the buffer an unarmed trap consumes it and arms; an armed trap counts up
// to `catchTicks`; when due and a pen slot is free it rolls a wild creature of the species whose `bait` is the
// trap's bait on this planet (the 'catch' stream), pens it with a full meter, and disarms; the next tick it
// re-arms if the buffer still holds the cost (auto-repeat). With no free slot the trap holds the finished catch
// (progress stays at catchTicks) until one frees.
// Bait reserve: a dispenser does not take a non-diet bait item (ore) out of stock while a trap set to it waits
// empty and stock is at or below `baitCost`, so a hungry smelter cannot keep stock under the cost forever.
// A dispenser facing a trap is never held back; diet items (coal) never are either.
// The tier 3 feed tube (harness.ts) keeps the same reserve (`trapShort`) while its creature is still fed.
// Status is derived (`trapStatus`) and also written to `b.status` each tick.

import { rollWild } from './creatures.ts'
import { neighbor } from './grid.ts'
import { freeSlots } from './pen.ts'
import type { Defs, Dir, GameState, Item, ItemId, PlanetId, PlanetState, SpeciesId, Trap } from './types.ts'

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

/** Derived trap status for the UI: idle (no bait), waitingBait (not armed), armed, penFull (catch due, no slot). */
export function trapStatus(state: GameState, defs: Defs, planet: PlanetId, b: Trap): TrapStatus {
  if (b.bait === null) return 'idle'
  if (!b.armed) return 'waitingBait'
  if (b.progress >= defs.tuning.trap.catchTicks && freeSlots(state, planet) === 0) return 'penFull'
  return 'armed'
}

const STATUS_OF: Record<TrapStatus, Trap['status']> = {
  idle: 'idle',
  waitingBait: 'empty',
  armed: 'ok',
  penFull: 'blocked',
}

/** Bait hand-over into a trap building: any side, only the chosen bait, only below `bufferCap`. */
export function acceptTrap(defs: Defs, b: Trap, item: Item): boolean {
  if (b.bait === null || item.type !== b.bait) return false
  if (b.buffer >= defs.tuning.trap.bufferCap) return false
  b.buffer += 1
  return true
}

/** Advance every trap building of the planet by one tick (ascending id). Mutates `state`. */
export function stepTraps(state: GameState, defs: Defs, planet: PlanetState): void {
  const cfg = defs.tuning.trap
  const traps = planet.buildings
    .filter((b): b is Trap => b.kind === 'trap')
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
    b.status = STATUS_OF[trapStatus(state, defs, planet.id, b)]
  }
}

/** A trap set to `item` waits empty and the planet's stock of it is at or below the bait cost. */
export function trapShort(planet: PlanetState, defs: Defs, item: ItemId): boolean {
  const waiting = planet.buildings.some(
    (b) => b.kind === 'trap' && b.bait === item && !b.armed && b.buffer < defs.tuning.trap.baitCost,
  )
  return waiting && (planet.stock[item] ?? 0) <= defs.tuning.trap.baitCost
}

/** True when the dispenser `d` must leave `item` in stock for a waiting trap (see the header). */
export function baitReserved(planet: PlanetState, defs: Defs, item: ItemId, d: { x: number; y: number; dir: Dir }): boolean {
  const n = neighbor(d.x, d.y, d.dir)
  const frontId = planet.tiles[n.y * planet.size.width + n.x]
  if (n.x >= 0 && n.y >= 0 && n.x < planet.size.width && n.y < planet.size.height && frontId !== null) {
    const front = planet.buildings.find((o) => o.id === frontId)
    if (front !== undefined && front.kind === 'trap') return false
  }
  if (!trapShort(planet, defs, item)) return false
  return !Object.values(defs.species).some((sp) => sp.diet === item)
}
