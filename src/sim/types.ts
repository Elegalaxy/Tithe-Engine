// Sim types (plan section 5). Everything in GameState is plain JSON data.
// The sim never imports content: definitions arrive as `Defs` (Kitchen Line pattern).

/** Fixed order; only ever append (plan section 4). Changing it changes every hash. */
export const RNG_STREAM_NAMES = ['catch', 'breed', 'yield'] as const
export type RngStreamName = (typeof RNG_STREAM_NAMES)[number]
export type RngStream = { a: number; b: number; c: number; d: number; spare?: number }
export type RngState = Record<RngStreamName, RngStream>
export type Weighted<T> = { value: T; weight: number }

/** Every planet, in tick and save order. */
export const PLANET_IDS = ['ember', 'mire', 'rime'] as const
export type PlanetId = (typeof PLANET_IDS)[number]
/** N E S W. "front" of a building is its dir. */
export type Dir = 0 | 1 | 2 | 3
export type ItemId = string
export type SpeciesId = string
export type RecipeId = string
/** `made` marks an item produced by a harness (harvest or recipe); the `firstLine` milestone keys off it. */
export type Item = { id: number; type: ItemId; made?: true }

// ---------------------------------------------------------------- definitions

export type ItemDef = {
  id: ItemId
  name: string
  /** Altar accepts the item when `tributeTier` is at or below the current tribute tier. */
  tributeTier?: number
  /** The item stays hidden in the UI until the tribute tier reaches this (omitted = 1, always shown). */
  unlockTier?: number
}

export type SpeciesRole = 'harvester' | 'processor'

export type SpeciesDef = {
  id: SpeciesId
  name: string
  planet: PlanetId
  role: SpeciesRole
  diet: ItemId
  bait: ItemId
  /** Feed drain per tick = feedBaseTenths x appetite (plan section 4). */
  feedBaseTenths: number
  /** Processors only: recipes this species can run. */
  recipes: RecipeId[]
  /** Processors only: what `rig` sets when the harness has no recipe this species can run. */
  defaultRecipe?: RecipeId
  /** Harvesters only: items dropped in the pen, alternating in list order (D2). */
  penDrops: ItemId[]
}

export type RecipeDef = {
  id: RecipeId
  name: string
  inputs: Record<ItemId, number>
  output: ItemId
  baseTicks: number
  /** Locked until the tribute tier reaches this (omitted = 1). */
  unlockTier?: number
}

export type DepositDef = { x: number; y: number; item: ItemId }

export type PlanetDef = {
  id: PlanetId
  name: string
  width: number
  height: number
  deposits: DepositDef[]
  slots: number
  freeTraps: number
  /** Start tiles of the free trap buildings (length equals freeTraps). */
  trapTiles?: { x: number; y: number }[]
  startStock: Record<ItemId, number>
  startsUnlocked: boolean
  /** The planet stays hidden until the tribute tier reaches this (omitted = 1, always shown). */
  unlockTier?: number
  /** The larger grid a tier with `expandGrid` opens; `deposits` are only the new ones. */
  expansion?: { width: number; height: number; deposits: DepositDef[] }
}

export type Traits = { speed: number; yield: number; appetite: number }

