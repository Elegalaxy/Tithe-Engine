// Harness buildings with a rigged creature (plan Step 7, GAME_DESIGN 5.2, 8.2, 9).
// A harness holds at most one creature (`creatureId`; the creature's `rig` is the harness id).
//   Harvester (species.role 'harvester'): while rigged on a deposit tile it works. Each tick
//     progress += workPct(creature, tier, lockdown) (hunger x harness x lockdown, integer). A cycle
//     completes at cycleTicks(harvestTicks, speed) x WORK_PER_CYCLE_TICK and yields 1 of the
//     deposit item, +1 more on a (yield x yieldBonusPctPerPoint)% roll on the 'yield' stream.
//     Output sits in `output` (cap tuning.harness.harvesterOutputCap; progress pauses when full,
//     a bonus item may overshoot the cap by one so no item is lost) and is pushed out of the
//     front each tick the front tile accepts.
//   Processor species: recipes arrive in Step 8; until then they do nothing (status idle/dormant).
//   Accepts (from back, left, right; never the front): only the species' diet item, and only
//     while feed < max (+FEED_UNITS_PER_ITEM, clamped to max).
//   Status: empty (no creature), dormant (feed 0), blocked (output full), ok, idle (nothing to do).
// Output items carry `made: true` for the `firstLine` milestone (see depot.ts).

import { FEED_UNITS_PER_ITEM } from './constants.ts'
import { WORK_PER_CYCLE_TICK, cycleTicks, workPct } from './creatures.ts'
import { buildingAt, depositAt, neighbor } from './grid.ts'
import { nextInt } from './rng.ts'
import { opposite, tryInsert } from './transfer.ts'
import type { Building, Creature, Defs, Dir, GameState, Item, PlanetState } from './types.ts'

type Harness = Extract<Building, { kind: 'harness' }>

function riggedCreature(state: GameState, b: Harness): Creature | undefined {
  if (b.creatureId === null) return undefined
  return state.creatures.find((c) => c.id === b.creatureId)
}

export function acceptHarness(state: GameState, defs: Defs, b: Harness, item: Item, fromDir: Dir): boolean {
  if (fromDir === b.dir) return false
  const creature = riggedCreature(state, b)
  if (creature === undefined) return false
  const species = defs.species[creature.species]
  if (species === undefined || item.type !== species.diet) return false
  const max = defs.tuning.hunger.feedMaxUnits
  if (creature.feed >= max) return false
  creature.feed = Math.min(max, creature.feed + FEED_UNITS_PER_ITEM)
  return true
}

function pushOutput(state: GameState, defs: Defs, planet: PlanetState, b: Harness, moved: Set<number>): void {
  const first = b.output[0]
  if (first === undefined) return
  const n = neighbor(b.x, b.y, b.dir)
  const targetId = buildingAt(planet, n.x, n.y)
  const target = targetId === null ? undefined : planet.buildings.find((o) => o.id === targetId)
  if (target === undefined || !tryInsert(state, defs, planet, target, first, opposite(b.dir))) return
  b.output.shift()
  moved.add(first.id)
}

function makeItem(state: GameState, type: string): Item {
  const item: Item = { id: state.nextId, type, made: true }
  state.nextId += 1
  return item
}

export function stepHarness(
  state: GameState,
  defs: Defs,
  planet: PlanetState,
  b: Harness,
  moved: Set<number>,
): void {
  pushOutput(state, defs, planet, b, moved)
  const creature = riggedCreature(state, b)
  if (creature === undefined) {
    b.status = 'empty'
    return
  }
  const species = defs.species[creature.species]
  const pct = workPct(creature, b.tier, state.shield.lockdown, defs)
  if (species === undefined || species.role !== 'harvester') {
    b.status = pct === 0 ? 'dormant' : 'idle'
    return
  }
  const deposit = depositAt(planet, b.x, b.y)
  if (deposit === null) {
    b.status = 'idle'
    return
  }
  if (pct === 0) {
    b.status = 'dormant'
    return
  }
  if (b.output.length >= defs.tuning.harness.harvesterOutputCap) {
    b.status = 'blocked'
    return
  }
  b.status = 'ok'
  b.progress += pct
  const target = cycleTicks(defs.harvestTicks, creature.speed, defs) * WORK_PER_CYCLE_TICK
  if (b.progress < target) return
  b.progress -= target
  b.output.push(makeItem(state, deposit))
  const bonusPct = creature.yield * defs.tuning.hunger.yieldBonusPctPerPoint
  if (bonusPct > 0 && nextInt(state.rng.yield, 1, 100) <= bonusPct) b.output.push(makeItem(state, deposit))
}
