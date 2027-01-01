// applyCommand(state, defs, cmd) -> { state, result } (plan sections 4 and Step 3).
// Commands are untrusted and never throw. The input state is never mutated: a valid command
// works on one structuredClone; a rejected command returns the ORIGINAL state object and a
// `commandRejected` event inside the result (not in state.events), so stateHash is unchanged.
// Handled now: loadBait (trap buildings), place, remove, rotate, configure, rig, unrig, topUp, buySlots, retire, breed, repairShip, setManifest, upgradeHarness, dismissEnd, setRoute. Costs are paid from the planet's stock and
// removal refunds 100% plus any items held inside the building. Other command types are
// rejected as 'not implemented' until their plan step.

import { FEED_UNITS_PER_ITEM, MAX_INTAKE_LIMIT } from './constants.ts'
import { breedTraits } from './breeding.ts'
import { isBurrowEnd } from './burrow.ts'
import { essenceOf } from './creatures.ts'
import { tierCompleted, unlockedRecipes } from './harness.ts'
import { freeSlots } from './pen.ts'
import { isManifestItem, planetCharted, shipCapacity } from './ship.ts'
import { baitItems } from './traps.ts'
import { buildingAt, canPlace, depositAt, inBounds, isPlanetId, placeCost, removeRefund, tileIndex } from './grid.ts'
import type { PlaceCommand } from './grid.ts'
import type {
  Building,
  Command,
  CommandResult,
  Defs,
  Dir,
  GameState,
  ItemId,
  PlanetId,
  PlanetState,
} from './types.ts'

export type ApplyOutcome = { state: GameState; result: CommandResult }
type ConfigCommand = Extract<Command, { type: 'configure' }>

function reject(state: GameState, cmd: unknown, reason: string): ApplyOutcome {
  const command =
    typeof cmd === 'object' && cmd !== null && typeof (cmd as { type?: unknown }).type === 'string'
      ? (cmd as { type: string }).type
      : 'unknown'
  return {
    state,
    result: { ok: false, reason, event: { type: 'commandRejected', tick: state.tick, command, reason } },
  }
}

function addStock(planet: PlanetState, item: ItemId, qty: number): void {
  if (qty > 0) planet.stock[item] = (planet.stock[item] ?? 0) + qty
}

/** Every item a building holds, returned to stock when it is removed or reconfigured. */
function heldItems(b: Building, defs: Defs): ItemId[] {
  switch (b.kind) {
    case 'belt':
    case 'burrow':
    case 'burrowExit':
      return b.slots.flatMap((s) => (s === null ? [] : [s.type]))
    case 'splitter':
    case 'merger':
    case 'filter':
      return b.buf === null ? [] : [b.buf.type]
    case 'harness': {
      const held = b.output.map((i) => i.type)
      for (const [item, qty] of Object.entries(b.input)) for (let i = 0; i < qty; i += 1) held.push(item)
      return held
    }
    case 'trap': {
      if (b.bait === null) return []
      const n = b.buffer + (b.armed ? defs.tuning.trap.baitCost : 0)
      return new Array<ItemId>(n).fill(b.bait)
    }
    default:
      return []
  }
}

function newBuilding(kind: PlaceCommand['kind'], id: number, x: number, y: number, dir: Dir, defs: Defs): Building {
  const base = { id, x, y, dir, status: 'idle' as const }
  switch (kind) {
    case 'belt':
    case 'burrow':
    case 'burrowExit':
      return {
        ...base,
        kind,
        slots: new Array<null>(defs.tuning.logistics.beltCapacity).fill(null),
        stalled: false,
      }
    case 'splitter':
    case 'merger':
      return { ...base, kind, buf: null, rr: 0 }
    case 'filter':
      return { ...base, kind, filterItem: null, buf: null }
    case 'intake':
      return { ...base, kind, limit: null }
    case 'altar':
      return { ...base, kind }
    case 'dispenser':
      return { ...base, kind, item: null, cooldown: 0 }
    case 'trap':
      return { ...base, kind, bait: null, buffer: 0, progress: 0, armed: false }
    case 'harness':
      return {
        ...base,
        kind,
        tier: 1,
        creatureId: null,
        recipe: null,
        input: {},
        output: [],
        progress: 0,
        rr: 0,
        side2: false,
      }
  }
}