export type Tuning = {
  /** GAME_DESIGN 5.2 and plan section 4. */
  hunger: {
    feedMaxUnits: number
    wellFedAboveUnits: number
    wellFedPct: number
    hungryPct: number
    /** cycleTicks = round(baseTicks x 10 / (cycleSpeedBase + speed)); GAME_DESIGN 5.1. */
    cycleSpeedBase: number
    /** GAME_DESIGN 5.1: chance of +1 output per cycle is yield x this percent. */
    yieldBonusPctPerPoint: number
  }
  /** GAME_DESIGN 5.1: wild rolls and trait limits. */
  traits: {
    min: number
    max: number
    wildSpeed: [number, number]
    wildYield: [number, number]
    wildAppetite: [number, number]
  }
  /** GAME_DESIGN 5.3 (harness tiers); index 0 = tier 1. */
  harness: {
    outputPct: number[]
    inputBatches: number[]
    /** Build cost per planet (tier 1). */
    buildCost: Record<PlanetId, Record<ItemId, number>>
    /** Upgrades in order: index 0 buys tier 2, index 1 tier 3. Each needs tribute tier `completedTier` complete. */
    upgrades: { cost: Record<ItemId, number>; essence: number; completedTier: number }[]
    /** Plan section 4: output cap of a harvester. */
    harvesterOutputCap: number
  }
  /** GAME_DESIGN 5.4 (pens, trough, essence) and 15 D2, D11. */
  pen: {
    slotBuyAmount: number
    slotBuyCosts: number[]
    troughCap: number
    penDropTicks: number
    /** Coal relief interval (pen.ts stepRelief, GAME_DESIGN D11). Omitted or 0 turns relief off. */
    reliefTicks?: number
    /** Diet items a relief delivers at once (default 1); must cover a harness plus bait so a dispenser cannot eat it all. */
    reliefAmount?: number
    /** Retire essence = speed + yield + (essenceAppetiteBase - appetite). */
    essenceAppetiteBase: number
  }
  /** GAME_DESIGN 6 (catching) and 15 D4. */
  trap: {
    catchTicks: number
    baitCost: number
    extraTrapCost: Record<ItemId, number>
    /** Planets whose extra traps cost something else than `extraTrapCost`. */
    extraTrapCostOn?: Partial<Record<PlanetId, Record<ItemId, number>>>
    /** Bait items a trap building holds at most (TB1). */
    bufferCap: number
  }
  /** GAME_DESIGN 7 (breeding) and 15 D12. */
  breeding: {
    essenceCost: number
    incubationTicks: number
    mutationPct: number
    mutationStep: number
  }
  /** GAME_DESIGN 8.1 and 8.3 (belts and depot tiles). */
  logistics: {
    beltCapacity: number
    beltStepTicks: number
    dispenserIntervalTicks: number
    /** Most hidden tiles between the two ends of a Burrow. */
    burrowMaxHidden: number
  }
  /** GAME_DESIGN 10 (ship and transport) and 15 D5. */
  ship: {
    repairCost: Record<ItemId, number>
    capacity: number
    travelTicks: number
    dockWaitTicks: number
    fuelPerTrip: number
    /** Fuel per round of the loop through Rime. */
    longRouteFuel: number
    fuelItem: ItemId
    /** Default quota per direction, keyed by origin planet. */
    defaultManifest: Record<PlanetId, Record<ItemId, number>>
  }
  /** GAME_DESIGN 11 (shield and Assessors) and 15 D7. */
  shield: {
    enabled: boolean
    startPoints: number
    /** Drain units per tick by tribute tier (2/3 = 1/1.5 points per minute; later tiers use the last entry). */
    drainUnitsPerTick: number[]
    /** Shield points added per seal (tier-1 good). */
    sealShieldPoints: number
    warnAtPoints: number[]
    cutBelowPoints: number
    cutIntervalTicks: number
    cutPercent: number
    lockdownWorkPct: number
    lockdownEndsAtPoints: number
  }
  /** GAME_DESIGN 11 tier table; index 0 = tier 1. */
  tiers: {
    good: ItemId
    needed: number
    shieldPerGood: number
    bonusSlotsPerPlanet: number
    /** Ship hold once this tier is complete (omitted = no change). */
    shipCapacity?: number
    /** Completing this tier grows every planet to its `expansion`. */
    expandGrid?: boolean
    /** Harness tier this completed tier permits (read by the receipt; the gate is `harness.upgrades`). */
    harnessTier?: number
  }[]
  /** GAME_DESIGN 4 and 15 D6, D7, D9 (offline catch-up). */
  offline: {
    capTicks: number
    fullRateTicks: number
    overflowPct: number
    /** Offline shield drain as per-mille of the real drain, by tribute tier (15%, 10%; later tiers use the last). */
    shieldDrainPermille: number[]
    hungryAfterTicks: number
    hungryMeterPct: number
    flowWindowTicks: number
    flowSamples: number
    /** A fall of at most this many items of an ingredient over the window is buffer noise, not a drain. */
    drainSlack: number
    hiddenCatchUpSeconds: number
  }
  /** Plan Step 23 (headless scripted player and journey tiers). */
  harnessTiers: {
    journeySeeds: number
    maxMinutes: number
  }
}

