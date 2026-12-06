// Scripted player (plan Step 23): plays the whole first playable from a fresh game using ONLY
// applyCommand, deterministically. No Date, no Math.random, no peeking at the RNG: the policy reads
// the same things a player sees (stock, creatures and their traits, buildings and their status,
// the ship, the shield, tribute) and nothing else.
//
// Shape. The run is a loop of decision steps (STEP_TICKS ticks = 2 s of game time). After each
// step the player works out which named PHASE it is in (the first phase whose goal is not met),
// then runs the same duties with that phase's station list:
//   1. traps      keep every trap baited for the creature species still missing (bait decides species)
//   2. stations   build, in order, the harness stations the phase wants, and rig the best penned creature
//   3. holds      switch consumer dispensers off while saving for a purchase or while fuel is plentiful
//   4. ship       repair when the whole Mire kit can be loaded, set the manifest, drop the kit after landing
//   5. feeding    top up any dormant rigged creature (a safety net; dispensers normally keep them fed)
// A phase has a time budget. If it is exceeded the run stops and reports the phase it is stuck in
// and what it is waiting for, so a broken policy (or a broken design) fails loudly, not silently.
//
// Layout (stock-centric; every harness is fed by dispensers pulling from planet stock and every
// output goes through an Intake back into stock, so the player never has to route a mixed belt):
//   Harvester station: harness (1,y) facing east on a deposit, feed dispenser (0,y) into its back,
//     belt (2,y) -> intake (3,y).
//   Processor station: harness (x,y) facing east, main dispenser (x-2,y) -> belt (x-1,y) into its back,
//     optional side dispensers at (x,y-1) facing south and (x,y+1) facing north, sink at (x+1,y)
//     (an intake, or the altar for the stamp station).

import { applyCommand } from '../sim/commands.ts'
import { TICKS_PER_SECOND } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import { stateHash } from '../sim/hash.ts'
import { buildingAt } from '../sim/grid.ts'
import { shieldPoints } from '../sim/shield.ts'
import { freeSlots } from '../sim/pen.ts'
import { runTicks } from '../sim/tick.ts'
import type {
  Building,
  Command,
  Creature,
  Defs,
  Dir,
  GameState,
  ItemId,
  PlanetId,
  PlanetState,
  RecipeId,
  SimEvent,
  SpeciesId,
} from '../sim/types.ts'

export const STEP_TICKS = 20
export const TICKS_PER_MINUTE = 60 * TICKS_PER_SECOND

// ---------------------------------------------------------------- policy constants (player choices, not game numbers)

/** Ingots the first shipment carries for Mire harnesses (4 each, 3 stations plus a spare). */
const KIT_INGOTS = 20
/** Coal the first shipment carries as grub bait. */
const KIT_COAL = 10
/** Render beetle: start when fuel stock is below LOW, stop at HIGH (enough for several trips). */
const FUEL_LOW = 8
const FUEL_HIGH = 14
/** A held dispenser resumes only when stock exceeds the saved-for cost by this much. */
const HOLD_MARGIN = 4

const E: Dir = 1
const S: Dir = 2
const N: Dir = 0

// ---------------------------------------------------------------- stations

type SupportKind = 'belt' | 'intake' | 'altar' | 'dispenser'
type Support = { kind: SupportKind; x: number; y: number; dir: Dir; item?: ItemId }

export type Station = {
  id: string
  planet: PlanetId
  species: SpeciesId
  x: number
  y: number
  recipe?: RecipeId
  support: Support[]
  /** Main input dispenser the player may switch off (processors that burn a scarce item). */
  controlled?: { x: number; y: number; item: ItemId }
}

function harvester(id: string, planet: PlanetId, species: SpeciesId, y: number, feed: ItemId): Station {
  return {
    id,
    planet,
    species,
    x: 1,
    y,
    support: [
      { kind: 'dispenser', x: 0, y, dir: E, item: feed },
      { kind: 'belt', x: 2, y, dir: E },
      { kind: 'intake', x: 3, y, dir: E },
    ],
  }
}