function place(state: GameState, defs: Defs, cmd: PlaceCommand): ApplyOutcome {
  const why = canPlace(state, defs, cmd)
  if (why !== null) return reject(state, cmd, why)
  const next = structuredClone(state)
  const planet = next.planets[cmd.planet]
  for (const [item, qty] of Object.entries(placeCost(state, defs, cmd.planet, cmd.kind))) {
    planet.stock[item] = (planet.stock[item] ?? 0) - qty
  }
  const b = newBuilding(cmd.kind, next.nextId, cmd.x, cmd.y, cmd.dir, defs)
  next.nextId += 1
  planet.buildings.push(b)
  planet.tiles[tileIndex(planet, cmd.x, cmd.y)] = b.id
  return { state: next, result: { ok: true } }
}

/** Locate the building at the command's tile, or return the reject reason. */
function locate(
  state: GameState,
  cmd: { planet: unknown; x: unknown; y: unknown },
): { planet: PlanetState; id: number } | string {
  if (!isPlanetId(cmd.planet) || !Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) return 'invalid command'
  const planet = state.planets[cmd.planet]
  if (!planet.unlocked) return 'planet locked'
  if (!inBounds(planet, cmd.x as number, cmd.y as number)) return 'out of bounds'
  const id = buildingAt(planet, cmd.x as number, cmd.y as number)
  if (id === null) return 'nothing there'
  return { planet, id }
}

function remove(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'remove' }>): ApplyOutcome {
  const found = locate(state, cmd)
  if (typeof found === 'string') return reject(state, cmd, found)
  const next = structuredClone(state)
  const planet = next.planets[cmd.planet]
  const idx = planet.buildings.findIndex((b) => b.id === found.id)
  const b = planet.buildings[idx]
  for (const [item, qty] of Object.entries(removeRefund(state, defs, cmd.planet, b.kind))) addStock(planet, item, qty)
  for (const item of heldItems(b, defs)) addStock(planet, item, 1)
  // An upgraded harness gives back every upgrade as well (D3: removal refunds 100%).
  if (b.kind === 'harness' && b.tier > 1) {
    for (const up of defs.tuning.harness.upgrades.slice(0, b.tier - 1)) {
      for (const [item, qty] of Object.entries(up.cost)) addStock(planet, item, qty)
      next.essence += up.essence
    }
  }
  if (b.kind === 'harness' && b.creatureId !== null) {
    const creature = next.creatures.find((c) => c.id === b.creatureId)
    if (creature !== undefined) creature.rig = null
  }
  planet.buildings.splice(idx, 1)
  planet.tiles[tileIndex(planet, b.x, b.y)] = null
  return { state: next, result: { ok: true } }
}

/** rotate: turning one end of a Burrow breaks or remakes its tunnel, so that end's items go to stock. */
function rotate(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'rotate' }>): ApplyOutcome {
  const found = locate(state, cmd)
  if (typeof found === 'string') return reject(state, cmd, found)
  const next = structuredClone(state)
  const planet = next.planets[cmd.planet]
  const b = planet.buildings.find((x) => x.id === found.id)
  if (b === undefined) return reject(state, cmd, 'nothing there')
  if (isBurrowEnd(b)) {
    for (const item of heldItems(b, defs)) addStock(planet, item, 1)
    b.slots.fill(null)
    b.stalled = false
  }
  b.dir = ((b.dir + 1) % 4) as Dir
  return { state: next, result: { ok: true } }
}