/** Placement data for one building kind (plan Step 3). `cost` is paid from the planet's stock. */
export type BuildingDef = {
  kind: BuildingKind
  name: string
  cost: Record<PlanetId, Record<ItemId, number>>
  /** Only these planets accept it (altar: Ember). Omitted = any planet. */
  planets?: PlanetId[]
}

export type Defs = {
  buildings: Record<BuildingKind, BuildingDef>
  items: Record<ItemId, ItemDef>
  /** Tie order for the Assessors' cut and any fixed item iteration. */
  itemOrder: ItemId[]
  species: Record<SpeciesId, SpeciesDef>
  recipes: Record<RecipeId, RecipeDef>
  /** Base ticks of one harvest cycle (GAME_DESIGN 9: 6 s). */
  harvestTicks: number
  planets: Record<PlanetId, PlanetDef>
  tuning: Tuning
}

// ---------------------------------------------------------------- state

export type BuildingStatus = 'ok' | 'idle' | 'blocked' | 'dormant' | 'noRecipe' | 'empty'

type BuildingBase = {
  id: number
  x: number
  y: number
  dir: Dir
  status: BuildingStatus
}

export type HarnessTier = 1 | 2 | 3

export type Building =
  | (BuildingBase & { kind: 'belt'; slots: (Item | null)[]; stalled: boolean })
  /** The two ends of an underground tunnel (burrow.ts); each moves items like a belt. */
  | (BuildingBase & { kind: 'burrow'; slots: (Item | null)[]; stalled: boolean })
  | (BuildingBase & { kind: 'burrowExit'; slots: (Item | null)[]; stalled: boolean })
  | (BuildingBase & { kind: 'splitter'; buf: Item | null; rr: 0 | 1 })
  | (BuildingBase & { kind: 'merger'; buf: Item | null; rr: 0 | 1 | 2 })
  | (BuildingBase & { kind: 'filter'; filterItem: ItemId | null; buf: Item | null })
  /** `limit` is the stock level at which it stops accepting (null = none). */
  | (BuildingBase & { kind: 'intake'; limit: number | null })
  | (BuildingBase & { kind: 'altar' })
  | (BuildingBase & { kind: 'dispenser'; item: ItemId | null; cooldown: number })
  | (BuildingBase & {
      kind: 'harness'
      tier: HarnessTier
      creatureId: number | null
      recipe: RecipeId | null
      input: Record<ItemId, number>
      output: Item[]
      progress: number
      rr: 0 | 1
      side2: boolean
    })
  | (BuildingBase & { kind: 'trap'; bait: ItemId | null; buffer: number; progress: number; armed: boolean })

export type BuildingKind = Building['kind']

export type Creature = {
  id: number
  species: SpeciesId
  planet: PlanetId
  speed: number
  yield: number
  appetite: number
  /** Feed meter units, 0 .. tuning.hunger.feedMaxUnits. */
  feed: number
  /** Building id of the harness it is rigged into, or null when penned. */
  rig: number | null
  dropProgress: number
  dropIndex: number
}

/** A trap building: holds bait, catches a creature when armed for `catchTicks`. */
export type Trap = Extract<Building, { kind: 'trap' }>

export type Egg = { id: number; species: SpeciesId; traits: Traits; hatchTick: number }

/** `offered` is the cumulative tribute per good (Ember only; `{}` on Mire). */
/** `made` and `used` are the planet's cumulative counters at the sample (see tally.ts). */
export type FlowSample = {
  tick: number
  stock: Record<ItemId, number>
  offered: Record<ItemId, number>
  made: Record<ItemId, number>
  used: Record<ItemId, number>
}

export type PlanetState = {
  id: PlanetId
  unlocked: boolean
  size: { width: number; height: number }
  /** Row-major building ids (y * width + x), null when empty. */
  tiles: (number | null)[]
  deposits: DepositDef[]
  buildings: Building[]
  stock: Record<ItemId, number>
  /** Pen slot capacity (start value plus purchases and tier bonuses). */
  slots: number
  slotBuys: number
  trough: number
  eggs: Egg[]
  /** Cumulative items put into and taken from stock by automation (tally.ts). */
  made: Record<ItemId, number>
  used: Record<ItemId, number>
  flow: FlowSample[]
}

