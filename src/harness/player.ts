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
// Target. 'tier1' (default) stops at tribute tier 1. 'tier2' plays on: cure resin on Mire, ship it home,
// cast censers and offer them until tier 2 is complete, stopping Weave while cloth is sufficient so the
// spores go to Cure. Nothing before tier 1 differs between the targets.
// 'tier3' plays on: switch the ship to the loop, land on Rime, rig two snails and a spider, wrap shrouds,
// ship them home, enshrine them with censers and offer reliquaries until tier 3 is complete. It buys the
// Ember pen slots the two extra stations need (every policy; the line cannot be built without them).
// `start` (tests) plays on from a loaded game in which tier 2 is complete.
// A phase has a time budget. If it is exceeded the run stops and reports the phase it is stuck in
// and what it is waiting for, so a broken policy (or a broken design) fails loudly, not silently.
//
// Policies. 'floor' (default) is the perfect bot described above and must stay byte-for-byte the same.
// 'casual' runs the same phase logic with human-like imperfections, all deterministic: a tiny seeded
// PRNG local to this file (derived from the run seed; the sim's streams are never touched) decides the
// jitter. A casual player (a) only acts every 10-30 s, (b) notices a new phase, a new repair chance or an
// unbaited trap 20-60 s late, (c) goes away for a few minutes every ~12 min, (d) builds in a slightly
// different order half the time and rigs the best penned creature only ~70% of the time, (e) buys pen
// slots and traps when ingots exceed the cost by a margin, and (f) once every station is rigged, catches
// a surplus creature, retires clearly worse penned ones for essence, breeds the two best of a species
// (max CASUAL.maxBreeds) and rigs a clearly better child. Every number of that behaviour is in CASUAL.
// Left out (needs commands or knowledge a casual player would not use): reading the layout from a
// guide, upgrading harnesses, hand-feeding with topUp on a schedule, reacting to toasts or the hint bar.
// 'slow' (measurement scenario for shield pressure) is the casual machinery with the SLOW behaviour table:
// long gaps between visits, late noticing, 10 min away every ~10 min, never buys, breeds or swaps, lets fuel
// run low, and (SLOW_AFTER_LANDING) is away even longer once on Mire, which is when the shield drains. It uses
// only existing commands. Every run records `pressure` (minutes below 50 / 25 points, cuts, lockdown) from the
// shield and the cut/lockdown events, and the `flow` of intake/dispenser events per item (overproduction.ts).
//
// Layout (stock-centric; every harness is fed by dispensers pulling from planet stock and every
// output goes through an Intake back into stock, so the player never has to route a mixed belt):
//   Harvester station: harness (1,y) facing east on a deposit, feed dispenser (0,y) into its back,
//     belt (2,y) -> intake (3,y).
//   Processor station: harness (x,y) facing east, main dispenser (x-2,y) -> belt (x-1,y) into its back,
//     optional side dispensers at (x,y-1) facing south and (x,y+1) facing north, sink at (x+1,y)
//     (an intake, or the altar for the stamp station).

import type { Policy, Target } from './args.ts'
import { applyCommand } from '../sim/commands.ts'
import { TICKS_PER_SECOND } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import { stateHash } from '../sim/hash.ts'
import { buildingAt, trapCount } from '../sim/grid.ts'
import { givenTotal, shieldPoints } from '../sim/shield.ts'
import { freeSlots } from '../sim/pen.ts'
import { fuelNeeded } from '../sim/ship.ts'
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
  Trap,
} from '../sim/types.ts'
import { PLANET_IDS } from '../sim/types.ts'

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

/**
 * Casual-player behaviour. Every value here is a PLAYER CHOICE (how a human plays), not a game number;
 * game numbers stay in src/content. Used only when the policy is 'casual'.
 */
export const CASUAL = {
  /** Seconds between two sessions of action: drawn uniformly in [min, max] after each one (player choice). */
  actGapSec: [10, 30],
  /** Seconds before the player notices something new (next phase, repair affordable, trap unbaited) (player choice). */
  noticeSec: [20, 60],
  /** Game minute of the first break; later breaks come about every `awayEveryMin` of play (player choice). */
  firstAwayMin: 10,
  awayEveryMin: 12,
  /** Fraction of jitter on the time between breaks (player choice). */
  awayJitter: 0.25,
  /** Minutes of each break, with no command issued (player choice). */
  awayLenMin: 3,
  /** Chance per decision to swap the order of the first two stations still to build (player choice). */
  buildSwapChance: 0.5,
  /** Chance to rig the best penned creature, else the first penned one (player choice). */
  rigBestChance: 0.7,
  /** Ingots above the price that must be in stock before buying a slot or trap (player choice). */
  purchaseMargin: 10,
  /** Pen-slot purchases per planet and trap count per planet the player stops at (player choice). */
  slotBuyCap: 2,
  trapCap: 4,
  /** Breeding: the most breeds in a run, penned creatures of the breed species the player aims to hold (player choice). */
  maxBreeds: 6,
  surplusPenned: 3,
  /** A penned creature this many score points below its species' best is retired for essence (player choice). */
  retireGap: 2,
  /** A penned creature this many points better than a rigged one replaces it (player choice). */
  swapGap: 2,
  /** Which species the player breeds on each planet (player choice). */
  breedSpecies: { ember: 'beetle', mire: 'grub' } as Partial<Record<PlanetId, SpeciesId>>,
  /** Phase time budgets are multiplied by this, since a casual player is slow on purpose (harness setting). */
  budgetScale: 3,
  /** Render beetle: start when fuel stock is below `fuelLow`, stop at `fuelHigh` (player choice). */
  fuelLow: FUEL_LOW,
  fuelHigh: FUEL_HIGH,
  /** Tier 2: switch Weave off while cloth is sufficient (player choice). */
  stopsWeave: true,
  /** Game minute before which the player buys no slot or trap (player choice; 0 = no wait). */
  buyAfterMin: 0,
}

/** The shape of a casual-style behaviour table (CASUAL and SLOW). */
export type Behaviour = typeof CASUAL

/**
 * Slow-player behaviour (measurement scenario for shield pressure): casual-style imperfections, much
 * lazier. Every value here is a PLAYER CHOICE, not a game number. Used only when the policy is 'slow'.
 * It uses only commands the sim already has; nothing here changes a game number.
 */