/** Validate configure fields against the building kind; returns a reason or null. */
function configReason(state: GameState, b: Building, cmd: ConfigCommand, defs: Defs, planet: PlanetId): string | null {
  const isItem = (v: unknown): boolean => typeof v === 'string' && defs.items[v] !== undefined
  if (cmd.filterItem !== undefined) {
    if (b.kind !== 'filter') return 'wrong kind'
    if (cmd.filterItem !== null && !isItem(cmd.filterItem)) return 'invalid config'
  }
  if (cmd.item !== undefined) {
    if (b.kind !== 'dispenser') return 'wrong kind'
    if (cmd.item !== null && !isItem(cmd.item)) return 'invalid config'
  }
  if (cmd.recipe !== undefined) {
    if (b.kind !== 'harness') return 'wrong kind'
    if (cmd.recipe !== null && (typeof cmd.recipe !== 'string' || defs.recipes[cmd.recipe] === undefined)) {
      return 'invalid config'
    }
    // A locked recipe is refused, rigged or not.
    if (cmd.recipe !== null && state.tribute.tier < (defs.recipes[cmd.recipe]?.unlockTier ?? 1)) return 'recipe locked'
    // With a creature rigged the recipe must be one its species can run. While only one recipe is unlocked
    // it cannot be cleared; configuring it again is a no-op, anything else is rejected.
    const creature = b.creatureId === null ? undefined : state.creatures.find((c) => c.id === b.creatureId)
    const runnable = creature === undefined ? undefined : unlockedRecipes(state, defs, creature.species)
    if (runnable !== undefined) {
      if (cmd.recipe === null ? runnable.length === 1 : !runnable.includes(cmd.recipe)) return 'species cannot run that recipe'
    }
  }
  if (cmd.bait !== undefined) {
    if (b.kind !== 'trap') return 'wrong kind'
    if (cmd.bait !== null && (typeof cmd.bait !== 'string' || !baitItems(planet, defs).includes(cmd.bait))) {
      return 'not a bait here'
    }
  }
  if (cmd.limit !== undefined) {
    if (b.kind !== 'intake') return 'wrong kind'
    if (cmd.limit !== null && (!Number.isInteger(cmd.limit) || cmd.limit < 1 || cmd.limit > MAX_INTAKE_LIMIT)) return 'invalid config'
  }
  if (cmd.side2 !== undefined) {
    if (b.kind !== 'harness') return 'wrong kind'
    if (typeof cmd.side2 !== 'boolean') return 'invalid config'
  }
  return null
}

function configure(state: GameState, defs: Defs, cmd: ConfigCommand): ApplyOutcome {
  const found = locate(state, cmd)
  if (typeof found === 'string') return reject(state, cmd, found)
  const current = found.planet.buildings.find((x) => x.id === found.id)
  if (current === undefined) return reject(state, cmd, 'nothing there')
  const why = configReason(state, current, cmd, defs, cmd.planet)
  if (why !== null) return reject(state, cmd, why)
  const next = structuredClone(state)
  const planet = next.planets[cmd.planet]
  const b = planet.buildings.find((x) => x.id === found.id)
  if (b === undefined) return reject(state, cmd, 'nothing there')
  if (b.kind === 'filter' && cmd.filterItem !== undefined && cmd.filterItem !== b.filterItem) {
    for (const item of heldItems(b, defs)) addStock(planet, item, 1)
    b.buf = null
    b.filterItem = cmd.filterItem
  }
  if (b.kind === 'dispenser' && cmd.item !== undefined) b.item = cmd.item
  if (b.kind === 'intake' && cmd.limit !== undefined) b.limit = cmd.limit
  if (b.kind === 'trap' && cmd.bait !== undefined && cmd.bait !== b.bait) {
    for (const item of heldItems(b, defs)) addStock(planet, item, 1)
    b.buffer = 0
    b.armed = false
    b.progress = 0
    b.bait = cmd.bait
  }
  if (b.kind === 'harness') {
    if (cmd.recipe !== undefined && cmd.recipe !== b.recipe) {
      for (const item of heldItems(b, defs)) addStock(planet, item, 1)
      b.input = {}
      b.output = []
      b.progress = 0
      b.recipe = cmd.recipe
    }
    if (cmd.side2 !== undefined) b.side2 = cmd.side2
  }
  return { state: next, result: { ok: true } }
}

type RigCommand = Extract<Command, { type: 'rig' }>