type ProcessorSpec = {
  id: string
  planet: PlanetId
  species: SpeciesId
  recipe?: RecipeId
  x: number
  y: number
  main: ItemId
  north?: ItemId
  south?: ItemId
  sink: 'intake' | 'altar'
  controlled?: boolean
}

function processor(p: ProcessorSpec): Station {
  const support: Support[] = [
    { kind: 'dispenser', x: p.x - 2, y: p.y, dir: E, item: p.main },
    { kind: 'belt', x: p.x - 1, y: p.y, dir: E },
  ]
  if (p.north !== undefined) support.push({ kind: 'dispenser', x: p.x, y: p.y - 1, dir: S, item: p.north })
  if (p.south !== undefined) support.push({ kind: 'dispenser', x: p.x, y: p.y + 1, dir: N, item: p.south })
  support.push({ kind: p.sink, x: p.x + 1, y: p.y, dir: E })
  const st: Station = { id: p.id, planet: p.planet, species: p.species, x: p.x, y: p.y, support }
  if (p.recipe !== undefined) st.recipe = p.recipe
  if (p.controlled === true) st.controlled = { x: p.x - 2, y: p.y, item: p.main }
  return st
}

/** Every station the player can build, by id. Build order comes from the phase lists. */
export const STATIONS: Record<string, Station> = Object.fromEntries(
  [
    harvester('oreMole1', 'ember', 'mole', 5, 'coal'),
    harvester('coalMole1', 'ember', 'mole', 2, 'coal'),
    harvester('oreMole2', 'ember', 'mole', 6, 'coal'),
    harvester('coalMole2', 'ember', 'mole', 3, 'coal'),
    processor({ id: 'smelt1', planet: 'ember', species: 'beetle', recipe: 'smelt', x: 6, y: 1, main: 'ore', north: 'coal', sink: 'intake', controlled: true }),
    processor({ id: 'render', planet: 'ember', species: 'beetle', recipe: 'render', x: 6, y: 7, main: 'coal', sink: 'intake', controlled: true }),
    processor({ id: 'smelt2', planet: 'ember', species: 'beetle', recipe: 'smelt', x: 10, y: 1, main: 'ore', north: 'coal', sink: 'intake', controlled: true }),
    processor({ id: 'stamp', planet: 'ember', species: 'beetle', recipe: 'stamp', x: 6, y: 4, main: 'ingot', north: 'coal', south: 'cloth', sink: 'altar' }),
    harvester('grub1', 'mire', 'grub', 2, 'spores'),
    processor({ id: 'moth1', planet: 'mire', species: 'moth', x: 6, y: 4, main: 'spores', sink: 'intake' }),
    harvester('grub2', 'mire', 'grub', 5, 'spores'),
  ].map((s) => [s.id, s]),
)

// ---------------------------------------------------------------- phases

export type PhaseId =
  | 'opening'
  | 'firstLine'
  | 'smelting'
  | 'shipyard'
  | 'voyage'
  | 'mireSetup'
  | 'cargoHome'
  | 'sealing'
  | 'tribute'
  | 'done'

/** Things the player noticed from events (state alone cannot say when they first happened). */
export type Seen = {
  firstIngot?: number
  firstWoven?: number
  clothHome?: number
  firstSeal?: number
}

type PhaseDef = {
  id: PhaseId
  goal: string
  /** Game minutes the phase may take before the run is declared stuck in it. */
  budgetMinutes: number
  /** Stations to have built by now (cumulative lists, in build order). */
  wants: string[]
  isDone: (s: GameState, seen: Seen) => boolean
}

const EMBER_CORE = ['coalMole1', 'oreMole1']
const EMBER_SMELT = [...EMBER_CORE, 'oreMole2', 'smelt1']
const EMBER_FULL = [...EMBER_SMELT, 'render', 'coalMole2', 'smelt2']
const EMBER_SEALS = [...EMBER_FULL, 'stamp']
const MIRE_LINE = ['grub1', 'moth1', 'grub2']