export const SLOW: Behaviour = {
  /** Seconds between two sessions of action (player choice: checks the game about once a minute or two). */
  actGapSec: [90, 300],
  /** Seconds before the player notices something new (player choice: often misses a toast for minutes). */
  noticeSec: [120, 600],
  /** First break after about 8 min, then a break about every 15 min of play (player choice). */
  firstAwayMin: 6,
  awayEveryMin: 10,
  awayJitter: 0.25,
  /** Each break is 10 min with no command issued (player choice). */
  awayLenMin: 15,
  /** Builds in swapped order half the time, rigs the best creature only half the time (player choice). */
  buildSwapChance: 0.5,
  rigBestChance: 0.5,
  /** Buys nothing: no slots, no extra trap, and not before game minute 90 anyway (player choice). */
  purchaseMargin: 40,
  slotBuyCap: 0,
  trapCap: 1,
  buyAfterMin: 90,
  /** Never breeds, retires or swaps creatures (player choice). */
  maxBreeds: 0,
  surplusPenned: 0,
  retireGap: 99,
  swapGap: 99,
  breedSpecies: CASUAL.breedSpecies,
  /** Phase budgets are scaled up so the run reaches the shield trouble instead of stalling early (harness setting). */
  budgetScale: 12,
  /** Lets the fuel stock run down before cooking more, so the ship sometimes waits for fuel (player choice: ships rarely). */
  fuelLow: 4,
  fuelHigh: 6,
  /** Leaves Weave running: a player away this much would forget to restart it, which measures worse (player choice). */
  stopsWeave: false,
}

/**
 * Slow policy only: behaviour that replaces SLOW's once the ship has landed on Mire (player choice: "the
 * line runs itself now, I will look in later"). Checks the game rarely, notices late and stays away long;
 * this is what lets the shield drain (it only drains after landing) for long enough to reach the cut zone.
 */
export const SLOW_AFTER_LANDING: Partial<Behaviour> = {
  actGapSec: [120, 600],
  noticeSec: [300, 1200],
  awayLenMin: 30,
  awayEveryMin: 8,
}

/** Tier 2: what Mire ships home per trip (player choice; the default 40 cloth would fill the hold before any resin). */
const MIRE_QUOTA_T2: Record<ItemId, number> = { cloth: 20, resin: 20 }
/** Tier 2: Mire needs this much for two more harnesses and two grub baits; if short it is shipped once. */
const KIT2: Record<ItemId, number> = { ingot: 8, coal: 6 }
/** Tier 2: Weave is switched off once there is this much cloth beyond what the remaining censers need (player choice). */
const CLOTH_SPARE = 4
/** Tier 2: a stopped Weave is switched on again when cloth is this far below that stop level (player choice). */
const CLOTH_RESUME_GAP = 4
/** Tier 3: what Mire sends out on the loop, before and after both Rime snails are caught (player choice). */
const MIRE_QUOTA_T3_BAIT: Record<ItemId, number> = { cloth: 40, resin: 15, spores: 5 }
const MIRE_QUOTA_T3: Record<ItemId, number> = { cloth: 45, resin: 15, spores: 0 }
/** Tier 3: Weave stops at this much cloth on the way to Rime, however much is still needed (player choice). */
const CLOTH_CAP_T3 = 60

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
    // Tier 2 only. The cast station's altar at (11,4) takes over from the stamp station's (tendAltar).
    harvester('coalMole3', 'ember', 'mole', 1, 'coal'),
    processor({ id: 'cast', planet: 'ember', species: 'beetle', recipe: 'cast', x: 10, y: 4, main: 'coal', north: 'seal', south: 'resin', sink: 'altar', controlled: true }),
    harvester('grub3', 'mire', 'grub', 6, 'spores'),
    processor({ id: 'moth2', planet: 'mire', species: 'moth', recipe: 'cure', x: 10, y: 4, main: 'spores', sink: 'intake' }),
    // Tier 3 only. y 9 and 10 are the grown ground. Once enshrine runs, censers go to stock (tendCastAltar).
    harvester('coalMole4', 'ember', 'mole', 9, 'coal'),
    processor({ id: 'enshrine', planet: 'ember', species: 'beetle', recipe: 'enshrine', x: 6, y: 10, main: 'censer', north: 'shroud', south: 'coal', sink: 'altar' }),
    harvester('snail1', 'rime', 'snail', 2, 'salt'),
    harvester('snail2', 'rime', 'snail', 5, 'salt'),
    processor({ id: 'spider1', planet: 'rime', species: 'spider', x: 6, y: 4, main: 'salt', south: 'cloth', sink: 'intake' }),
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
  | 'curing'
  | 'resinHome'
  | 'casting'
  | 'tribute2'
  | 'charting'
  | 'rimeSetup'
  | 'shroudHome'
  | 'enshrining'
  | 'tribute3'
  | 'done'