/** rig: a penned creature goes into an empty harness on its own planet (deposit rules by role). */
function rig(state: GameState, defs: Defs, cmd: RigCommand): ApplyOutcome {
  if (!Number.isInteger(cmd.creatureId) || !Number.isInteger(cmd.x) || !Number.isInteger(cmd.y)) {
    return reject(state, cmd, 'invalid command')
  }
  const creature = state.creatures.find((c) => c.id === cmd.creatureId)
  if (creature === undefined) return reject(state, cmd, 'no such creature')
  if (creature.rig !== null) return reject(state, cmd, 'already rigged')
  const species = defs.species[creature.species]
  if (species === undefined) return reject(state, cmd, 'unknown species')
  if (species.planet !== creature.planet) return reject(state, cmd, 'wrong planet')
  const planet = state.planets[creature.planet]
  if (!planet.unlocked) return reject(state, cmd, 'planet locked')
  if (!inBounds(planet, cmd.x, cmd.y)) return reject(state, cmd, 'out of bounds')
  const id = buildingAt(planet, cmd.x, cmd.y)
  const target = id === null ? undefined : planet.buildings.find((b) => b.id === id)
  if (target === undefined) return reject(state, cmd, 'nothing there')
  if (target.kind !== 'harness') return reject(state, cmd, 'not a harness')
  if (target.creatureId !== null) return reject(state, cmd, 'harness occupied')
  const deposit = depositAt(planet, cmd.x, cmd.y)
  if (species.role === 'processor') {
    if (deposit !== null) return reject(state, cmd, 'processor cannot work a deposit')
  } else {
    if (deposit === null) return reject(state, cmd, 'harvester needs a deposit')
    if (!species.penDrops.includes(deposit)) return reject(state, cmd, `${species.id} cannot work ${deposit}`)
  }
  const next = structuredClone(state)
  const harness = next.planets[creature.planet].buildings.find((b) => b.id === id)
  const c = next.creatures.find((o) => o.id === cmd.creatureId)
  if (harness === undefined || harness.kind !== 'harness' || c === undefined) return reject(state, cmd, 'nothing there')
  harness.creatureId = c.id
  harness.progress = 0
  // A single-recipe species runs its recipe automatically. Otherwise a missing, locked or foreign recipe is
  // replaced by the species default (moth: weave), or cleared when it has none.
  if (species.recipes.length === 1) harness.recipe = species.recipes[0]
  else if (harness.recipe === null || !unlockedRecipes(next, defs, species.id).includes(harness.recipe)) {
    harness.recipe = species.defaultRecipe ?? null
  }
  c.rig = harness.id
  return { state: next, result: { ok: true } }
}

/** unrig: free; buffers go to stock and the creature returns to the pen. */
function unrig(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'unrig' }>): ApplyOutcome {
  const creature = Number.isInteger(cmd.creatureId) ? state.creatures.find((c) => c.id === cmd.creatureId) : undefined
  if (creature === undefined) return reject(state, cmd, 'no such creature')
  if (creature.rig === null) return reject(state, cmd, 'not rigged')
  const next = structuredClone(state)
  const planet = next.planets[creature.planet]
  const harness = planet.buildings.find((b) => b.id === creature.rig)
  if (harness !== undefined && harness.kind === 'harness') {
    for (const item of heldItems(harness, defs)) addStock(planet, item, 1)
    harness.input = {}
    harness.output = []
    harness.progress = 0
    harness.creatureId = null
  }
  const c = next.creatures.find((o) => o.id === cmd.creatureId)
  if (c !== undefined) c.rig = null
  return { state: next, result: { ok: true } }
}

