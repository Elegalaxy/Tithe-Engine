// First-run hints (plan Steps 22, T2 and T2-5), pure. Five chapters follow the first hour of play: First
// line (bait, catch, harness, rig, Intake, belt), Ingots (ore mole, beetle, smelt), Ship (fuel,
// repair, launch), Mire (land, grub, weave, cloth home) and Seal (stamp, Altar). A sixth chapter, Censer
// (cure, resin home, cast, offer), is hidden until tier 1 is complete (`when`). A seventh, Reliquary (loop,
// Rime, snail, wrap, shroud home, enshrine, offer), is hidden until the tribute tier reaches
// TIER3_UNLOCK. Each step is "done"
// from game state alone (never a timer, no save field), so a loaded save or a quick player skips
// ahead on its own: the current step is the first one not done, and when all are done the hints are
// over. Steps whose evidence can vanish (a creature that was retired, stock that was spent) also count
// as done once a later milestone is reached, so old saves without the newer milestones still skip.
// Breeding is an optional side line (`side`) shown beside chapters 2 to 4; it never gates a step and
// is not counted in the progress total. The hints are one at a time, never block input and never
// pause the sim (GAME_DESIGN 14b). Voice: warm, plain, second person, verb first; the Assessors'
// ledger voice only for the shield warning at launch and the first seal.

import { DEFS } from '../content/index.ts'
import { TIER3_UNLOCK } from '../content/release.ts'
import { depositAt, missingItem, placeCost } from '../sim/grid.ts'
import { givenTotal } from '../sim/shield.ts'
import { fuelNeeded } from '../sim/ship.ts'
import type { Building, GameState, PlanetId, Trap } from '../sim/types.ts'
import { itemName, pennedOf } from './penView.ts'

export type TutorialId =
  | 'bait' | 'catch' | 'harness' | 'rig' | 'intake' | 'line'
  | 'ore' | 'beetle' | 'smelt'
  | 'fuel' | 'repair' | 'launch'
  | 'land' | 'grub' | 'weave' | 'home'
  | 'stamp' | 'altar'
  | 'cure' | 'resinHome' | 'cast' | 'offer'
  | 'route' | 'rimeLand' | 'snail' | 'wrap' | 'shroudHome' | 'enshrine' | 'offerReliquary'
export type SideId = 'retire' | 'breed'
/** What the step's optional button does (wired in HintBar). */
export type TutorialAction = 'openPen' | 'openRig' | 'openOreRig' | 'selectTrap' | 'selectMoleTrap' | 'pickHarness' | 'openBuild' | 'openShip' | 'switchPlanet'

export type TutorialActionDef = { type: TutorialAction; label: string; /** Planet to show first (the action's grid). */ planet?: PlanetId }

export type TutorialStep = {
  id: TutorialId
  title: string
  text: string
  action: TutorialActionDef | null
  done: (state: GameState) => boolean
}

export type TutorialChapter = {
  id: string
  name: string
  steps: readonly TutorialStep[]
  /** The chapter exists only while this holds (omitted = always). Only trailing chapters may set it, so step indices match TUTORIAL_STEPS. */
  when?: (state: GameState) => boolean
}

export type SideStep = { id: SideId; title: string; text: string; action: TutorialActionDef | null; done: (state: GameState) => boolean }

// ---------------------------------------------------------------- state helpers

const has = (s: GameState, ...ids: string[]): boolean => ids.some((id) => s.milestones[id] !== undefined)

const PAST_INGOT = ['firstIngot', 'shipRepaired', 'firstLaunch', 'landedOnMire', 'firstCloth', 'firstSeal'] as const
const PAST_GRUB = ['firstCloth', 'firstSeal'] as const

/** Tier 2 evidence, from the latest backwards: each also proves the steps before it. */
const tier3Open = (s: GameState): boolean => s.tribute.tier >= TIER3_UNLOCK
const offered = (s: GameState): boolean => tier3Open(s) || (s.tribute.given.censer ?? 0) > 0 || has(s, 'firstCenser', 'tier2')
const castHarnesses = (s: GameState) => s.planets.ember.buildings.flatMap((b) => (b.kind === 'harness' && b.recipe === 'cast' ? [b] : []))
const casting = (s: GameState): boolean =>
  offered(s) || (s.planets.ember.stock.censer ?? 0) > 0 || castHarnesses(s).some((b) => b.creatureId !== null)
