// The tick loop (plan Step 4). `runTicks` clones the state once and steps the clone.
// Each tick, in this order (plan section 5): (1) events are cleared; (2) for each planet
// [ember, mire, rime]: every creature of the planet drains feed (even blocked or idle), then buildings update in `updateOrder` order then trough refill and penned feeding, traps (traps.ts), eggs (Step 11), pen drops, coal relief (pen.ts), then buildings; (3) ship (ship.ts), then shield and flow hooks (empty until their steps);
// (4) `state.tick` advances. Rules:
//   - Belt: every tuning.logistics.beltStepTicks ticks on the global tick, slot 1 pushes to the
//     front neighbour with tryInsert, then slot 0 moves to slot 1 if empty. An item moves at most
//     once per tick (the `moved` set). `stalled` is true when slot 1 was full and could not push.
//   - Burrow ends step like belts; a mouth's front slot goes to its exit's back slot (burrow.ts).
//   - Dispenser: see depot.ts. Intake and altar only accept (transfer.ts, depot.ts).
//   - Splitter, merger, filter: see logistics.ts. Harness: see harness.ts.
// Updates depend on belt chains only, never on coordinates, so every facing behaves alike.

import { burrowPartner } from './burrow.ts'
import type { BurrowEnd } from './burrow.ts'
import { drainFeed } from './creatures.ts'
import { stepDispenser } from './depot.ts'
import { buildingAt, neighbor } from './grid.ts'
import { stepHarness } from './harness.ts'
import { limitHolds } from './intake.ts'
import { stepRouting } from './logistics.ts'
import { stepPenDrops, stepRelief, stepTrough } from './pen.ts'
import { updateOrder } from './order.ts'
import { stepEggs } from './breeding.ts'
import { stepFlow } from './offline.ts'
import { stepShield } from './shield.ts'
import { stepShip } from './ship.ts'
import { stepTraps } from './traps.ts'
import { opposite, tryInsert } from './transfer.ts'
import { PLANET_IDS } from './types.ts'
import type { Building, Defs, GameState, Item, PlanetState, SimEvent } from './types.ts'

type BeltBuilding = Extract<Building, { kind: 'belt' }> | BurrowEnd

/** Move `front` out of the belt: a mouth sends it through the tunnel, anything else to the tile it faces. */
function pushFront(state: GameState, defs: Defs, planet: PlanetState, b: BeltBuilding, front: Item): boolean {
  if (b.kind === 'burrow') {
    const exit = burrowPartner(planet, b, defs.tuning.logistics.burrowMaxHidden)
    if (exit === null || exit.slots[0] !== null) return false
    exit.slots[0] = front
    return true
  }
  const n = neighbor(b.x, b.y, b.dir)
  const targetId = buildingAt(planet, n.x, n.y)
  const target = targetId === null ? undefined : planet.buildings.find((o) => o.id === targetId)
  return target !== undefined && tryInsert(state, defs, planet, target, front, opposite(b.dir))
}

function stepBelt(state: GameState, defs: Defs, planet: PlanetState, b: BeltBuilding, moved: Set<number>): void {
  if (state.tick % defs.tuning.logistics.beltStepTicks === 0) {
    const front = b.slots[1] ?? null
    let stalled = false
    if (front !== null) {
      if (!moved.has(front.id) && pushFront(state, defs, planet, b, front)) {
        b.slots[1] = null
        moved.add(front.id)
      } else {
        stalled = true
      }
    }
    const back = b.slots[0] ?? null
    if (back !== null && b.slots[1] === null && !moved.has(back.id)) {
      b.slots[1] = back
      b.slots[0] = null
      moved.add(back.id)
    }
    b.stalled = stalled
  }
  if (b.stalled) b.status = 'blocked'
  else b.status = b.slots[0] !== null || b.slots[1] !== null ? 'ok' : 'idle'
}

function stepPlanet(state: GameState, defs: Defs, planet: PlanetState): void {
  if (!planet.unlocked) return
  for (const c of state.creatures) if (c.planet === planet.id) drainFeed(c, defs)
  stepTrough(state, defs, planet)
  stepTraps(state, defs, planet)
  stepEggs(state, defs, planet)
  stepPenDrops(state, defs, planet)
  stepRelief(state, defs, planet)
  const moved = new Set<number>()
  for (const id of updateOrder(planet, defs.tuning.logistics.burrowMaxHidden)) {
    const b = planet.buildings.find((o) => o.id === id)
    if (b === undefined) continue
    switch (b.kind) {
      case 'belt':
      case 'burrow':
      case 'burrowExit':
        stepBelt(state, defs, planet, b, moved)
        break
      case 'dispenser':
        stepDispenser(state, defs, planet, b, moved)
        break
      case 'splitter':
      case 'merger':
      case 'filter':
        stepRouting(state, defs, planet, b, moved)
        break
      case 'harness':
        stepHarness(state, defs, planet, b, moved)
        break
      case 'trap':
        // Stepped in stepTraps; bait pushed in by belts this tick is used next tick.
        break
      case 'intake':
        // Belts push only every few ticks: an Intake at its limit stays blocked in between.
        if (b.status !== 'blocked' || !limitHolds(state, planet.id, b)) b.status = 'idle'
        break
      case 'altar':
        // Reset first; the accept hooks set 'ok' when a belt pushes an item in this tick.
        b.status = 'idle'
        break
      default:
        break
    }
  }
}

/** Advance the (already cloned) state by one tick. Mutates `state`. */
export function stepTick(state: GameState, defs: Defs): void {
  state.events = []
  for (const id of PLANET_IDS) stepPlanet(state, defs, state.planets[id])
  stepShip(state, defs)
  stepShield(state, defs)
  stepFlow(state, defs)
  state.tick += 1
}

/**
 * Run `n` ticks on a clone of `state`; the input is never mutated. `onEvents`, if given, is
 * called after every tick that produced events (`state.events` only keeps the last tick's).
 */
export function runTicks(state: GameState, defs: Defs, n: number, onEvents?: (events: SimEvent[]) => void): GameState {
  const draft = structuredClone(state)
  if (!Number.isInteger(n) || n < 0) return draft
  for (let i = 0; i < n; i += 1) {
    stepTick(draft, defs)
    if (onEvents !== undefined && draft.events.length > 0) onEvents(draft.events)
  }
  return draft
}
