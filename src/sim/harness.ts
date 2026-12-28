// Harness buildings with a rigged creature (plan Step 7, GAME_DESIGN 5.2, 8.2, 9).
// A harness holds at most one creature (`creatureId`; the creature's `rig` is the harness id).
//   Harvester (species.role 'harvester'): while rigged on a deposit tile it works. Each tick
//     progress += workPct(creature, tier, lockdown) (hunger x harness x lockdown, integer). A cycle
//     completes at cycleTicks(harvestTicks, speed) x WORK_PER_CYCLE_TICK and yields 1 of the
//     deposit item, +1 more on a (yield x yieldBonusPctPerPoint)% roll on the 'yield' stream.
//     Output sits in `output` (cap tuning.harness.harvesterOutputCap; progress pauses when full,
//     a bonus item may overshoot the cap by one so no item is lost) and is pushed out of the
//     front each tick the front tile accepts.
//     Self-feeding (GAME_DESIGN 5.2): on a deposit of its own diet it first eats one item from its output
//     whenever a whole item fits its meter, so only the surplus goes out. It does not wake a creature that
//     is dormant with an empty output.
//   Processor (species.role 'processor', plan Step 8): runs its recipe. The recipe is the harness `recipe`
//     (beetle: smelt/render/stamp/cast, moth: weave/cure; set by `configure`); `rig` sets the species'
//     defaultRecipe (moth: weave) when the harness has none it can run; a species with exactly one recipe
//     always runs it. Recipes with an `unlockTier` are locked until the tribute tier reaches it. A cycle starts when every input holds a full batch and the output
//     has room: it consumes the batch, then progress += workPct per tick toward cycleTicks(baseTicks,
//     speed) x WORK_PER_CYCLE_TICK; on completion 1 output item (+1 on the yield roll, may overshoot the
//     cap by one). If the next batch is ready at completion the leftover work carries over, else it is
//     dropped. Dormant creatures do not progress. Output is pushed out of the front like a harvester's.
//   Accepts (from back, left, right; never the front), in order: the species' diet item, only while a whole
//     item fits (feed <= max - FEED_UNITS_PER_ITEM, GAME_DESIGN 8.2); then a recipe input below its cap
//     (qty x tuning.harness.inputBatches[tier - 1]), refused while the creature is dormant so the belt stalls.
//   Status: empty (no creature), noRecipe, dormant (feed 0), blocked (output full), ok, idle (nothing to do).
//   Upgrades are bought with `upgradeHarness`, one tier at a time (tuning.harness.upgrades; `tierCompleted`).
//   Tier 3 has a feed tube: at the start of each step, a rigged creature with room for a whole item takes one
//     diet item from planet stock (this also wakes a dormant one). While the creature is still fed it leaves
//     the stock a waiting trap needs as bait (traps.ts trapShort); a dormant one takes it anyway.
//   Tier 2 and up (only after flags.tier1Complete) has a second output nozzle on the
//   harness's RIGHT side (`side2Dir`, clockwise of the front) when `side2` is on: output alternates front/side
//   by `rr` (0 = front next, 1 = side next), falling back to the other when one refuses.
// Output items carry `made: true` for the `firstLine` milestone (see depot.ts).

import { FEED_UNITS_PER_ITEM } from './constants.ts'
import { WORK_PER_CYCLE_TICK, cycleTicks, hungerState, workPct } from './creatures.ts'
import { buildingAt, depositAt, neighbor } from './grid.ts'
import { nextInt } from './rng.ts'
import { noteUsed } from './tally.ts'
import { opposite, tryInsert } from './transfer.ts'
import { trapShort } from './traps.ts'
import type { Building, Creature, Defs, Dir, GameState, Item, PlanetState, RecipeDef, RecipeId, SpeciesDef, SpeciesId } from './types.ts'

type Harness = Extract<Building, { kind: 'harness' }>

function riggedCreature(state: GameState, b: Harness): Creature | undefined {
  if (b.creatureId === null) return undefined
  return state.creatures.find((c) => c.id === b.creatureId)
}

/** The recipes of a species that the current tribute tier has unlocked, in species order. */
export function unlockedRecipes(state: GameState, defs: Defs, speciesId: SpeciesId): RecipeId[] {
  return (defs.species[speciesId]?.recipes ?? []).filter((id) => state.tribute.tier >= (defs.recipes[id]?.unlockTier ?? 1))
}

/** The recipe a harness runs for its creature, or null (harvester, no recipe set, or one the species cannot run). */
export function activeRecipe(defs: Defs, species: SpeciesDef, b: Harness): RecipeDef | null {
  if (species.role !== 'processor') return null
  const id = species.recipes.length === 1 ? species.recipes[0] : b.recipe
  if (id === null || !species.recipes.includes(id)) return null
  return defs.recipes[id] ?? null
}

export function acceptHarness(state: GameState, defs: Defs, b: Harness, item: Item, fromDir: Dir): boolean {
  if (fromDir === b.dir) return false
  const creature = riggedCreature(state, b)
  if (creature === undefined) return false
  const species = defs.species[creature.species]
  if (species === undefined) return false
  const max = defs.tuning.hunger.feedMaxUnits
  if (item.type === species.diet && creature.feed <= max - FEED_UNITS_PER_ITEM) {
    creature.feed += FEED_UNITS_PER_ITEM
    return true
  }
  const recipe = activeRecipe(defs, species, b)
  if (recipe === null || hungerState(creature.feed, defs) === 'dormant') return false
  const qty = recipe.inputs[item.type]
  if (qty === undefined) return false
  const have = b.input[item.type] ?? 0
  if (have >= qty * defs.tuning.harness.inputBatches[b.tier - 1]) return false
  b.input[item.type] = have + 1
  return true
}