/** A finished good not yet in stock: waiting in a harness output, or on the move on Ember. */
const inFlight = (s: GameState, item: string): boolean =>
  s.planets.ember.buildings.some(
    (b) =>
      (b.kind === 'harness' && b.output.some((i) => i.type === item)) ||
      (b.kind === 'belt' && b.slots.some((i) => i?.type === item)) ||
      ('buf' in b && b.buf?.type === item),
  )
const resinOnEmber = (s: GameState): boolean =>
  offered(s) ||
  inFlight(s, 'censer') ||
  (s.planets.ember.stock.censer ?? 0) > 0 ||
  (s.planets.ember.stock.resin ?? 0) > 0 ||
  castHarnesses(s).some((b) => (b.input.resin ?? 0) > 0 || b.progress > 0) ||
  // Resin on the move: dispensed out of stock but not yet taken by the beetle.
  s.planets.ember.buildings.some(
    (b) => (b.kind === 'belt' && b.slots.some((i) => i?.type === 'resin')) || ('buf' in b && b.buf?.type === 'resin'),
  )

/** Tier 3 evidence, from the latest backwards: each also proves the steps before it. */
const reliquaryOffered = (s: GameState): boolean => (s.tribute.given.reliquary ?? 0) > 0 || has(s, 'firstReliquary', 'tier3')
const enshrineHarnesses = (s: GameState) => s.planets.ember.buildings.flatMap((b) => (b.kind === 'harness' && b.recipe === 'enshrine' ? [b] : []))
const enshrining = (s: GameState): boolean =>
  reliquaryOffered(s) || (s.planets.ember.stock.reliquary ?? 0) > 0 || enshrineHarnesses(s).some((b) => b.creatureId !== null)
const shroudOnEmber = (s: GameState): boolean =>
  reliquaryOffered(s) ||
  inFlight(s, 'reliquary') ||
  (s.planets.ember.stock.reliquary ?? 0) > 0 ||
  (s.planets.ember.stock.shroud ?? 0) > 0 ||
  enshrineHarnesses(s).some((b) => (b.input.shroud ?? 0) > 0 || b.progress > 0) ||
  s.planets.ember.buildings.some(
    (b) => (b.kind === 'belt' && b.slots.some((i) => i?.type === 'shroud')) || ('buf' in b && b.buf?.type === 'shroud'),
  )
const wrapped = (s: GameState): boolean =>
  shroudOnEmber(s) || has(s, 'firstShroud') || (s.planets.rime.stock.shroud ?? 0) > 0 || (s.ship.cargo.shroud ?? 0) > 0
const snailRigged = (s: GameState): boolean => s.creatures.some((c) => c.species === 'snail' && c.rig !== null) || wrapped(s)
const onRime = (s: GameState): boolean => s.planets.rime.unlocked || has(s, 'landedOnRime') || wrapped(s)

const allBuildings = (s: GameState) => Object.values(s.planets).flatMap((p) => p.buildings)

/** A harness with a creature in it standing on a deposit of `item`. */
function riggedOn(s: GameState, item: string): boolean {
  return Object.values(s.planets).some((p) => p.buildings.some((b) => b.kind === 'harness' && b.creatureId !== null && depositAt(p, b.x, b.y) === item))
}

const launched = (s: GameState): boolean => s.milestones.firstLaunch !== undefined || s.ship.trips > 0
const onMire = (s: GameState): boolean => s.flags.landedOnMire || has(s, 'landedOnMire')
const sealed = (s: GameState): boolean => givenTotal(s) > 0 || s.flags.tier1Complete || has(s, 'firstSeal')

/** Shortage guidance for the first harness; bait and trough coal aren't build stock. */
export function firstHarnessCoalHint(state: GameState): { have: number; need: number; recovery: string } | null {
  const ember = state.planets.ember
  const have = ember.stock.coal ?? 0
  const need = DEFS.buildings.harness?.cost.ember.coal ?? 0
  if (have >= need) return null
  const heldByTrap = ember.buildings.some((b) => b.kind === 'trap' && b.bait === 'coal' && (b.armed || b.buffer > 0))
  const recover = heldByTrap
    ? 'Pause and set the coal trap’s Bait to None to reclaim unused bait. If still short, resume and wait for coal relief.'
    : 'Wait for coal relief, then pause to build before the trough takes more.'
  return { have, need, recovery: `${ember.trough > 0 ? 'The pen trough takes coal from stock. ' : ''}${recover}` }
}