export const PHASES: PhaseDef[] = [
  { id: 'opening', goal: 'bait the traps and catch the first creature', budgetMinutes: 10, wants: EMBER_CORE, isDone: (s) => s.milestones.firstCatch !== undefined },
  { id: 'firstLine', goal: 'rig a mole and get the first harvested item into stock', budgetMinutes: 20, wants: EMBER_CORE, isDone: (s) => s.milestones.firstLine !== undefined },
  { id: 'smelting', goal: 'catch a beetle, build the smelter and make the first ingot', budgetMinutes: 30, wants: EMBER_SMELT, isDone: (_s, seen) => seen.firstIngot !== undefined },
  { id: 'shipyard', goal: 'stock the repair cost, fuel and the Mire kit, then repair the ship', budgetMinutes: 45, wants: EMBER_FULL, isDone: (s) => s.ship.repaired },
  { id: 'voyage', goal: 'launch and land on Mire', budgetMinutes: 15, wants: EMBER_SEALS, isDone: (s) => s.flags.landedOnMire },
  { id: 'mireSetup', goal: 'catch grub and moth, build the Mire line, weave the first cloth', budgetMinutes: 30, wants: EMBER_SEALS, isDone: (_s, seen) => seen.firstWoven !== undefined },
  { id: 'cargoHome', goal: 'ship cloth home to Ember', budgetMinutes: 25, wants: EMBER_SEALS, isDone: (_s, seen) => seen.clothHome !== undefined },
  { id: 'sealing', goal: 'stamp the first seal and offer it at the altar', budgetMinutes: 15, wants: EMBER_SEALS, isDone: (s) => s.tribute.offeredTotal > 0 },
  { id: 'tribute', goal: 'keep sealing until tier 1 (25 seals)', budgetMinutes: 40, wants: EMBER_SEALS, isDone: (s) => s.flags.tier1Complete },
  { id: 'done', goal: 'tier 1 complete', budgetMinutes: Number.POSITIVE_INFINITY, wants: EMBER_SEALS, isDone: () => false },
]

function wantsOf(phase: PhaseId, state: GameState): Station[] {
  const def = PHASES.find((p) => p.id === phase) ?? PHASES[PHASES.length - 1]
  const ids = [...def.wants]
  if (state.flags.landedOnMire) ids.push(...MIRE_LINE)
  return ids.map((id) => STATIONS[id])
}

/** The first phase whose goal is not met yet. Phases only ever advance because their goals are monotonic. */
export function currentPhase(state: GameState, seen: Seen): PhaseId {
  for (const p of PHASES) if (!p.isDone(state, seen)) return p.id
  return 'done'
}

// ---------------------------------------------------------------- result types

export const MILESTONE_IDS = [
  'firstCatch',
  'firstLine',
  'firstIngot',
  'shipRepaired',
  'firstLaunch',
  'landedOnMire',
  'firstWoven',
  'clothHome',
  'firstSeal',
  'tier1',
] as const
export type MilestoneId = (typeof MILESTONE_IDS)[number]

export type HarnessStatusMinutes = { ok: number; idle: number; blocked: number; dormant: number; empty: number; noRecipe: number }

export type Diagnostics = {
  /** Harness-minutes by building status, all harnesses summed. */
  harnessMinutes: HarnessStatusMinutes
  /** Per station: minutes in each status while a creature was rigged (idle = starved of inputs). */
  stationMinutes: Record<string, { ok: number; idle: number; blocked: number; dormant: number }>
  /** Minutes the ship sat ready to leave Ember with no fuel. */
  shipNoFuelMinutes: number
  /** Trap-minutes a finished catch waited for a pen slot. */
  trapPenFullMinutes: number
  /** Minutes with at least one trap armed or waiting for bait that cannot be paid. */
  trapWaitingBaitMinutes: number
  /** Decision steps in which the player issued no command. */
  idleSteps: number
  steps: number
  /** Minutes spent in each phase. */
  phaseMinutes: Record<PhaseId, number>
}