/** topUp: fill the feed meter from the planet's stock of the diet item (whole items, ceil of the gap). */
function topUp(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'topUp' }>): ApplyOutcome {
  const creature = Number.isInteger(cmd.creatureId) ? state.creatures.find((c) => c.id === cmd.creatureId) : undefined
  if (creature === undefined) return reject(state, cmd, 'no such creature')
  const diet = defs.species[creature.species]?.diet
  if (diet === undefined) return reject(state, cmd, 'unknown species')
  const max = defs.tuning.hunger.feedMaxUnits
  if (creature.feed >= max) return reject(state, cmd, 'meter full')
  const stock = state.planets[creature.planet].stock[diet] ?? 0
  if (stock <= 0) return reject(state, cmd, `no ${diet} in stock`)
  const take = Math.min(stock, Math.ceil((max - creature.feed) / FEED_UNITS_PER_ITEM))
  const next = structuredClone(state)
  const c = next.creatures.find((o) => o.id === cmd.creatureId)
  if (c === undefined) return reject(state, cmd, 'no such creature')
  next.planets[creature.planet].stock[diet] = stock - take
  c.feed = Math.min(max, c.feed + take * FEED_UNITS_PER_ITEM)
  return { state: next, result: { ok: true } }
}

/** buySlots: +slotBuyAmount slots for the next cost in slotBuyCosts, paid from the planet's stock. */
function buySlots(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'buySlots' }>): ApplyOutcome {
  if (!isPlanetId(cmd.planet)) return reject(state, cmd, 'invalid command')
  const planet = state.planets[cmd.planet]
  if (!planet.unlocked) return reject(state, cmd, 'planet locked')
  const pen = defs.tuning.pen
  if (planet.slotBuys >= pen.slotBuyCosts.length) return reject(state, cmd, 'no more slots to buy')
  const cost = pen.slotBuyCosts[planet.slotBuys]
  if ((planet.stock.ingot ?? 0) < cost) return reject(state, cmd, `need ${cost} ingot`)
  const next = structuredClone(state)
  const p = next.planets[cmd.planet]
  p.stock.ingot = (p.stock.ingot ?? 0) - cost
  p.slots += pen.slotBuyAmount
  p.slotBuys += 1
  next.events.push({ type: 'slotsBought', tick: next.tick, planet: cmd.planet, slots: p.slots })
  return { state: next, result: { ok: true } }
}

/** retire: a penned creature is removed and its essenceOf value is added to the global essence. */
function retire(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'retire' }>): ApplyOutcome {
  const creature = Number.isInteger(cmd.creatureId) ? state.creatures.find((c) => c.id === cmd.creatureId) : undefined
  if (creature === undefined) return reject(state, cmd, 'no such creature')
  if (creature.rig !== null) return reject(state, cmd, 'creature is rigged')
  const next = structuredClone(state)
  const idx = next.creatures.findIndex((c) => c.id === cmd.creatureId)
  const essence = essenceOf(creature, defs)
  next.creatures.splice(idx, 1)
  next.essence += essence
  next.events.push({
    type: 'retired',
    tick: next.tick,
    planet: creature.planet,
    creatureId: creature.id,
    species: creature.species,
    essence,
  })
  return { state: next, result: { ok: true } }
}

/** loadBait: move bait from the planet's stock into a trap building's buffer (up to `bufferCap`, or `qty`). */
function loadBait(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'loadBait' }>): ApplyOutcome {
  if (cmd.qty !== undefined && (!Number.isInteger(cmd.qty) || cmd.qty < 1)) return reject(state, cmd, 'invalid command')
  const found = locate(state, cmd)
  if (typeof found === 'string') return reject(state, cmd, found)
  const current = found.planet.buildings.find((x) => x.id === found.id)
  if (current === undefined || current.kind !== 'trap') return reject(state, cmd, 'not a trap')
  const bait = current.bait
  if (bait === null) return reject(state, cmd, 'no bait set')
  const room = defs.tuning.trap.bufferCap - current.buffer
  if (room <= 0) return reject(state, cmd, 'bait full')
  const have = found.planet.stock[bait] ?? 0
  if (have <= 0) return reject(state, cmd, `no ${bait} in stock`)
  const take = Math.min(cmd.qty ?? room, room, have)
  const next = structuredClone(state)
  const planet = next.planets[cmd.planet]
  const b = planet.buildings.find((x) => x.id === found.id)
  if (b === undefined || b.kind !== 'trap') return reject(state, cmd, 'not a trap')
  planet.stock[bait] = have - take
  b.buffer += take
  return { state: next, result: { ok: true } }
}