export function emptyOreHarness(state: GameState): Building | undefined {
  const ember = state.planets.ember
  return ember.buildings.find((b) => b.kind === 'harness' && b.creatureId === null && depositAt(ember, b.x, b.y) === 'ore')
}

function readyForMole(trap: Trap): boolean {
  return trap.bait === 'coal' && (trap.armed || trap.buffer >= DEFS.tuning.trap.baitCost)
}

/** Reuse a coal trap if possible, otherwise leave other bait alone when an unset trap exists. */
export function oreMoleTrap(state: GameState): Trap | undefined {
  const traps = state.planets.ember.buildings.filter((b): b is Trap => b.kind === 'trap')
  return traps.find(readyForMole) ?? traps.find((t) => t.bait === 'coal') ?? traps.find((t) => t.bait === null) ?? traps[0]
}

type OreStepHint = {
  phase: 'bait' | 'catch' | 'save' | 'build' | 'rig'
  text: string
  action: TutorialActionDef | null
}

/** The ore step's instructions follow the mole, the existing rig and current build stock. */
export function oreStepHint(state: GameState): OreStepHint {
  const keep = 'Keep the mole in the Pen to drop coal and ore into stock.'
  if (!pennedOf(state, 'ember').some((c) => c.species === 'mole')) {
    const trap = oreMoleTrap(state)
    if (trap !== undefined && readyForMole(trap)) {
      return { phase: 'catch', text: `Wait for the coal-baited trap to catch a mole. ${keep}`, action: null }
    }
    return trap === undefined
      ? { phase: 'bait', text: `Place a trap and load it with coal to catch a mole. ${keep}`, action: { type: 'openBuild', label: 'Open Build', planet: 'ember' } }
      : { phase: 'bait', text: `Set a trap’s bait to Coal and press Load bait to catch another mole. ${keep}`, action: { type: 'selectMoleTrap', label: 'Select trap', planet: 'ember' } }
  }
  if (emptyOreHarness(state) !== undefined) {
    return { phase: 'rig', text: 'You already have an empty harness on an ore vein. Open the Pen and press Rig on a mole to mine ore.', action: { type: 'openOreRig', label: 'Open Pen', planet: 'ember' } }
  }
  const stock = state.planets.ember.stock
  const cost = placeCost(state, DEFS, 'ember', 'harness')
  const missing = missingItem(stock, cost, DEFS.itemOrder)
  if (missing !== null) {
    return { phase: 'save', text: `${keep} A harness needs ${missing.amount} more ${itemName(DEFS, missing.item)}.`, action: { type: 'openPen', label: 'Open Pen', planet: 'ember' } }
  }
  return { phase: 'build', text: 'You have enough stock. Place a harness on an ore vein, then rig the penned mole in it to mine ore.', action: { type: 'pickHarness', label: 'Pick harness', planet: 'ember' } }
}