export type PlayerResult = {
  seed: string
  /** Tier 1 reached. */
  completed: boolean
  endTick: number
  /** Set when the run stopped without finishing: the phase it was in and what it was waiting for. */
  stalled: { phase: PhaseId; atTick: number; reason: 'phaseBudget' | 'minutesCap'; waitingFor: string[] } | null
  /** Tick each milestone was first reached, or null. */
  timeline: Record<MilestoneId, number | null>
  stock: Record<PlanetId, Record<ItemId, number>>
  shield: { min: number; avg: number; final: number }
  lockdownMinutes: number
  diagnostics: Diagnostics
  seals: number
  trips: number
  creatures: number
  commands: number
  /** Commands the sim refused. A sound policy has none. */
  rejected: string[]
  hash: string
}

// ---------------------------------------------------------------- run context

type Run = {
  state: GameState
  defs: Defs
  seen: Seen
  commands: number
  stepCommands: number
  rejected: string[]
  /** Stock to protect from consumer dispensers, per planet: the cost of the purchase being saved for. */
  saving: Partial<Record<PlanetId, Record<ItemId, number>>>
  waiting: string[]
  clothAboard: boolean
  kitManifestSet: boolean
  leanManifestSet: boolean
}

export function clock(tick: number): string {
  const sec = Math.floor(tick / TICKS_PER_SECOND)
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
}

function issue(run: Run, cmd: Command): boolean {
  run.commands += 1
  run.stepCommands += 1
  const out = applyCommand(run.state, run.defs, cmd)
  if (!out.result.ok) {
    run.rejected.push(`t=${clock(run.state.tick)} ${JSON.stringify(cmd)}: ${out.result.reason}`)
    return false
  }
  run.state = out.state
  return true
}

function stockOf(state: GameState, planet: PlanetId, item: ItemId): number {
  return state.planets[planet].stock[item] ?? 0
}

function harnessAt(planet: PlanetState, x: number, y: number): Extract<Building, { kind: 'harness' }> | undefined {
  const id = buildingAt(planet, x, y)
  const b = id === null ? undefined : planet.buildings.find((o) => o.id === id)
  return b !== undefined && b.kind === 'harness' ? b : undefined
}

function dispenserAt(planet: PlanetState, x: number, y: number): Extract<Building, { kind: 'dispenser' }> | undefined {
  const id = buildingAt(planet, x, y)
  const b = id === null ? undefined : planet.buildings.find((o) => o.id === id)
  return b !== undefined && b.kind === 'dispenser' ? b : undefined
}

/** Quality of a creature for a station: speed counts double, then yield, low appetite is a bonus. */
function score(c: Creature): number {
  return c.speed * 2 + c.yield - c.appetite
}

function bestPenned(state: GameState, planet: PlanetId, species: SpeciesId): Creature | undefined {
  let best: Creature | undefined
  for (const c of state.creatures) {
    if (c.planet !== planet || c.species !== species || c.rig !== null) continue
    if (best === undefined || score(c) > score(best)) best = c
  }
  return best
}

// ---------------------------------------------------------------- duty 1: traps

/** Species still missing, in station order: each owned creature covers the earliest station of its species. */
function missingSpecies(state: GameState, planet: PlanetId, wanted: Station[]): SpeciesId[] {
  const owned = new Map<SpeciesId, number>()
  for (const c of state.creatures) if (c.planet === planet) owned.set(c.species, (owned.get(c.species) ?? 0) + 1)
  const missing: SpeciesId[] = []
  for (const st of wanted) {
    if (st.planet !== planet) continue
    const have = owned.get(st.species) ?? 0
    if (have > 0) owned.set(st.species, have - 1)
    else missing.push(st.species)
  }
  return missing
}