/** Direction of a tier 2 harness's second output nozzle: its right-hand side (clockwise of the front). */
export function side2Dir(dir: Dir): Dir {
  return ((dir + 1) % 4) as Dir
}

function tryPush(state: GameState, defs: Defs, planet: PlanetState, b: Harness, dir: Dir, first: Item): boolean {
  const n = neighbor(b.x, b.y, dir)
  const targetId = buildingAt(planet, n.x, n.y)
  const target = targetId === null ? undefined : planet.buildings.find((o) => o.id === targetId)
  return target !== undefined && tryInsert(state, defs, planet, target, first, opposite(dir))
}

/** Whether tribute tier `n` is complete (tier 1 is read from its flag). */
export function tierCompleted(state: GameState, n: number): boolean {
  return n === 1 ? state.flags.tier1Complete : state.tribute.tier > n
}

function pushOutput(state: GameState, defs: Defs, planet: PlanetState, b: Harness, moved: Set<number>): void {
  const first = b.output[0]
  if (first === undefined) return
  if (b.tier >= 2 && b.side2) {
    // rr names the output served first: 0 = front, 1 = side. If it refuses the other is tried;
    // after a push rr points at the output not used.
    const order: Dir[] = b.rr === 0 ? [b.dir, side2Dir(b.dir)] : [side2Dir(b.dir), b.dir]
    for (const dir of order) {
      if (!tryPush(state, defs, planet, b, dir, first)) continue
      b.output.shift()
      moved.add(first.id)
      b.rr = dir === b.dir ? 1 : 0
      return
    }
    return
  }
  if (!tryPush(state, defs, planet, b, b.dir, first)) return
  b.output.shift()
  moved.add(first.id)
}

/** A harvester standing on its own food eats from its output buffer before the rest is pushed out. */
function selfFeed(defs: Defs, planet: PlanetState, b: Harness, creature: Creature): void {
  const species = defs.species[creature.species]
  if (species?.role !== 'harvester' || depositAt(planet, b.x, b.y) !== species.diet) return
  if (b.output[0]?.type !== species.diet || creature.feed > defs.tuning.hunger.feedMaxUnits - FEED_UNITS_PER_ITEM) return
  b.output.shift()
  creature.feed += FEED_UNITS_PER_ITEM
}

/** Tier 3: the tube draws one diet item from planet stock while a whole item fits the meter. */
function feedTube(defs: Defs, planet: PlanetState, b: Harness, creature: Creature): void {
  if (b.tier < 3 || creature.feed > defs.tuning.hunger.feedMaxUnits - FEED_UNITS_PER_ITEM) return
  const diet = defs.species[creature.species]?.diet
  if (diet === undefined || (planet.stock[diet] ?? 0) <= 0) return
  if (creature.feed > 0 && trapShort(planet, defs, diet)) return
  planet.stock[diet] = (planet.stock[diet] ?? 0) - 1
  noteUsed(planet, diet)
  creature.feed += FEED_UNITS_PER_ITEM
}

function makeItem(state: GameState, type: string): Item {
  const item: Item = { id: state.nextId, type, made: true }
  state.nextId += 1
  return item
}

function hasBatch(b: Harness, recipe: RecipeDef): boolean {
  return Object.entries(recipe.inputs).every(([item, qty]) => (b.input[item] ?? 0) >= qty)
}

function consumeBatch(b: Harness, recipe: RecipeDef): void {
  for (const [item, qty] of Object.entries(recipe.inputs)) b.input[item] = (b.input[item] ?? 0) - qty
}

function stepProcessor(
  state: GameState,
  defs: Defs,
  b: Harness,
  creature: Creature,
  species: SpeciesDef,
  pct: number,
): void {
  const recipe = activeRecipe(defs, species, b)
  if (recipe === null) {
    b.status = 'noRecipe'
    return
  }
  if (pct === 0) {
    b.status = 'dormant'
    return
  }
  const cap = defs.tuning.harness.harvesterOutputCap
  // progress > 0 means a cycle is under way (its batch is already consumed).
  if (b.progress === 0) {
    if (!hasBatch(b, recipe)) {
      b.status = 'idle'
      return
    }
    if (b.output.length >= cap) {
      b.status = 'blocked'
      return
    }
    consumeBatch(b, recipe)
  }
  b.status = 'ok'
  b.progress += pct
  const target = cycleTicks(recipe.baseTicks, creature.speed, defs) * WORK_PER_CYCLE_TICK
  if (b.progress < target) return
  b.progress -= target
  b.output.push(makeItem(state, recipe.output))
  const bonusPct = creature.yield * defs.tuning.hunger.yieldBonusPctPerPoint
  if (bonusPct > 0 && nextInt(state.rng.yield, 1, 100) <= bonusPct) b.output.push(makeItem(state, recipe.output))
  if (b.progress > 0) {
    if (hasBatch(b, recipe) && b.output.length < cap) consumeBatch(b, recipe)
    else b.progress = 0
  }
}

export function stepHarness(
  state: GameState,
  defs: Defs,
  planet: PlanetState,
  b: Harness,
  moved: Set<number>,
): void {
  const creature = riggedCreature(state, b)
  if (creature !== undefined) {
    feedTube(defs, planet, b, creature)
    selfFeed(defs, planet, b, creature)
  }
  pushOutput(state, defs, planet, b, moved)
  if (creature === undefined) {
    b.status = 'empty'
    return
  }
  const species = defs.species[creature.species]
  const pct = workPct(creature, b.tier, state.shield.lockdown, defs)
  if (species === undefined) {
    b.status = 'idle'
    return
  }
  if (species.role === 'processor') {
    stepProcessor(state, defs, b, creature, species, pct)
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