export const TUTORIAL_CHAPTERS: readonly TutorialChapter[] = [
  {
    id: 'firstLine',
    name: 'First line',
    steps: [
      {
        id: 'bait',
        title: 'Bait a trap',
        text: 'Select one trap, choose Coal in the Inspector, and press Load bait once. Save the rest of your coal for a harness.',
        action: { type: 'selectTrap', label: 'Select trap', planet: 'ember' },
        done: (s) =>
          s.milestones.firstCatch !== undefined ||
          s.creatures.length > 0 ||
          Object.values(s.planets).some((p) => p.buildings.some((b) => b.kind === 'trap' && (b.armed || b.buffer > 0))),
      },
      {
        id: 'catch',
        title: 'Wait for a catch',
        text: 'Wait for the first mole. Leave the other trap empty and don’t load more bait until you’ve built the harness.',
        action: null,
        done: (s) => s.milestones.firstCatch !== undefined || s.creatures.length > 0,
      },
      {
        id: 'harness',
        title: 'Place a harness',
        text: 'Put a harness on a coal seam. A creature in it does the work.',
        action: { type: 'pickHarness', label: 'Pick harness', planet: 'ember' },
        done: (s) => allBuildings(s).some((b) => b.kind === 'harness'),
      },
      {
        id: 'rig',
        title: 'Rig a creature',
        text: 'Open the Pen and press Rig on your mole. The shortcut selects a harness for you. A coal mole on a coal seam feeds itself.',
        action: { type: 'openRig', label: 'Open Pen', planet: 'ember' },
        done: (s) => s.creatures.some((c) => c.rig !== null),
      },
      {
        id: 'intake',
        title: 'Place an Intake',
        text: 'Pick Intake in the Build tab and place it a few tiles from the harness. Whatever reaches it goes into your stock.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => has(s, 'firstLine') || allBuildings(s).some((b) => b.kind === 'intake'),
      },
      {
        id: 'line',
        title: 'Belt it in',
        text: 'Drag belts from the harness front (its arrow) into the Intake. The first coal that arrives finishes this chapter.',
        action: null,
        done: (s) => has(s, 'firstLine'),
      },
    ],
  },
  {
    id: 'ingots',
    name: 'Ingots',
    steps: [
      {
        id: 'ore',
        title: 'Mine ore',
        text: 'Catch a mole with coal bait and keep it in the Pen to collect ore.',
        action: null,
        done: (s) => riggedOn(s, 'ore') || has(s, ...PAST_INGOT),
      },
      {
        id: 'beetle',
        title: 'Catch a beetle',
        text: 'Set ore as bait in a trap. Furnace beetles come to ore, and they are your smelters and fuel makers.',
        action: { type: 'selectTrap', label: 'Select trap', planet: 'ember' },
        done: (s) => s.creatures.some((c) => c.species === 'beetle') || has(s, ...PAST_INGOT),
      },
      {
        id: 'smelt',
        title: 'Smelt ingots',
        text: 'Rig a furnace beetle on plain ground and set Smelt. Smelt uses ore; coal feeds the beetle. Ore in the back and coal in a side is a suggested arrangement. Belt the ingots into an Intake.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => has(s, ...PAST_INGOT),
      },
    ],
  },
  {
    id: 'ship',
    name: 'Ship',
    steps: [
      {
        id: 'fuel',
        title: 'Make fuel',
        text: 'The ship burns 4 fuel each time it leaves Ember. Rig a furnace beetle and set its recipe to Render. Belt 6 coal in; 1 fuel comes out the spout. Send that fuel into an Intake.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => {
          if (has(s, 'firstFuel') || launched(s)) return true
          const item = DEFS.tuning.ship.fuelItem
          const held = (s.planets.ember.stock[item] ?? 0) + (s.ship.cargo[item] ?? 0)
          return held >= fuelNeeded(s, 'ember', DEFS)
        },
      },
      {
        id: 'repair',
        title: 'Repair the ship',
        text: 'Gather what the repair needs (40 ingots and 20 coal), then repair the ship in the Ship tab. It flies its route by itself.',
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) => s.ship.repaired || has(s, 'shipRepaired'),
      },
      {
        id: 'launch',
        title: 'Launch',
        text: 'Assessors\' notice: the vessel may depart once it is fuelled. Its first landing on Mire opens the account, and the shield drains until the tithe is paid.',
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) => launched(s),
      },
    ],
  },
  {
    id: 'mire',
    name: 'Mire',
    steps: [
      {
        id: 'land',
        title: 'Land on Mire',
        text: 'Mire opens when the ship lands. Its harnesses cost shipped ingots, so check the manifest sends some.',
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) => s.planets.mire.unlocked || onMire(s) || has(s, ...PAST_GRUB) || sealed(s),
      },
      {
        id: 'grub',
        title: 'Rig a grub',
        text: 'Catch a grub with shipped coal as bait, then rig it in a harness on a spore bed. It feeds itself on spores.',
        action: { type: 'pickHarness', label: 'Pick harness', planet: 'mire' },
        done: (s) => s.creatures.some((c) => c.species === 'grub' && c.rig !== null) || has(s, ...PAST_GRUB) || sealed(s),
      },
      {
        id: 'weave',
        title: 'Weave cloth',
        text: 'Rig a moth, set its recipe to Weave, and belt spores into it. Belt the cloth into an Intake on Mire.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'mire' },
        done: (s) => has(s, 'firstCloth', 'firstSeal') || sealed(s),
      },
      {
        id: 'home',
        title: 'Ship cloth home',
        text: 'Set cloth in the ship manifest for the trip Mire to Ember. Stamp needs it on Ember.',
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) =>
          (s.planets.ember.stock.cloth ?? 0) > 0 ||
          sealed(s) ||
          s.planets.ember.buildings.some((b) => b.kind === 'harness' && b.recipe === 'stamp'),
      },
    ],
  },
  {
    id: 'seal',
    name: 'Seal',
    steps: [
      {
        id: 'stamp',
        title: 'Stamp a seal',
        text: 'Rig a furnace beetle on Ember and set its recipe to Stamp. Belt in 3 ingot and 1 cloth for each seal.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) =>
          sealed(s) ||
          (s.planets.ember.stock.seal ?? 0) > 0 ||
          s.planets.ember.buildings.some((b) => b.kind === 'harness' && b.recipe === 'stamp' && b.creatureId !== null),
      },
      {
        id: 'altar',
        title: 'Pay the tithe',
        text: 'Ledger entry: the first seal is owed to the Assessors. Place the Altar on Ember and belt seals into it.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => sealed(s),
      },
    ],
  },
  {
    id: 'censer',
    name: 'Censer',
    // Also shown once tier 3 is open, so a later chapter never appears without this one (step indices).
    when: (s) => s.flags.tier1Complete || tier3Open(s),
    steps: [
      {
        id: 'cure',
        title: 'Cure resin',
        text: `Rig a moth on Mire and set its recipe to Cure. Belt in ${DEFS.recipes.cure?.inputs.spores} spores for each resin, then belt the resin into an Intake. A stock limit on the cloth Intake stops Weave from using every spore.`,
        action: { type: 'openBuild', label: 'Open Build', planet: 'mire' },
        done: (s) => has(s, 'firstResin') || (s.planets.mire.stock.resin ?? 0) > 0 || (s.ship.cargo.resin ?? 0) > 0 || resinOnEmber(s),
      },
      {
        id: 'resinHome',
        title: 'Ship resin home',
        text: 'In the Mire manifest, try cloth 20 and resin 20. The default 40 cloth can fill the hold before any resin loads.',
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) => resinOnEmber(s),
      },
      {
        id: 'cast',
        title: 'Cast a censer',
        text: `Rig a furnace beetle on Ember and set its recipe to Cast. Belt in ${DEFS.recipes.cast?.inputs.seal} seal, ${DEFS.recipes.cast?.inputs.resin} resin and ${DEFS.recipes.cast?.inputs.coal} coal for each censer.`,
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => casting(s),
      },
      {
        id: 'offer',
        title: 'Offer it',
        text: 'Ledger entry: censers are owed to the Assessors. Belt a censer into the Altar on Ember.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => offered(s),
      },
    ],
  },
  {
    id: 'reliquary',
    name: 'Reliquary',
    when: tier3Open,
    steps: [
      {
        id: 'route',
        title: 'Set the loop route',
        text: `In the Ship tab, choose the loop through Rime; it burns ${DEFS.tuning.ship.longRouteFuel} fuel. For the Mire manifest, try cloth 40, resin 15 and spores 5.`,
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) => s.ship.route === 'long' || onRime(s),
      },
      {
        id: 'rimeLand',
        title: 'Land on Rime',
        text: `The ship calls at Rime after Mire. Harnesses there cost ${DEFS.buildings.harness?.cost.rime.cloth} cloth, so keep cloth in the Mire manifest.`,
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) => onRime(s),
      },
      {
        id: 'snail',
        title: 'Rig a snail',
        text: 'Catch a Salt snail with shipped spores as bait, then rig it in a harness on a salt pan. It feeds itself on salt.',
        action: { type: 'pickHarness', label: 'Pick harness', planet: 'rime' },
        done: (s) => snailRigged(s),
      },
      {
        id: 'wrap',
        title: 'Wrap a shroud',
        text: `Rig a Pall spider (salt bait) and set Wrap. Belt in ${DEFS.recipes.wrap?.inputs.salt} salt and ${DEFS.recipes.wrap?.inputs.cloth} cloth for each shroud, then belt it into an Intake.`,
        action: { type: 'openBuild', label: 'Open Build', planet: 'rime' },
        done: (s) => wrapped(s),
      },
      {
        id: 'shroudHome',
        title: 'Ship it home',
        text: 'Check that shroud is in the Rime manifest. The loop carries it on to Ember.',
        action: { type: 'openShip', label: 'Open Ship' },
        done: (s) => shroudOnEmber(s),
      },
      {
        id: 'enshrine',
        title: 'Enshrine',
        text: 'Rig a furnace beetle on Ember and set Enshrine: 1 censer and 1 shroud. Censers must be in stock, so send them to an Intake, not the Altar. Ember needs more pen slots.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => enshrining(s),
      },
      {
        id: 'offerReliquary',
        title: 'Offer it',
        text: 'Ledger entry: reliquaries are owed to the Assessors. Belt a reliquary into the Altar on Ember.',
        action: { type: 'openBuild', label: 'Open Build', planet: 'ember' },
        done: (s) => reliquaryOffered(s),
      },
    ],
  },
]