function tendTraps(run: Run, wanted: Station[]): void {
  const { defs } = run
  for (const pid of ['ember', 'mire'] as const) {
    const planet = run.state.planets[pid]
    if (!planet.unlocked) continue
    const demand = missingSpecies(run.state, pid, wanted)
    const baitCost = defs.tuning.trap.baitCost
    const stock = { ...planet.stock }
    const choice: (string | null)[] = planet.traps.map(() => null)
    // Pass 1: a trap that is already working toward a still-missing species keeps its bait.
    planet.traps.forEach((trap, i) => {
      if (trap.bait === null || (!trap.armed && trap.progress === 0)) return
      const sp = Object.values(defs.species).find((s) => s.planet === pid && s.bait === trap.bait)
      const at = sp === undefined ? -1 : demand.indexOf(sp.id)
      if (sp === undefined || at < 0) return
      demand.splice(at, 1)
      choice[i] = trap.bait
    })
    // Pass 2: free traps take the first missing species whose bait can be paid, else the first missing one.
    planet.traps.forEach((_trap, i) => {
      if (choice[i] !== null || demand.length === 0) return
      let pick = demand.findIndex((sp) => (stock[defs.species[sp].bait] ?? 0) >= baitCost)
      if (pick < 0) pick = 0
      const bait = defs.species[demand[pick]].bait
      stock[bait] = (stock[bait] ?? 0) - baitCost
      demand.splice(pick, 1)
      choice[i] = bait
    })
    planet.traps.forEach((trap, i) => {
      if (trap.bait !== choice[i]) issue(run, { type: 'setTrapBait', planet: pid, trap: i, bait: choice[i] })
    })
    // A trap that cannot pay its bait makes the consumer dispensers hold that item back until it can.
    for (const bait of choice) {
      if (bait === null || (planet.stock[bait] ?? 0) >= baitCost) continue
      const keep = (run.saving[pid] ??= {})
      keep[bait] = Math.max(keep[bait] ?? 0, baitCost)
      run.waiting.push(`${baitCost} ${bait} of bait on ${pid} (have ${planet.stock[bait] ?? 0})`)
    }
    if (choice.some((c) => c !== null) && freeSlots(run.state, pid) === 0) run.waiting.push(`${pid}: pen is full, no slot for the next catch`)
  }
}

// ---------------------------------------------------------------- duty 2: stations

/** Place any missing support tile of a built station and set its dispenser items and recipe. */
function ensureSupport(run: Run, st: Station): void {
  const planet = run.state.planets[st.planet]
  for (const tile of st.support) {
    if (buildingAt(planet, tile.x, tile.y) !== null) continue
    if (!issue(run, { type: 'place', planet: st.planet, kind: tile.kind, x: tile.x, y: tile.y, dir: tile.dir })) continue
    if (tile.kind === 'dispenser') issue(run, { type: 'configure', planet: st.planet, x: tile.x, y: tile.y, item: tile.item ?? null })
  }
  const h = harnessAt(run.state.planets[st.planet], st.x, st.y)
  if (h !== undefined && st.recipe !== undefined && h.recipe !== st.recipe && h.creatureId === null) {
    issue(run, { type: 'configure', planet: st.planet, x: st.x, y: st.y, recipe: st.recipe })
  }
}

function ensureRigged(run: Run, st: Station): void {
  const h = harnessAt(run.state.planets[st.planet], st.x, st.y)
  if (h === undefined || h.creatureId !== null) return
  const c = bestPenned(run.state, st.planet, st.species)
  if (c === undefined) {
    run.waiting.push(`creature ${st.species} for ${st.id}`)
    return
  }
  issue(run, { type: 'rig', creatureId: c.id, x: st.x, y: st.y })
}