/** Things the player noticed from events (state alone cannot say when they first happened). */
export type Seen = {
  firstIngot?: number
  firstWoven?: number
  clothHome?: number
  firstSeal?: number
  firstResin?: number
  resinHome?: number
  firstShroud?: number
  shroudHome?: number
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
export const EMBER_SEALS = [...EMBER_FULL, 'stamp']
export const MIRE_LINE = ['grub1', 'moth1', 'grub2']

export const PHASES: PhaseDef[] = [
  { id: 'opening', goal: 'bait the traps and catch the first creature', budgetMinutes: 10, wants: EMBER_CORE, isDone: (s) => s.milestones.firstCatch !== undefined },
  { id: 'firstLine', goal: 'rig a mole and get the first harvested item into stock', budgetMinutes: 20, wants: EMBER_CORE, isDone: (s) => s.milestones.firstLine !== undefined },
  { id: 'smelting', goal: 'catch a beetle, build the smelter and make the first ingot', budgetMinutes: 30, wants: EMBER_SMELT, isDone: (_s, seen) => seen.firstIngot !== undefined },
  { id: 'shipyard', goal: 'stock the repair cost, fuel and the Mire kit, then repair the ship', budgetMinutes: 45, wants: EMBER_FULL, isDone: (s) => s.ship.repaired },
  { id: 'voyage', goal: 'launch and land on Mire', budgetMinutes: 15, wants: EMBER_SEALS, isDone: (s) => s.flags.landedOnMire },
  { id: 'mireSetup', goal: 'catch grub and moth, build the Mire line, weave the first cloth', budgetMinutes: 30, wants: EMBER_SEALS, isDone: (_s, seen) => seen.firstWoven !== undefined },
  { id: 'cargoHome', goal: 'ship cloth home to Ember', budgetMinutes: 25, wants: EMBER_SEALS, isDone: (_s, seen) => seen.clothHome !== undefined },
  { id: 'sealing', goal: 'stamp the first seal and offer it at the altar', budgetMinutes: 15, wants: EMBER_SEALS, isDone: (s) => givenTotal(s) > 0 },
  { id: 'tribute', goal: 'keep sealing until tier 1 (25 seals)', budgetMinutes: 40, wants: EMBER_SEALS, isDone: (s) => s.flags.tier1Complete },
  { id: 'done', goal: 'tier 1 complete', budgetMinutes: Number.POSITIVE_INFINITY, wants: EMBER_SEALS, isDone: () => false },
]

export const EMBER_CURE = [...EMBER_SEALS, 'coalMole3']
export const EMBER_CENSER = [...EMBER_CURE, 'cast']
export const MIRE_CURE = ['grub3', 'moth2']

const TIER2_PHASES: PhaseDef[] = [
  { id: 'curing', goal: 'catch a third grub and a second moth and cure the first resin', budgetMinutes: 30, wants: EMBER_CURE, isDone: (_s, seen) => seen.firstResin !== undefined },
  { id: 'resinHome', goal: 'ship resin home to Ember', budgetMinutes: 25, wants: EMBER_CURE, isDone: (_s, seen) => seen.resinHome !== undefined },
  { id: 'casting', goal: 'cast the first censer and offer it at the altar', budgetMinutes: 30, wants: EMBER_CENSER, isDone: (s) => s.milestones.firstCenser !== undefined },
  { id: 'tribute2', goal: 'keep casting until tier 2 (30 censers)', budgetMinutes: 60, wants: EMBER_CENSER, isDone: (s) => s.tribute.tier >= 3 },
  { id: 'done', goal: 'tier 2 complete', budgetMinutes: Number.POSITIVE_INFINITY, wants: EMBER_CENSER, isDone: () => false },
]

const PHASES_T2: PhaseDef[] = [...PHASES.filter((p) => p.id !== 'done'), ...TIER2_PHASES]

export const EMBER_CHART = [...EMBER_CENSER, 'coalMole4']
export const EMBER_SHRINE = [...EMBER_CHART, 'enshrine']
/** The spider comes between the snails: it needs only the first one's salt. */
export const RIME_LINE = ['snail1', 'spider1', 'snail2']

const TIER3_PHASES: PhaseDef[] = [
  { id: 'charting', goal: 'switch the ship to the loop and land on Rime', budgetMinutes: 30, wants: EMBER_CHART, isDone: (s) => s.milestones.landedOnRime !== undefined },
  { id: 'rimeSetup', goal: 'catch the snails and the spider and wrap the first shroud', budgetMinutes: 40, wants: EMBER_CHART, isDone: (_s, seen) => seen.firstShroud !== undefined },
  { id: 'shroudHome', goal: 'ship shrouds home to Ember', budgetMinutes: 25, wants: EMBER_CHART, isDone: (_s, seen) => seen.shroudHome !== undefined },
  { id: 'enshrining', goal: 'enshrine the first reliquary and offer it at the altar', budgetMinutes: 30, wants: EMBER_SHRINE, isDone: (s) => s.milestones.firstReliquary !== undefined },
  { id: 'tribute3', goal: 'keep enshrining until tier 3 (30 reliquaries)', budgetMinutes: 90, wants: EMBER_SHRINE, isDone: (s) => s.tribute.tier >= 4 },
  { id: 'done', goal: 'tier 3 complete', budgetMinutes: Number.POSITIVE_INFINITY, wants: EMBER_SHRINE, isDone: () => false },
]

const PHASES_T3: PhaseDef[] = [...PHASES_T2.filter((p) => p.id !== 'done'), ...TIER3_PHASES]

/** The phase list of a run with the given target. */
export function phasesFor(target: Target): PhaseDef[] {
  return target === 'tier3' ? PHASES_T3 : target === 'tier2' ? PHASES_T2 : PHASES
}

const isTier2Phase = (phase: PhaseId): boolean => phase !== 'done' && TIER2_PHASES.some((p) => p.id === phase)

const isTier3Phase = (phase: PhaseId): boolean => phase !== 'done' && TIER3_PHASES.some((p) => p.id === phase)

/** A phase past tier 1. */
const isLatePhase = (phase: PhaseId): boolean => isTier2Phase(phase) || isTier3Phase(phase)

function wantsOf(phase: PhaseId, state: GameState): Station[] {
  const def = PHASES_T3.find((p) => p.id === phase && p.id !== 'done') ?? PHASES[PHASES.length - 1]
  const ids = [...def.wants]
  if (state.flags.landedOnMire) ids.push(...MIRE_LINE)
  if (isLatePhase(phase)) ids.push(...MIRE_CURE)
  if (isTier3Phase(phase) && state.planets.rime.unlocked) ids.push(...RIME_LINE)
  return ids.map((id) => STATIONS[id])
}

/** The first phase whose goal is not met yet. Phases only ever advance because their goals are monotonic. */
export function currentPhase(state: GameState, seen: Seen, target: Target = 'tier1'): PhaseId {
  for (const p of phasesFor(target)) if (!p.isDone(state, seen)) return p.id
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
export const TIER2_MILESTONE_IDS = ['firstResin', 'resinHome', 'firstCenser', 'tier2'] as const
export const TIER3_MILESTONE_IDS = ['landedOnRime', 'firstShroud', 'shroudHome', 'firstReliquary', 'tier3'] as const
type Tier1MilestoneId = (typeof MILESTONE_IDS)[number]
type Tier3MilestoneId = (typeof TIER3_MILESTONE_IDS)[number]
type Tier2MilestoneId = (typeof TIER2_MILESTONE_IDS)[number]
export type MilestoneId = Tier1MilestoneId | Tier2MilestoneId | Tier3MilestoneId

/** Milestones reported by a run with the given target. */
export function milestoneIds(target: Target): MilestoneId[] {
  if (target === 'tier1') return [...MILESTONE_IDS]
  const two: MilestoneId[] = [...MILESTONE_IDS, ...TIER2_MILESTONE_IDS]
  return target === 'tier2' ? two : [...two, ...TIER3_MILESTONE_IDS]
}

export type ShieldPressure = {
  /** Game minutes (after landing on Mire) with the shield below 50 points / below 25 points (the cut zone). */
  minutesBelow50: number
  minutesBelow25: number
  /** Cuts applied (`cut` events) and the items and quantity taken. */
  cuts: number
  cutTaken: Record<ItemId, number>
  /** Lockdown started at least once; ended again at least once; still on at the end of the run. */
  lockdownEntered: boolean
  lockdownRecovered: boolean
  endedInLockdown: boolean
}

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
  policy: Policy
  /** What the casual player did on top of the floor duties; null for the floor policy. */
  casual: CasualCounts | null
  /** The target tier (tier 1 by default) reached. */
  completed: boolean
  endTick: number
  /** Set when the run stopped without finishing: the phase it was in and what it was waiting for. */
  stalled: { phase: PhaseId; atTick: number; reason: 'phaseBudget' | 'minutesCap'; waitingFor: string[] } | null
  /** Tick each milestone was first reached, or null. The tier 2 and 3 entries exist only when the target reaches them. */
  timeline: Record<Tier1MilestoneId, number | null> & Partial<Record<Tier2MilestoneId | Tier3MilestoneId, number | null>>
  stock: Record<PlanetId, Record<ItemId, number>>
  shield: { min: number; avg: number; final: number }
  lockdownMinutes: number
  /** How hard the Assessors pressed (measured from the shield and from cut/lockdown events; no sim state added). */
  pressure: ShieldPressure
  /** Stock at the start, and per planet and item the count of intake events (made) and dispenser events (drawn) over the run. */
  startStock: Record<PlanetId, Record<ItemId, number>>
  flow: Record<PlanetId, Record<ItemId, { intake: number; dispensed: number }>>
  diagnostics: Diagnostics
  seals: number
  /** Censers offered; present only when the target is past tier 1. */
  censers?: number
  /** Reliquaries offered; present only when the target is tier3. */
  reliquaries?: number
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
  resinAboard: boolean
  shroudAboard: boolean
  /** The tier 2 or 3 phase being acted on, or null while the player is still working on tier 1. */
  latePhase: PhaseId | null
  mireQuotaSet: boolean
  /** Tier 2 Mire kit still to be shipped; null until first worked out. */
  kit2: Record<ItemId, number> | null
  /** The last departure from Ember already taken off `kit2`. */
  kit2Trip: boolean
  /** null for the floor policy. */
  casual: CasualCtx | null
}

export type CasualCounts = { breeds: number; retired: number; swaps: number; slotsBought: number; trapsBought: number }

type CasualCtx = {
  /** Behaviour table of the policy (CASUAL or SLOW). */
  cfg: Behaviour
  /** The table in force after landing on Mire (same object as `cfg` when the policy does not change). */
  lateCfg: Behaviour
  rand: () => number
  counts: CasualCounts
  /** The phase the player believes it is in (lags the real one by a notice delay). */
  perceived: PhaseId
  truePhase: PhaseId
  phaseNoticeAt: number
  nextActAt: number
  nextAwayAt: number
  awayUntil: number
  /** Per need: tick it first became true and the notice delay drawn for it. */
  since: Record<string, { at: number; delay: number }>
}

/** Small deterministic PRNG (mulberry32) seeded from text; local to the harness. */
function seededRand(text: string): () => number {
  let h = 2166136261
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** The behaviour table in force now: SLOW switches to its after-landing table once on Mire. */
function nowCfg(run: Run, c: CasualCtx): Behaviour {
  return run.state.flags.landedOnMire ? c.lateCfg : c.cfg
}

function between(c: CasualCtx, range: readonly number[]): number {
  return range[0] + c.rand() * (range[1] - range[0])
}

/**
 * Floor: returns `need` unchanged. Casual: true only once `need` has held for a notice delay (the
 * player looks at the screen late). A need that stops being true is forgotten.
 */
function noticed(run: Run, key: string, need: boolean): boolean {
  const c = run.casual
  if (c === null) return need
  if (!need) {
    delete c.since[key]
    return false
  }
  const tick = run.state.tick
  const seen = (c.since[key] ??= { at: tick, delay: Math.round(between(c, nowCfg(run, c).noticeSec) * TICKS_PER_SECOND) })
  return tick - seen.at >= seen.delay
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

/** A casual player rigs the best penned creature only some of the time, else the first one it sees. */
function pickPenned(run: Run, planet: PlanetId, species: SpeciesId): Creature | undefined {
  const best = bestPenned(run.state, planet, species)
  if (run.casual === null || best === undefined) return best
  if (run.casual.rand() < run.casual.cfg.rigBestChance) return best
  return run.state.creatures.find((c) => c.planet === planet && c.species === species && c.rig === null)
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

/** Trap buildings of a planet in id order. */
function trapsOf(planet: PlanetState): Trap[] {
  return planet.buildings.filter((b): b is Trap => b.kind === 'trap').sort((a, b) => a.id - b.id)
}

function tendTraps(run: Run, wanted: Station[]): void {
  const { defs } = run
  for (const pid of PLANET_IDS) {
    const planet = run.state.planets[pid]
    if (!planet.unlocked) continue
    const demand = missingSpecies(run.state, pid, wanted)
    if (run.casual !== null) demand.push(...surplusDemand(run, pid, demand.length))
    const baitCost = defs.tuning.trap.baitCost
    const stock = { ...planet.stock }
    const traps = trapsOf(planet)
    const choice: (string | null)[] = traps.map(() => null)
    // Pass 1: a trap that is already working toward a still-missing species keeps its bait.
    traps.forEach((trap, i) => {
      if (trap.bait === null || (!trap.armed && trap.progress === 0)) return
      const sp = Object.values(defs.species).find((s) => s.planet === pid && s.bait === trap.bait)
      const at = sp === undefined ? -1 : demand.indexOf(sp.id)
      if (sp === undefined || at < 0) return
      demand.splice(at, 1)
      choice[i] = trap.bait
    })
    // Pass 2: free traps take the first missing species whose bait can be paid, else the first missing one.
    traps.forEach((_trap, i) => {
      if (choice[i] !== null || demand.length === 0) return
      let pick = demand.findIndex((sp) => (stock[defs.species[sp].bait] ?? 0) >= baitCost)
      if (pick < 0) pick = 0
      const bait = defs.species[demand[pick]].bait
      stock[bait] = (stock[bait] ?? 0) - baitCost
      demand.splice(pick, 1)
      choice[i] = bait
    })
    const visited = new Set<number>()
    traps.forEach((trap, i) => {
      if (noticed(run, `trap:${pid}:${i}`, trap.bait !== choice[i])) {
        issue(run, { type: 'configure', planet: pid, x: trap.x, y: trap.y, bait: choice[i] })
        visited.add(trap.id)
      }
    })
    // An unarmed baited trap draws the cost from stock (the old slot trap did this when it armed): load only when the stock can pay it.
    for (const trap of trapsOf(run.state.planets[pid])) {
      const idle = trap.bait !== null && (run.casual !== null || !trap.armed) && trap.buffer < baitCost
      const qty = baitCost - trap.buffer
      const payable = idle && (run.state.planets[pid].stock[trap.bait as string] ?? 0) >= qty
      if (run.casual === null) {
        // Floor: loads exactly the missing bait the moment the stock can pay it.
        if (payable) issue(run, { type: 'loadBait', planet: pid, x: trap.x, y: trap.y, qty })
      } else if (visited.has(trap.id) ? payable : noticed(run, `load:${pid}:${trap.id}`, payable)) {
        // Casual and slow: a trap just set up is loaded in the same visit; an empty one is noticed late. Then top up to the cap.
        // A full top-up only when the stock can spare it; otherwise just the missing bait (never strips a coal line bare).
        const have = run.state.planets[pid].stock[trap.bait as string] ?? 0
        const room = defs.tuning.trap.bufferCap - trap.buffer
        if (have >= room) issue(run, { type: 'loadBait', planet: pid, x: trap.x, y: trap.y })
        else issue(run, { type: 'loadBait', planet: pid, x: trap.x, y: trap.y, qty })
      }
    }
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
  const c = pickPenned(run, st.planet, st.species)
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
      want = want && (fuel < (run.casual?.cfg.fuelLow ?? FUEL_LOW) || (on && fuel < (run.casual?.cfg.fuelHigh ?? FUEL_HIGH)))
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
    const need = fuelNeeded(s, 'ember', run.defs)
    if (noticed(run, 'repair', ingots >= REPAIR_INGOT_STOCK && coal >= REPAIR_COAL_STOCK && fuel >= need)) {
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

// ---------------------------------------------------------------- tier 2 duties

/** Once the cast station is rigged, seals go to stock (an intake replaces the stamp altar) and censers to its altar. */
function tendAltar(run: Run): void {
  const ember = run.state.planets.ember
  const cast = STATIONS.cast
  if (harnessAt(ember, cast.x, cast.y)?.creatureId == null) return
  const x = STATIONS.stamp.x + 1
  const y = STATIONS.stamp.y
  const at = ember.buildings.find((b) => b.x === x && b.y === y)
  if (at?.kind === 'altar' && !issue(run, { type: 'remove', planet: 'ember', x, y })) return
  if (buildingAt(run.state.planets.ember, x, y) === null) issue(run, { type: 'place', planet: 'ember', kind: 'intake', x, y, dir: E })
}

/** Mire ships cloth and resin in equal shares; the two new Mire harnesses get their ingots and bait coal once. */
function tendTier2Ship(run: Run): void {
  if (!run.mireQuotaSet) {
    for (const [item, qty] of Object.entries(MIRE_QUOTA_T2)) issue(run, { type: 'setManifest', from: 'mire', item, qty })
    run.mireQuotaSet = true
  }
  if (run.kit2 === null) {
    const short = Object.entries(KIT2).filter(([item, qty]) => stockOf(run.state, 'mire', item) < qty)
    run.kit2 = Object.fromEntries(short)
  }
  for (const [item, qty] of Object.entries(run.kit2)) {
    if ((run.state.ship.manifest.ember[item] ?? 0) !== qty) issue(run, { type: 'setManifest', from: 'ember', item, qty })
  }
}

/** Takes what has left Ember off the tier 2 kit (checked every step, so a player who is away misses no departure). */
function trackKit2(run: Run): void {
  const ship = run.state.ship
  if (ship.at !== 'toMire') {
    run.kit2Trip = false
    return
  }
  if (run.kit2 === null || run.kit2Trip) return
  run.kit2Trip = true
  for (const item of Object.keys(run.kit2)) run.kit2[item] = Math.max(0, run.kit2[item] - (ship.cargo[item] ?? 0))
}

/**
 * Both moths draw on one spore stock, so once the cloth on hand covers the seals the remaining
 * censers need, the player empties the Weave dispenser's item (and sets it again if cloth runs short).
 * The floor and casual players do this; the slow player does not (`stopsWeave`).
 */
function tendWeave(run: Run): void {
  if (run.casual !== null && !run.casual.cfg.stopsWeave) return
  const s = run.state
  const main = STATIONS.moth1.support[0] // its input dispenser
  const disp = dispenserAt(s.planets.mire, main.x, main.y)
  const tier = run.defs.tuning.tiers.find((t) => t.good === 'censer')
  if (disp === undefined || main.item === undefined || tier === undefined) return
  const censersLeft = Math.max(0, tier.needed - (s.tribute.given.censer ?? 0))
  const sealsLeft = Math.max(0, censersLeft - stockOf(s, 'ember', 'seal'))
  const stopAt = sealsLeft * (run.defs.recipes.stamp.inputs.cloth ?? 0) + CLOTH_SPARE
  const cloth = stockOf(s, 'ember', 'cloth') + stockOf(s, 'mire', 'cloth') + (s.ship.cargo.cloth ?? 0)
  const on = disp.item !== null
  const want = cloth < (on ? stopAt : stopAt - CLOTH_RESUME_GAP)
  if (noticed(run, 'weave', want !== on)) issue(run, { type: 'configure', planet: 'mire', x: main.x, y: main.y, item: want ? main.item : null })
}

// ---------------------------------------------------------------- tier 3 duties

/** Two more Ember stations than slots: buy a slot pack, holding the stamp's ingots until it is paid. */
function tendShrineSlots(run: Run): void {
  const ember = run.state.planets.ember
  const cost = run.defs.tuning.pen.slotBuyCosts[ember.slotBuys]
  const short = ember.slots < EMBER_SHRINE.length && cost !== undefined
  if (short && noticed(run, 'shrineSlots', (ember.stock.ingot ?? 0) >= cost)) {
    issue(run, { type: 'buySlots', planet: 'ember' })
    return
  }
  const main = STATIONS.stamp.support[0] // its ingot dispenser
  const disp = dispenserAt(ember, main.x, main.y)
  if (disp === undefined || main.item === undefined) return
  const saving = short && (ember.stock.ingot ?? 0) < cost
  if (saving) run.waiting.push(`${cost} ingot for pen slots (have ${ember.stock.ingot ?? 0})`)
  if ((disp.item !== null) === saving) issue(run, { type: 'configure', planet: 'ember', x: main.x, y: main.y, item: saving ? null : main.item })
}

/** The loop, and its manifests: Mire sends cloth and resin (and snail bait until both snails are caught). */
function tendLoop(run: Run): void {
  const s = run.state
  if (noticed(run, 'route', s.ship.route !== 'long')) issue(run, { type: 'setRoute', route: 'long' })
  for (const [item, qty] of Object.entries(run.state.ship.manifest.ember)) {
    if (qty > 0) issue(run, { type: 'setManifest', from: 'ember', item, qty: 0 })
  }
  const snails = run.state.creatures.filter((c) => c.species === 'snail').length
  const quota = snails >= 2 ? MIRE_QUOTA_T3 : MIRE_QUOTA_T3_BAIT
  for (const [item, qty] of Object.entries(quota)) {
    if ((run.state.ship.manifest.mire[item] ?? 0) !== qty) issue(run, { type: 'setManifest', from: 'mire', item, qty })
  }
}

/** Once enshrine is rigged, censers go to stock (an intake replaces the cast station's altar). */
function tendCastAltar(run: Run): void {
  const ember = run.state.planets.ember
  const shrine = STATIONS.enshrine
  if (harnessAt(ember, shrine.x, shrine.y)?.creatureId == null) return
  const x = STATIONS.cast.x + 1
  const y = STATIONS.cast.y
  const at = ember.buildings.find((b) => b.x === x && b.y === y)
  if (at?.kind === 'altar' && !issue(run, { type: 'remove', planet: 'ember', x, y })) return
  if (buildingAt(run.state.planets.ember, x, y) === null) issue(run, { type: 'place', planet: 'ember', kind: 'intake', x, y, dir: E })
}

/**
 * Weave runs while the cloth bound for Rime (Mire, Rime and the hold) is short of what the remaining
 * shrouds, the unbuilt Rime harnesses and Ember's remaining seals need, up to CLOTH_CAP_T3.
 */
function tendWeaveT3(run: Run): void {
  if (run.casual !== null && !run.casual.cfg.stopsWeave) return
  const s = run.state
  const main = STATIONS.moth1.support[0]
  const disp = dispenserAt(s.planets.mire, main.x, main.y)
  const tier = run.defs.tuning.tiers.find((t) => t.good === 'reliquary')
  if (disp === undefined || main.item === undefined || tier === undefined) return
  const everywhere = (item: ItemId): number =>
    PLANET_IDS.reduce((n, pid) => n + stockOf(s, pid, item), s.ship.cargo[item] ?? 0)
  const left = Math.max(0, tier.needed - (s.tribute.given.reliquary ?? 0))
  const shrouds = Math.max(0, left - everywhere('shroud'))
  const seals = Math.max(0, left - stockOf(s, 'ember', 'censer') - stockOf(s, 'ember', 'seal'))
  const sealCloth = Math.max(0, seals * (run.defs.recipes.stamp.inputs.cloth ?? 0) - stockOf(s, 'ember', 'cloth'))
  const unbuilt = RIME_LINE.filter((id) => harnessAt(s.planets.rime, STATIONS[id].x, STATIONS[id].y) === undefined).length
  const harnessCloth = unbuilt * (run.defs.buildings.harness.cost.rime.cloth ?? 0)
  const stopAt = Math.min(CLOTH_CAP_T3, shrouds * (run.defs.recipes.wrap.inputs.cloth ?? 0) + sealCloth + harnessCloth + CLOTH_SPARE)
  const cloth = everywhere('cloth') - stockOf(s, 'ember', 'cloth')
  const on = disp.item !== null
  const want = cloth < (on ? stopAt : stopAt - CLOTH_RESUME_GAP)
  if (noticed(run, 'weave', want !== on)) issue(run, { type: 'configure', planet: 'mire', x: main.x, y: main.y, item: want ? main.item : null })
}

// ---------------------------------------------------------------- duty 5: feeding

function tendFeeding(run: Run): void {
  for (const c of run.state.creatures) {
    if (c.rig === null || c.feed > 0) continue
    const diet = run.defs.species[c.species].diet
    if (stockOf(run.state, c.planet, diet) > 0) issue(run, { type: 'topUp', creatureId: c.id })
  }
}

// ---------------------------------------------------------------- casual-only duties

/** Every station of the finished plan is built and rigged (the line is up, so the player starts to fiddle). */
function allRigged(run: Run): boolean {
  if (!run.state.flags.landedOnMire) return false
  return wantsOf(run.latePhase ?? 'done', run.state).every((st) => harnessAt(run.state.planets[st.planet], st.x, st.y)?.creatureId != null)
}

const pennedOf = (state: GameState, planet: PlanetId, species: SpeciesId): Creature[] =>
  state.creatures.filter((c) => c.planet === planet && c.species === species && c.rig === null).sort((a, b) => score(b) - score(a) || a.id - b.id)

/** Extra catches the casual player wants on `planet`: one more of the breed species while it holds too few. */
function surplusDemand(run: Run, planet: PlanetId, demanded: number): SpeciesId[] {
  const c = run.casual
  const species = c?.cfg.breedSpecies[planet]
  if (c === null || species === undefined || c.counts.breeds >= c.cfg.maxBreeds || !allRigged(run)) return []
  const room = freeSlots(run.state, planet) - demanded - 1
  if (room < 1 || pennedOf(run.state, planet, species).length >= c.cfg.surplusPenned) return []
  return [species]
}

/** The pen is full while a station still lacks its creature (stray catches took the slots). */
function penJammed(run: Run, planet: PlanetId): boolean {
  return freeSlots(run.state, planet) === 0 && missingSpecies(run.state, planet, wantsOf(run.latePhase ?? 'done', run.state)).length > 0
}

/** A jammed pen: retire a stray penned creature of a species the stations do not need (it also gives essence). */
function tendClutter(run: Run): void {
  const c = run.casual
  if (c === null && run.latePhase === null) return
  for (const pid of PLANET_IDS) {
    if (!run.state.planets[pid].unlocked || !penJammed(run, pid)) continue
    const missing = missingSpecies(run.state, pid, wantsOf(run.latePhase ?? 'done', run.state))
    const stray = run.state.creatures
      .filter((o) => o.planet === pid && o.rig === null && !missing.includes(o.species))
      .sort((a, b) => score(a) - score(b) || a.id - b.id)[0]
    if (stray !== undefined && issue(run, { type: 'retire', creatureId: stray.id }) && c !== null) c.counts.retired += 1
  }
}

/** Open top-row Ember tiles the casual bot puts extra trap buildings on, in order. */
const CASUAL_TRAP_TILES = [
  { x: 4, y: 0 },
  { x: 5, y: 0 },
]

/** Buy pen slots (when the pen is nearly full) and traps once ingots exceed the price by a margin. */
function tendPurchases(run: Run): void {
  const c = run.casual
  const s = run.state
  if (c === null || !s.ship.repaired || !s.flags.landedOnMire) return // never starve the repair or the Mire kit
  if (s.tick < c.cfg.buyAfterMin * TICKS_PER_MINUTE) return
  const planet = s.planets.ember
  const ingots = planet.stock.ingot ?? 0
  const saved = run.saving.ember?.ingot ?? 0
  const slotCost = run.defs.tuning.pen.slotBuyCosts[planet.slotBuys]
  if (slotCost !== undefined && planet.slotBuys < c.cfg.slotBuyCap && freeSlots(s, 'ember') < 2 && (allRigged(run) || penJammed(run, 'ember'))
    && noticed(run, 'buySlots', ingots >= slotCost + c.cfg.purchaseMargin + saved)) {
    if (issue(run, { type: 'buySlots', planet: 'ember' })) c.counts.slotsBought += 1
    return
  }
  const trapCost = run.defs.tuning.trap.extraTrapCost.ingot ?? 0
  const spot = CASUAL_TRAP_TILES.find((t) => buildingAt(planet, t.x, t.y) === null)
  if (spot !== undefined && trapCount(planet) < c.cfg.trapCap && noticed(run, 'buyTrap', ingots >= trapCost + c.cfg.purchaseMargin + saved)) {
    if (issue(run, { type: 'place', planet: 'ember', kind: 'trap', x: spot.x, y: spot.y, dir: 1 })) c.counts.trapsBought += 1
  }
}

/** Retire clearly worse penned creatures for essence, breed the two best, rig a clearly better child. */
function tendBreeding(run: Run): void {
  const c = run.casual
  if (c === null || !allRigged(run)) return
  const cfg = run.defs.tuning.breeding
  for (const pid of PLANET_IDS) {
    const planet = run.state.planets[pid]
    const species = c.cfg.breedSpecies[pid]
    if (!planet.unlocked || species === undefined) continue
    const penned = pennedOf(run.state, pid, species)
    const bestAll = Math.max(...run.state.creatures.filter((o) => o.planet === pid && o.species === species).map(score))
    // 1. a better penned creature replaces the worst rigged one (one swap per visit)
    const rigged = run.state.creatures.filter((o) => o.planet === pid && o.species === species && o.rig !== null).sort((a, b) => score(a) - score(b))
    if (penned.length > 0 && rigged.length > 0 && score(penned[0]) >= score(rigged[0]) + c.cfg.swapGap) {
      const spot = Object.values(STATIONS).find((st) => st.planet === pid && harnessAt(planet, st.x, st.y)?.creatureId === rigged[0].id)
      if (spot !== undefined && issue(run, { type: 'unrig', creatureId: rigged[0].id })) {
        if (issue(run, { type: 'rig', creatureId: penned[0].id, x: spot.x, y: spot.y })) c.counts.swaps += 1
        continue
      }
    }
    // 2. essence: retire the worst penned creature when it is clearly worse, or when essence is short
    const worst = penned[penned.length - 1]
    if (c.counts.breeds < c.cfg.maxBreeds && penned.length > 2 && (score(worst) <= bestAll - c.cfg.retireGap || run.state.essence < cfg.essenceCost)) {
      if (issue(run, { type: 'retire', creatureId: worst.id })) c.counts.retired += 1
      continue
    }
    // 3. breed the two best, one egg at a time
    if (c.counts.breeds < c.cfg.maxBreeds && penned.length >= 2 && planet.eggs.length === 0 && run.state.essence >= cfg.essenceCost && freeSlots(run.state, pid) >= 1) {
      if (issue(run, { type: 'breed', a: penned[0].id, b: penned[1].id })) c.counts.breeds += 1
    }
  }
}

/** Casual: sometimes build the second unbuilt station of a planet before the first. */
function reorder(run: Run, wanted: Station[]): Station[] {
  const c = run.casual
  if (c === null || c.rand() >= c.cfg.buildSwapChance) return wanted
  const open = wanted.map((st, i) => ({ st, i })).filter(({ st }) => harnessAt(run.state.planets[st.planet], st.x, st.y) === undefined)
  if (open.length < 2 || open[0].st.planet !== open[1].st.planet) return wanted
  // Rigging an ore mole before the first coal mole can soft-lock the opening (Step 24 finding); a guide would warn the player.
  if (open[0].st.id === 'coalMole1') return wanted
  const out = wanted.slice()
  out[open[0].i] = open[1].st
  out[open[1].i] = open[0].st
  return out
}

/** One decision step: every duty in order, for the given phase. */
export function act(run: Run, phase: PhaseId): void {
  run.waiting = []
  run.saving = {}
  run.latePhase = isLatePhase(phase) ? phase : null
  const wanted = reorder(run, wantsOf(phase, run.state))
  tendTraps(run, wanted)
  tendStations(run, wanted)
  tendHolds(run, wanted)
  tendShip(run)
  if (isTier2Phase(phase)) {
    tendAltar(run)
    tendTier2Ship(run)
    tendWeave(run)
  }
  if (isTier3Phase(phase)) {
    tendAltar(run)
    tendShrineSlots(run)
    tendLoop(run)
    tendCastAltar(run)
    tendWeaveT3(run)
  }
  tendFeeding(run)
  if (run.casual !== null) {
    tendClutter(run)
    tendPurchases(run)
    tendBreeding(run)
  } else {
    tendClutter(run) // floor: only past tier 1, where the Ember slots are all planned
  }
}

/**
 * Casual wrapper around `act`: the player sees the phase late, is away for a few minutes now and
 * then, and only looks at the game every 10-30 s. Returns without a command in all other steps.
 */
function casualStep(run: Run, truePhase: PhaseId): void {
  const c = run.casual
  if (c === null) return
  const tick = run.state.tick
  if (truePhase !== c.truePhase) {
    c.truePhase = truePhase
    c.phaseNoticeAt = tick + Math.round(between(c, nowCfg(run, c).noticeSec) * TICKS_PER_SECOND)
  }
  if (tick >= c.phaseNoticeAt) c.perceived = c.truePhase
  if (tick < c.awayUntil) return
  if (tick >= c.nextAwayAt) {
    c.awayUntil = tick + nowCfg(run, c).awayLenMin * TICKS_PER_MINUTE
    const jitter = 1 + (c.rand() * 2 - 1) * nowCfg(run, c).awayJitter
    c.nextAwayAt = c.awayUntil + Math.round(nowCfg(run, c).awayEveryMin * TICKS_PER_MINUTE * jitter)
    return
  }
  if (tick < c.nextActAt) return
  c.nextActAt = tick + Math.round(between(c, nowCfg(run, c).actGapSec) * TICKS_PER_SECOND)
  act(run, c.perceived)
}

// ---------------------------------------------------------------- the loop

function zeroStatus(): HarnessStatusMinutes {
  return { ok: 0, idle: 0, blocked: 0, dormant: 0, empty: 0, noRecipe: 0 }
}

export type PlayerOptions = { seed: string; minutes: number; policy?: Policy; until?: Target; start?: GameState }

/** What a player loading a finished tier 2 game has already seen. */
function seenBefore(state: GameState): Seen {
  const t = state.tick
  return { firstIngot: t, firstWoven: t, clothHome: t, firstSeal: t, firstResin: t, resinHome: t }
}

/** Plays one game. Never throws on a sim refusal; refusals are listed in `rejected`. */
export function runPlayer(defs: Defs, opts: PlayerOptions): PlayerResult {
  const run: Run = {
    state: opts.start ?? createGame(defs, opts.seed),
    defs,
    seen: opts.start === undefined ? {} : seenBefore(opts.start),
    commands: 0,
    stepCommands: 0,
    rejected: [],
    saving: {},
    waiting: [],
    clothAboard: false,
    kitManifestSet: false,
    leanManifestSet: false,
    resinAboard: false,
    shroudAboard: false,
    latePhase: null,
    mireQuotaSet: false,
    kit2: null,
    kit2Trip: false,
    casual: null,
  }
  const policy: Policy = opts.policy ?? 'floor'
  const target: Target = opts.until ?? 'tier1'
  const phases = phasesFor(target)
  if (policy === 'casual' || policy === 'slow') {
    const cfg = policy === 'slow' ? SLOW : CASUAL
    const rand = seededRand(`${opts.seed}|${policy}`)
    run.casual = {
      cfg,
      lateCfg: policy === 'slow' ? { ...cfg, ...SLOW_AFTER_LANDING } : cfg,
      rand,
      counts: { breeds: 0, retired: 0, swaps: 0, slotsBought: 0, trapsBought: 0 },
      perceived: 'opening',
      truePhase: 'opening',
      phaseNoticeAt: 0,
      nextActAt: 0,
      nextAwayAt: Math.round(cfg.firstAwayMin * TICKS_PER_MINUTE * (1 + (rand() * 2 - 1) * cfg.awayJitter)),
      awayUntil: 0,
      since: {},
    }
  }
  const maxTicks = run.state.tick + opts.minutes * TICKS_PER_MINUTE
  const stepMin = STEP_TICKS / TICKS_PER_MINUTE
  const phaseMinutes = Object.fromEntries(phases.map((p) => [p.id, 0])) as Record<PhaseId, number>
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
  let steps50 = 0
  let steps25 = 0
  const pressure: ShieldPressure = { minutesBelow50: 0, minutesBelow25: 0, cuts: 0, cutTaken: {}, lockdownEntered: false, lockdownRecovered: false, endedInLockdown: false }
  const startStock: PlayerResult['startStock'] = { ember: { ...run.state.planets.ember.stock }, mire: { ...run.state.planets.mire.stock }, rime: { ...run.state.planets.rime.stock } }
  const flow: PlayerResult['flow'] = { ember: {}, mire: {}, rime: {} }
  let stalled: PlayerResult['stalled'] = null
  let phase = currentPhase(run.state, run.seen, target)
  let phaseStart = run.state.tick
  if (run.casual !== null && opts.start !== undefined) run.casual.perceived = phase

  let lastLevyTick = -1
  const onEvents = (events: SimEvent[]): void => {
    for (const e of events) {
      if (e.type === 'intake' && e.item === 'ingot' && run.seen.firstIngot === undefined) run.seen.firstIngot = e.tick
      if (e.type === 'intake' && e.item === 'cloth' && e.planet === 'mire' && run.seen.firstWoven === undefined) run.seen.firstWoven = e.tick
      if (e.type === 'intake') (flow[e.planet][e.item] ??= { intake: 0, dispensed: 0 }).intake += 1
      if (e.type === 'dispensed') (flow[e.planet][e.item] ??= { intake: 0, dispensed: 0 }).dispensed += 1
      if (e.type === 'cut') {
        // One levy emits an event per stack, all on one tick: count the levy once.
        if (e.tick !== lastLevyTick) pressure.cuts += 1
        lastLevyTick = e.tick
        pressure.cutTaken[e.item] = (pressure.cutTaken[e.item] ?? 0) + e.qty
      }
      if (e.type === 'lockdown') {
        if (e.active) pressure.lockdownEntered = true
        else pressure.lockdownRecovered = true
      }
      if (e.type === 'intake' && e.item === 'resin' && e.planet === 'mire' && run.seen.firstResin === undefined) run.seen.firstResin = e.tick
      if (e.type === 'shipLanded' && e.at === 'ember' && run.resinAboard && run.seen.resinHome === undefined) run.seen.resinHome = e.tick
      if (e.type === 'intake' && e.item === 'shroud' && e.planet === 'rime' && run.seen.firstShroud === undefined) run.seen.firstShroud = e.tick
      if (e.type === 'shipLanded' && e.at === 'ember' && run.shroudAboard && run.seen.shroudHome === undefined) run.seen.shroudHome = e.tick
      if (e.type === 'offered' && run.seen.firstSeal === undefined) run.seen.firstSeal = e.tick
      if (e.type === 'shipLanded' && e.at === 'ember' && run.clothAboard && run.seen.clothHome === undefined) run.seen.clothHome = e.tick
    }
  }

  for (;;) {
    run.stepCommands = 0
    if (run.casual === null) act(run, phase)
    else casualStep(run, phase)
    if (run.stepCommands === 0) diag.idleSteps += 1
    diag.steps += 1
    if (run.state.tick >= maxTicks) {
      stalled = { phase, atTick: run.state.tick, reason: 'minutesCap', waitingFor: run.waiting }
      break
    }
    const before = run.state
    if ((before.ship.cargo.cloth ?? 0) > 0) run.clothAboard = true
    if ((before.ship.cargo.resin ?? 0) > 0) run.resinAboard = true
    if ((before.ship.cargo.shroud ?? 0) > 0) run.shroudAboard = true
    trackKit2(run)
    run.state = runTicks(run.state, defs, STEP_TICKS, onEvents)
    sample(run, diag, stepMin)
    const pts = shieldPoints(run.state)
    shieldMin = Math.min(shieldMin, pts)
    if (run.state.flags.landedOnMire) {
      shieldSum += pts
      shieldN += 1
      if (pts < 50) steps50 += 1
      if (pts < 25) steps25 += 1
    }
    if (run.state.shield.lockdown) lockdownSteps += 1
    const next = currentPhase(run.state, run.seen, target)
    phaseMinutes[phase] += stepMin
    if (next !== phase) {
      phase = next
      phaseStart = run.state.tick
    }
    if (phase === 'done') break
    const budget = (phases.find((p) => p.id === phase)?.budgetMinutes ?? Number.POSITIVE_INFINITY) * (run.casual === null ? 1 : run.casual.cfg.budgetScale)
    if (run.state.tick - phaseStart > budget * TICKS_PER_MINUTE) {
      act(run, run.casual === null ? phase : run.casual.perceived) // refresh `waiting` for the report
      stalled = { phase, atTick: run.state.tick, reason: 'phaseBudget', waitingFor: run.waiting }
      break
    }
  }

  const m = run.state.milestones
  const timeline: PlayerResult['timeline'] = {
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
  if (target !== 'tier1') {
    timeline.firstResin = run.seen.firstResin ?? null
    timeline.resinHome = run.seen.resinHome ?? null
    timeline.firstCenser = m.firstCenser ?? null
    timeline.tier2 = m.tier2 ?? null
  }
  if (target === 'tier3') {
    timeline.landedOnRime = m.landedOnRime ?? null
    timeline.firstShroud = run.seen.firstShroud ?? null
    timeline.shroudHome = run.seen.shroudHome ?? null
    timeline.firstReliquary = m.firstReliquary ?? null
    timeline.tier3 = m.tier3 ?? null
  }
  const completed = target === 'tier1' ? run.state.flags.tier1Complete : run.state.tribute.tier >= (target === 'tier2' ? 3 : 4)
  return {
    seed: opts.seed,
    policy,
    casual: run.casual === null ? null : { ...run.casual.counts },
    completed,
    endTick: run.state.tick,
    stalled: completed ? null : stalled,
    timeline,
    stock: { ember: { ...run.state.planets.ember.stock }, mire: { ...run.state.planets.mire.stock }, rime: { ...run.state.planets.rime.stock } },
    shield: { min: shieldMin, avg: shieldN === 0 ? shieldPoints(run.state) : shieldSum / shieldN, final: shieldPoints(run.state) },
    lockdownMinutes: lockdownSteps * stepMin,
    pressure: { ...pressure, minutesBelow50: steps50 * stepMin, minutesBelow25: steps25 * stepMin, endedInLockdown: run.state.shield.lockdown },
    startStock,
    flow,
    diagnostics: diag,
    seals: run.state.tribute.given.seal ?? 0,
    ...(target !== 'tier1' ? { censers: run.state.tribute.given.censer ?? 0 } : {}),
    ...(target === 'tier3' ? { reliquaries: run.state.tribute.given.reliquary ?? 0 } : {}),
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
  for (const pid of PLANET_IDS) {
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
    for (const trap of trapsOf(planet)) {
      if (trap.bait === null) continue
      if (trap.armed && trap.progress >= cfg.catchTicks && freeSlots(s, pid) === 0) diag.trapPenFullMinutes += stepMin
      if (!trap.armed) diag.trapWaitingBaitMinutes += stepMin
    }
  }
  const fuelNeed = fuelNeeded(s, 'ember', run.defs)
  if (s.ship.repaired && s.ship.at === 'ember' && s.ship.timer >= run.defs.tuning.ship.dockWaitTicks && stockOf(s, 'ember', run.defs.tuning.ship.fuelItem) < fuelNeed) {
    diag.shipNoFuelMinutes += stepMin
  }
}