/** breed: two penned creatures of one species on one planet make an egg (essence cost, one free slot). */
function breed(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'breed' }>): ApplyOutcome {
  if (!Number.isInteger(cmd.a) || !Number.isInteger(cmd.b)) return reject(state, cmd, 'invalid command')
  if (cmd.a === cmd.b) return reject(state, cmd, 'needs two different creatures')
  const a = state.creatures.find((c) => c.id === cmd.a)
  const b = state.creatures.find((c) => c.id === cmd.b)
  if (a === undefined || b === undefined) return reject(state, cmd, 'no such creature')
  if (a.species !== b.species) return reject(state, cmd, 'different species')
  if (a.planet !== b.planet) return reject(state, cmd, 'different planets')
  if (a.rig !== null || b.rig !== null) return reject(state, cmd, 'creature is rigged')
  const cfg = defs.tuning.breeding
  if (state.essence < cfg.essenceCost) return reject(state, cmd, `need ${cfg.essenceCost} essence`)
  if (freeSlots(state, a.planet) === 0) return reject(state, cmd, 'no free slot')
  const next = structuredClone(state)
  const pa = next.creatures.find((c) => c.id === cmd.a)
  const pb = next.creatures.find((c) => c.id === cmd.b)
  if (pa === undefined || pb === undefined) return reject(state, cmd, 'no such creature')
  next.essence -= cfg.essenceCost
  const traits = breedTraits(next.rng.breed, pa, pb, defs)
  const id = next.nextId
  next.nextId += 1
  next.planets[a.planet].eggs.push({ id, species: a.species, traits, hatchTick: next.tick + cfg.incubationTicks })
  next.events.push({ type: 'bred', tick: next.tick, planet: a.planet, eggId: id, species: a.species })
  if (next.milestones.firstBreed === undefined) {
    next.milestones.firstBreed = next.tick
    next.events.push({ type: 'milestone', tick: next.tick, id: 'firstBreed' })
  }
  return { state: next, result: { ok: true } }
}

/** repairShip: pay the repair cost from Ember stock; the ship then runs its route by itself. */
function repairShip(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'repairShip' }>): ApplyOutcome {
  if (state.ship.repaired) return reject(state, cmd, 'already repaired')
  const cost = defs.tuning.ship.repairCost
  const ember = state.planets.ember
  for (const [item, qty] of Object.entries(cost)) {
    if ((ember.stock[item] ?? 0) < qty) return reject(state, cmd, `need ${qty} ${item}`)
  }
  const next = structuredClone(state)
  for (const [item, qty] of Object.entries(cost)) {
    next.planets.ember.stock[item] = (next.planets.ember.stock[item] ?? 0) - qty
  }
  next.ship.repaired = true
  next.ship.timer = 0
  if (next.milestones.shipRepaired === undefined) {
    next.milestones.shipRepaired = next.tick
    next.events.push({ type: 'milestone', tick: next.tick, id: 'shipRepaired' })
  }
  return { state: next, result: { ok: true } }
}

/** setManifest: quota (0..shipCapacity) of one item loaded when docked at `from`. */
function setManifest(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'setManifest' }>): ApplyOutcome {
  if (!isPlanetId(cmd.from)) return reject(state, cmd, 'invalid command')
  if (typeof cmd.item !== 'string' || !isManifestItem(cmd.item, defs)) return reject(state, cmd, 'unknown item')
  const max = shipCapacity(state, defs)
  if (!Number.isInteger(cmd.qty) || cmd.qty < 0 || cmd.qty > max) return reject(state, cmd, `quota must be 0 to ${max}`)
  const next = structuredClone(state)
  next.ship.manifest[cmd.from][cmd.item] = cmd.qty
  return { state: next, result: { ok: true } }
}