export type ShipLocation = PlanetId | 'toMire' | 'toEmber' | 'toRime'

export type ShipState = {
  repaired: boolean
  at: ShipLocation
  timer: number
  cargo: Record<ItemId, number>
  /** Quota per item loaded when docked at the keyed planet. */
  manifest: Record<PlanetId, Record<ItemId, number>>
  trips: number
  /** 'short' is Ember <-> Mire; 'long' is the loop through Rime. */
  route: 'short' | 'long'
}

export type SimEvent =
  | { type: 'commandRejected'; tick: number; command: string; reason: string }
  | { type: 'slotsBought'; tick: number; planet: PlanetId; slots: number }
  | { type: 'retired'; tick: number; planet: PlanetId; creatureId: number; species: SpeciesId; essence: number }
  | { type: 'intake'; tick: number; planet: PlanetId; item: ItemId }
  | { type: 'dispensed'; tick: number; planet: PlanetId; item: ItemId }
  | { type: 'offered'; tick: number; item: ItemId }
  | { type: 'caught'; tick: number; planet: PlanetId; creatureId: number; species: SpeciesId }
  | { type: 'bred'; tick: number; planet: PlanetId; eggId: number; species: SpeciesId }
  | { type: 'hatched'; tick: number; planet: PlanetId; creatureId: number; species: SpeciesId }
  | { type: 'shipLaunched'; tick: number; from: PlanetId; to: PlanetId }
  | { type: 'shipLanded'; tick: number; at: PlanetId }
  | { type: 'shieldWarning'; tick: number; atPoints: number }
  | { type: 'cut'; tick: number; item: ItemId; qty: number }
  | { type: 'relief'; tick: number; planet: PlanetId; item: ItemId; qty: number }
  | { type: 'lockdown'; tick: number; active: boolean }
  | { type: 'tierComplete'; tick: number; tier: number }
  | { type: 'milestone'; tick: number; id: string }

export type GameState = {
  version: 6
  seed: string
  rng: RngState
  tick: number
  nextId: number
  planets: Record<PlanetId, PlanetState>
  creatures: Creature[]
  /** D1: global counter, not a stock item. */
  essence: number
  ship: ShipState
  shield: { units: number; lockdown: boolean; cutTimer: number }
  /** `given` counts every good accepted at the altar, over the whole game. */
  tribute: { tier: number; given: Record<ItemId, number> }
  /** `receiptSeen` is the highest tier whose end receipt was dismissed. */
  flags: { landedOnMire: boolean; tier1Complete: boolean; receiptSeen: number }
  /** Milestone id -> tick first reached. */
  milestones: Record<string, number>
  events: SimEvent[]
}

// ---------------------------------------------------------------- commands

export type Command =
  | { type: 'place'; planet: PlanetId; kind: BuildingKind; x: number; y: number; dir: Dir }
  | { type: 'remove'; planet: PlanetId; x: number; y: number }
  | { type: 'rotate'; planet: PlanetId; x: number; y: number }
  | {
      type: 'configure'
      planet: PlanetId
      x: number
      y: number
      recipe?: RecipeId | null
      filterItem?: ItemId | null
      item?: ItemId | null
      bait?: ItemId | null
      side2?: boolean
      limit?: number | null
    }
  | { type: 'rig'; creatureId: number; x: number; y: number }
  | { type: 'unrig'; creatureId: number }
  | { type: 'topUp'; creatureId: number }
  | { type: 'retire'; creatureId: number }
  | { type: 'breed'; a: number; b: number }
  | { type: 'loadBait'; planet: PlanetId; x: number; y: number; qty?: number }
  | { type: 'buySlots'; planet: PlanetId }
  | { type: 'repairShip' }
  | { type: 'setManifest'; from: PlanetId; item: ItemId; qty: number }
  | { type: 'upgradeHarness'; planet: PlanetId; x: number; y: number }
  | { type: 'dismissEnd' }
  | { type: 'setRoute'; route: ShipState['route'] }

export type CommandResult =
  | { ok: true }
  | {
      ok: false
      reason: string
      /** The `commandRejected` event; kept out of state.events so a reject leaves stateHash unchanged. */
      event: Extract<SimEvent, { type: 'commandRejected' }>
    }