function tendStations(run: Run, wanted: Station[]): void {
  const cost = run.defs.buildings.harness.cost
  let blocked = false
  for (const st of wanted) {
    const planet = run.state.planets[st.planet]
    if (!planet.unlocked) continue
    if (harnessAt(planet, st.x, st.y) === undefined) {
      if (blocked) continue
      const c = bestPenned(run.state, st.planet, st.species)
      if (c === undefined) {
        run.waiting.push(`creature ${st.species} for ${st.id}`)
        continue
      }
      const price = cost[st.planet]
      const short = Object.entries(price).find(([item, qty]) => (planet.stock[item] ?? 0) < qty)
      if (short !== undefined) {
        // Save for it: later stations wait, consumer dispensers keep their hands off the cost.
        blocked = true
        const keep = (run.saving[st.planet] ??= {})
        for (const [item, qty] of Object.entries(price)) keep[item] = Math.max(keep[item] ?? 0, qty)
        run.waiting.push(`${short[1]} ${short[0]} for ${st.id} harness (have ${planet.stock[short[0]] ?? 0})`)
        continue
      }
      if (!issue(run, { type: 'place', planet: st.planet, kind: 'harness', x: st.x, y: st.y, dir: E })) continue
    }
    ensureSupport(run, st)
    ensureRigged(run, st)
  }
  // The altar is free; it goes up once the stamp station is wanted.
  if (wanted.some((s) => s.id === 'stamp') && run.state.planets.ember.buildings.every((b) => b.kind !== 'altar')) {
    const stamp = STATIONS.stamp
    if (buildingAt(run.state.planets.ember, stamp.x + 1, stamp.y) === null) {
      issue(run, { type: 'place', planet: 'ember', kind: 'altar', x: stamp.x + 1, y: stamp.y, dir: E })
    }
  }
}

// ---------------------------------------------------------------- duty 3: holds

function tendHolds(run: Run, wanted: Station[]): void {
  for (const st of wanted) {
    if (st.controlled === undefined) continue
    const planet = run.state.planets[st.planet]
    const disp = dispenserAt(planet, st.controlled.x, st.controlled.y)
    if (disp === undefined) continue
    const item = st.controlled.item
    const on = disp.item !== null
    const need = run.saving[st.planet]?.[item] ?? 0
    const have = planet.stock[item] ?? 0
    let want = need === 0 ? true : on ? have >= need : have >= need + HOLD_MARGIN
    if (st.recipe === 'render') {
      const fuel = stockOf(run.state, 'ember', run.defs.tuning.ship.fuelItem)
      want = want && (fuel < FUEL_LOW || (on && fuel < FUEL_HIGH))
    }
    if (want !== on) issue(run, { type: 'configure', planet: st.planet, x: st.controlled.x, y: st.controlled.y, item: want ? item : null })
  }
}

// ---------------------------------------------------------------- duty 4: ship

function tendShip(run: Run): void {
  const s = run.state
  const fuelItem = run.defs.tuning.ship.fuelItem
  if (!s.ship.repaired) {
    if (!run.kitManifestSet) {
      issue(run, { type: 'setManifest', from: 'ember', item: 'ingot', qty: KIT_INGOTS })
      issue(run, { type: 'setManifest', from: 'ember', item: 'coal', qty: KIT_COAL })
      run.kitManifestSet = true
    }
    // Repair only when the repair cost AND the kit can be paid, so the first launch is fully provisioned.
    const cost = run.defs.tuning.ship.repairCost
    const REPAIR_INGOT_STOCK = (cost.ingot ?? 0) + KIT_INGOTS
    const REPAIR_COAL_STOCK = (cost.coal ?? 0) + KIT_COAL
    const ingots = stockOf(s, 'ember', 'ingot')
    const coal = stockOf(s, 'ember', 'coal')
    const fuel = stockOf(s, 'ember', fuelItem)
    const need = run.defs.tuning.ship.fuelPerTrip
    if (ingots >= REPAIR_INGOT_STOCK && coal >= REPAIR_COAL_STOCK && fuel >= need) {
      issue(run, { type: 'repairShip' })
    } else if (harnessAt(s.planets.ember, STATIONS.smelt1.x, STATIONS.smelt1.y) !== undefined) {
      const missing: string[] = []
      if (ingots < REPAIR_INGOT_STOCK) missing.push(`ingot ${ingots}/${REPAIR_INGOT_STOCK}`)
      if (coal < REPAIR_COAL_STOCK) missing.push(`coal ${coal}/${REPAIR_COAL_STOCK}`)
      if (fuel < need) missing.push(`fuel ${fuel}/${need}`)
      if (missing.length > 0) run.waiting.push(`repair stock: ${missing.join(', ')}`)
    }
  }
  if (s.flags.landedOnMire && !run.leanManifestSet) {
    // The kit is delivered; later trips carry nothing out so Ember keeps its ingots for seals.
    issue(run, { type: 'setManifest', from: 'ember', item: 'ingot', qty: 0 })
    issue(run, { type: 'setManifest', from: 'ember', item: 'coal', qty: 0 })
    run.leanManifestSet = true
  }
}