/** setRoute: switch between the short route and the loop through Rime; applies at the next departure. */
function setRoute(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'setRoute' }>): ApplyOutcome {
  if (cmd.route !== 'short' && cmd.route !== 'long') return reject(state, cmd, 'invalid command')
  if (!state.ship.repaired) return reject(state, cmd, 'ship not repaired')
  if (!planetCharted(state, defs, 'rime')) return reject(state, cmd, 'rime not charted')
  if (cmd.route === state.ship.route) return reject(state, cmd, 'route unchanged')
  const next = structuredClone(state)
  next.ship.route = cmd.route
  return { state: next, result: { ok: true } }
}

/** dismissEnd: acknowledge the oldest unseen tier receipt (one per completed tier). */
function dismissEnd(state: GameState, cmd: Extract<Command, { type: 'dismissEnd' }>): ApplyOutcome {
  const completed = state.tribute.tier - 1
  if (completed < 1) return reject(state, cmd, 'tier 1 not complete')
  if (completed <= state.flags.receiptSeen) return reject(state, cmd, 'already dismissed')
  const next = structuredClone(state)
  next.flags.receiptSeen += 1
  return { state: next, result: { ok: true } }
}

/** upgradeHarness: one tier up once the tribute tier it needs is complete; items from the planet's stock, essence global. */
function upgradeHarness(state: GameState, defs: Defs, cmd: Extract<Command, { type: 'upgradeHarness' }>): ApplyOutcome {
  const { upgrades } = defs.tuning.harness
  const first = upgrades[0]
  if (first === undefined || !tierCompleted(state, first.completedTier)) return reject(state, cmd, 'tier 1 not complete')
  const found = locate(state, cmd)
  if (typeof found === 'string') return reject(state, cmd, found)
  const current = found.planet.buildings.find((x) => x.id === found.id)
  if (current === undefined || current.kind !== 'harness') return reject(state, cmd, 'wrong kind')
  const up = upgrades[current.tier - 1]
  // A next upgrade that is not permitted yet reads the same as having none.
  if (up === undefined || !tierCompleted(state, up.completedTier)) return reject(state, cmd, `already tier ${current.tier}`)
  for (const [item, qty] of Object.entries(up.cost)) {
    if ((found.planet.stock[item] ?? 0) < qty) return reject(state, cmd, `need ${qty} ${item}`)
  }
  if (state.essence < up.essence) return reject(state, cmd, `need ${up.essence} essence`)
  const next = structuredClone(state)
  const planet = next.planets[cmd.planet]
  for (const [item, qty] of Object.entries(up.cost)) planet.stock[item] = (planet.stock[item] ?? 0) - qty
  next.essence -= up.essence
  const b = planet.buildings.find((x) => x.id === found.id)
  if (b === undefined || b.kind !== 'harness') return reject(state, cmd, 'nothing there')
  b.tier = current.tier === 1 ? 2 : 3
  return { state: next, result: { ok: true } }
}

export function applyCommand(state: GameState, defs: Defs, cmd: Command): ApplyOutcome {
  if (typeof cmd !== 'object' || cmd === null) return reject(state, cmd, 'invalid command')
  switch (cmd.type) {
    case 'place':
      return place(state, defs, cmd)
    case 'remove':
      return remove(state, defs, cmd)
    case 'rotate':
      return rotate(state, defs, cmd)
    case 'configure':
      return configure(state, defs, cmd)
    case 'rig':
      return rig(state, defs, cmd)
    case 'unrig':
      return unrig(state, defs, cmd)
    case 'topUp':
      return topUp(state, defs, cmd)
    case 'buySlots':
      return buySlots(state, defs, cmd)
    case 'retire':
      return retire(state, defs, cmd)
    case 'loadBait':
      return loadBait(state, defs, cmd)
    case 'breed':
      return breed(state, defs, cmd)
    case 'repairShip':
      return repairShip(state, defs, cmd)
    case 'setManifest':
      return setManifest(state, defs, cmd)
    case 'dismissEnd':
      return dismissEnd(state, cmd)
    case 'upgradeHarness':
      return upgradeHarness(state, defs, cmd)
    case 'setRoute':
      return setRoute(state, defs, cmd)
    default:
      return reject(state, cmd, 'not implemented')
  }
}
