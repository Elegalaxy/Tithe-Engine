// createGame: builds the starting state (plan Step 2). Shield 100 points, essence 0, ship
// unrepaired and docked at Ember with the D5 manifest, tribute tier 1, empty events and
// milestones. Pure: same defs and seed give the same state; defs are never mutated or shared.

import { SHIELD_UNITS_PER_POINT } from './constants.ts'
import { createRng } from './rng.ts'
import type { Defs, GameState, PlanetDef, PlanetId, PlanetState, Trap } from './types.ts'

const PLANET_IDS: PlanetId[] = ['ember', 'mire']

function newPlanet(def: PlanetDef): PlanetState {
  const traps: Trap[] = []
  for (let i = 0; i < def.freeTraps; i += 1) traps.push({ bait: null, progress: 0, armed: false })
  return {
    id: def.id,
    unlocked: def.startsUnlocked,
    size: { width: def.width, height: def.height },
    tiles: new Array<number | null>(def.width * def.height).fill(null),
    deposits: def.deposits.map((d) => ({ ...d })),
    buildings: [],
    stock: { ...def.startStock },
    slots: def.slots,
    slotBuys: 0,
    trough: 0,
    traps,
    eggs: [],
    flow: [],
  }
}

function copyManifest(
  manifest: Record<PlanetId, Record<string, number>>,
): Record<PlanetId, Record<string, number>> {
  return { ember: { ...manifest.ember }, mire: { ...manifest.mire } }
}

export function createGame(defs: Defs, seed: string): GameState {
  const planets = {} as Record<PlanetId, PlanetState>
  for (const id of PLANET_IDS) planets[id] = newPlanet(defs.planets[id])
  return {
    version: 1,
    seed,
    rng: createRng(seed),
    tick: 0,
    nextId: 1,
    planets,
    creatures: [],
    essence: 0,
    ship: {
      repaired: false,
      at: 'ember',
      timer: 0,
      cargo: {},
      manifest: copyManifest(defs.tuning.ship.defaultManifest),
      trips: 0,
    },
    shield: { units: defs.tuning.shield.startPoints * SHIELD_UNITS_PER_POINT, lockdown: false, cutTimer: 0 },
    tribute: { tier: 1, offered: 0, offeredTotal: 0 },
    flags: { landedOnMire: false, tier1Complete: false, endSeen: false },
    milestones: {},
    events: [],
  }
}