// ---------------------------------------------------------------- duty 5: feeding

function tendFeeding(run: Run): void {
  for (const c of run.state.creatures) {
    if (c.rig === null || c.feed > 0) continue
    const diet = run.defs.species[c.species].diet
    if (stockOf(run.state, c.planet, diet) > 0) issue(run, { type: 'topUp', creatureId: c.id })
  }
}

/** One decision step: every duty in order, for the given phase. */
export function act(run: Run, phase: PhaseId): void {
  run.waiting = []
  run.saving = {}
  const wanted = wantsOf(phase, run.state)
  tendTraps(run, wanted)
  tendStations(run, wanted)
  tendHolds(run, wanted)
  tendShip(run)
  tendFeeding(run)
}

// ---------------------------------------------------------------- the loop

function zeroStatus(): HarnessStatusMinutes {
  return { ok: 0, idle: 0, blocked: 0, dormant: 0, empty: 0, noRecipe: 0 }
}

export type PlayerOptions = { seed: string; minutes: number }

/** Plays one game. Never throws on a sim refusal; refusals are listed in `rejected`. */
export function runPlayer(defs: Defs, opts: PlayerOptions): PlayerResult {
  const run: Run = {
    state: createGame(defs, opts.seed),
    defs,
    seen: {},
    commands: 0,
    stepCommands: 0,
    rejected: [],
    saving: {},
    waiting: [],
    clothAboard: false,
    kitManifestSet: false,
    leanManifestSet: false,
  }
  const maxTicks = opts.minutes * TICKS_PER_MINUTE
  const stepMin = STEP_TICKS / TICKS_PER_MINUTE
  const phaseMinutes = Object.fromEntries(PHASES.map((p) => [p.id, 0])) as Record<PhaseId, number>
  const diag: Diagnostics = {
    harnessMinutes: zeroStatus(),
    stationMinutes: {},
    shipNoFuelMinutes: 0,
    trapPenFullMinutes: 0,
    trapWaitingBaitMinutes: 0,
    idleSteps: 0,
    steps: 0,
    phaseMinutes,
  }
  let shieldMin = 100
  let shieldSum = 0
  let shieldN = 0
  let lockdownSteps = 0
  let stalled: PlayerResult['stalled'] = null
  let phase = currentPhase(run.state, run.seen)
  let phaseStart = 0

  const onEvents = (events: SimEvent[]): void => {
    for (const e of events) {
      if (e.type === 'intake' && e.item === 'ingot' && run.seen.firstIngot === undefined) run.seen.firstIngot = e.tick
      if (e.type === 'intake' && e.item === 'cloth' && e.planet === 'mire' && run.seen.firstWoven === undefined) run.seen.firstWoven = e.tick
      if (e.type === 'offered' && run.seen.firstSeal === undefined) run.seen.firstSeal = e.tick
      if (e.type === 'shipLanded' && e.at === 'ember' && run.clothAboard && run.seen.clothHome === undefined) run.seen.clothHome = e.tick
    }
  }

  for (;;) {
    run.stepCommands = 0
    act(run, phase)
    if (run.stepCommands === 0) diag.idleSteps += 1
    diag.steps += 1
    if (run.state.tick >= maxTicks) {
      stalled = { phase, atTick: run.state.tick, reason: 'minutesCap', waitingFor: run.waiting }
      break
    }
    const before = run.state
    if ((before.ship.cargo.cloth ?? 0) > 0) run.clothAboard = true
    run.state = runTicks(run.state, defs, STEP_TICKS, onEvents)
    sample(run, diag, stepMin)
    const pts = shieldPoints(run.state)
    shieldMin = Math.min(shieldMin, pts)
    if (run.state.flags.landedOnMire) {
      shieldSum += pts
      shieldN += 1
    }
    if (run.state.shield.lockdown) lockdownSteps += 1
    const next = currentPhase(run.state, run.seen)
    phaseMinutes[phase] += stepMin
    if (next !== phase) {
      phase = next
      phaseStart = run.state.tick
    }
    if (phase === 'done') break
    const budget = PHASES.find((p) => p.id === phase)?.budgetMinutes ?? Number.POSITIVE_INFINITY
    if (run.state.tick - phaseStart > budget * TICKS_PER_MINUTE) {
      act(run, phase) // refresh `waiting` for the report
      stalled = { phase, atTick: run.state.tick, reason: 'phaseBudget', waitingFor: run.waiting }
      break
    }
  }

  const m = run.state.milestones
  const timeline: Record<MilestoneId, number | null> = {
    firstCatch: m.firstCatch ?? null,
    firstLine: m.firstLine ?? null,
    firstIngot: run.seen.firstIngot ?? null,
    shipRepaired: m.shipRepaired ?? null,
    firstLaunch: m.firstLaunch ?? null,
    landedOnMire: m.landedOnMire ?? null,
    firstWoven: run.seen.firstWoven ?? null,
    clothHome: run.seen.clothHome ?? null,
    firstSeal: run.seen.firstSeal ?? null,
    tier1: m.tier1 ?? null,
  }
  return {
    seed: opts.seed,
    completed: run.state.flags.tier1Complete,
    endTick: run.state.tick,
    stalled: run.state.flags.tier1Complete ? null : stalled,
    timeline,
    stock: { ember: { ...run.state.planets.ember.stock }, mire: { ...run.state.planets.mire.stock } },
    shield: { min: shieldMin, avg: shieldN === 0 ? shieldPoints(run.state) : shieldSum / shieldN, final: shieldPoints(run.state) },
    lockdownMinutes: lockdownSteps * stepMin,
    diagnostics: diag,
    seals: run.state.tribute.offeredTotal,
    trips: run.state.ship.trips,
    creatures: run.state.creatures.length,
    commands: run.commands,
    rejected: run.rejected,
    hash: stateHash(run.state),
  }
}