/** Optional breeding line (GAME_DESIGN 14b): never gates a step, not counted in progress. */
export const SIDE_STEPS: readonly SideStep[] = [
  {
    id: 'retire',
    title: 'Retire a weak creature',
    text: 'Retire a weak creature from the Pen tab for essence.',
    action: { type: 'openPen', label: 'Open Pen' },
    done: (s) => s.essence > 0 || has(s, 'firstBreed'),
  },
  {
    id: 'breed',
    title: 'Breed two of a kind',
    text: 'Breed two unrigged creatures of the same species. You need a free pen slot and the essence, then watch the egg.',
    action: { type: 'openPen', label: 'Open Pen' },
    done: (s) => has(s, 'firstBreed'),
  },
]

/** Flat step list, each with the index of its chapter. */
export const TUTORIAL_STEPS: readonly TutorialStep[] = TUTORIAL_CHAPTERS.flatMap((c) => c.steps)

export type TutorialRow = { id: TutorialId; title: string; done: boolean; chapter: number }

export type ChapterView = {
  /** 1-based chapter number and count. */
  number: number
  count: number
  name: string
  /** 1-based step number inside the chapter, and its length. */
  step: number
  stepCount: number
  /** Done flags of this chapter's steps, for the pips. */
  pips: boolean[]
}