/** Per-step bookkeeping for the diagnostics (state after the step). */
function sample(run: Run, diag: Diagnostics, stepMin: number): void {
  const s = run.state
  for (const pid of ['ember', 'mire'] as const) {
    const planet = s.planets[pid]
    if (!planet.unlocked) continue
    for (const b of planet.buildings) {
      if (b.kind !== 'harness') continue
      const status = b.status === 'ok' || b.status === 'idle' || b.status === 'blocked' || b.status === 'dormant' || b.status === 'empty' || b.status === 'noRecipe' ? b.status : 'idle'
      diag.harnessMinutes[status] += stepMin
    }
    for (const st of Object.values(STATIONS)) {
      if (st.planet !== pid) continue
      const h = harnessAt(planet, st.x, st.y)
      if (h === undefined || h.creatureId === null) continue
      const row = (diag.stationMinutes[st.id] ??= { ok: 0, idle: 0, blocked: 0, dormant: 0 })
      if (h.status === 'ok') row.ok += stepMin
      else if (h.status === 'blocked') row.blocked += stepMin
      else if (h.status === 'dormant') row.dormant += stepMin
      else row.idle += stepMin
    }
    const cfg = run.defs.tuning.trap
    for (const trap of planet.traps) {
      if (trap.bait === null) continue
      if (trap.armed && trap.progress >= cfg.catchTicks && freeSlots(s, pid) === 0) diag.trapPenFullMinutes += stepMin
      if (!trap.armed) diag.trapWaitingBaitMinutes += stepMin
    }
  }
  const fuelNeed = run.defs.tuning.ship.fuelPerTrip
  if (s.ship.repaired && s.ship.at === 'ember' && s.ship.timer >= run.defs.tuning.ship.dockWaitTicks && stockOf(s, 'ember', run.defs.tuning.ship.fuelItem) < fuelNeed) {
    diag.shipNoFuelMinutes += stepMin
  }
}