export type TutorialView = {
  steps: TutorialRow[]
  /** Index of the first step not done, or null when all are done. */
  current: number | null
  doneCount: number
  total: number
  chapter: ChapterView | null
  /** The optional line to show beside the main step, or null. Never counted in the totals. */
  side: SideStep | null
}

export function tutorialView(
  state: GameState,
  chapters: readonly TutorialChapter[] = TUTORIAL_CHAPTERS,
  sideSteps: readonly SideStep[] = SIDE_STEPS,
): TutorialView {
  const shown = chapters.filter((c) => c.when?.(state) ?? true)
  const rows: TutorialRow[] = shown.flatMap((c, ci) => c.steps.map((s) => ({ id: s.id, title: s.title, done: s.done(state), chapter: ci })))
  const first = rows.findIndex((r) => !r.done)
  const cur = first === -1 ? null : first
  let chapter: ChapterView | null = null
  let side: SideStep | null = null
  const row = cur === null ? undefined : rows[cur]
  if (cur !== null && row !== undefined) {
    const inChapter = rows.filter((r) => r.chapter === row.chapter)
    chapter = {
      number: row.chapter + 1,
      count: shown.length,
      name: shown[row.chapter]?.name ?? '',
      step: inChapter.findIndex((r) => r === row) + 1,
      stepCount: inChapter.length,
      pips: inChapter.map((r) => r.done),
    }
    // Breeding is offered once ingots exist, beside chapters 2 to 4 (indices 1 to 3).
    if (row.chapter >= 1 && row.chapter <= 3 && has(state, ...PAST_INGOT)) side = sideSteps.find((s) => !s.done(state)) ?? null
  }
  return { steps: rows, current: cur, doneCount: rows.filter((r) => r.done).length, total: rows.length, chapter, side }
}

/** Whether the hint bar shows: hints are on and a step is left. */
export function hintsVisible(view: TutorialView, hintsOff: boolean): boolean {
  return !hintsOff && view.current !== null
}

/** Steps and chapters that turned done between two views (for debug lines); pure. */
export function newlyDone(prev: TutorialView, next: TutorialView): { steps: TutorialId[]; chapters: string[] } {
  const was = new Set(prev.steps.filter((r) => r.done).map((r) => r.id))
  const fresh = next.steps.filter((r) => r.done && !was.has(r.id))
  const chapters: string[] = []
  for (const r of fresh) {
    const mates = next.steps.filter((o) => o.chapter === r.chapter)
    const name = TUTORIAL_CHAPTERS[r.chapter]?.name ?? ''
    if (mates.every((o) => o.done) && !chapters.includes(name)) chapters.push(name)
  }
  return { steps: fresh.map((r) => r.id), chapters }
}
