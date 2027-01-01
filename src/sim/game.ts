// createGame: builds the starting state (plan Step 2). Shield 100 points, essence 0, ship
// unrepaired and docked at Ember with the D5 manifest, tribute tier 1, empty events and
// milestones. Pure: same defs and seed give the same state; defs are never mutated or shared.

import { SHIELD_UNITS_PER_POINT } from './constants.ts'
import { createRng } from './rng.ts'
import { PLANET_IDS } from './types.ts'
import type { Defs, GameState, PlanetDef, PlanetId, PlanetState } from './types.ts'

function newPlanet(def: PlanetDef, firstId: number): { planet: PlanetState; nextId: number } {
  const tiles = new Array<number | null>(def.width * def.height).fill(null)
  const buildings: PlanetState['buildings'] = []
  let nextId = firstId
  for (const t of def.trapTiles ?? []) {
    buildings.push({
      id: nextId,
      kind: 'trap',
      x: t.x,
      y: t.y,
      dir: 1,
      status: 'idle',
      bait: null,
      buffer: 0,
      progress: 0,
      armed: false,
    })
    tiles[t.y * def.width + t.x] = nextId
    nextId += 1
  }
  const planet: PlanetState = {
    id: def.id,
    unlocked: def.startsUnlocked,
    size: { width: def.width, height: def.height },
    tiles,
    deposits: def.deposits.map((d) => ({ ...d })),
    buildings,
    stock: { ...def.startStock },
    slots: def.slots,
    slotBuys: 0,
    trough: 0,
    eggs: [],
    made: {},
    used: {},
    flow: [],
  }
  return { planet, nextId }
}

function copyManifest(
  manifest: Record<PlanetId, Record<string, number>>,
): Record<PlanetId, Record<string, number>> {
  return Object.fromEntries(PLANET_IDS.map((id) => [id, { ...manifest[id] }])) as Record<PlanetId, Record<string, number>>
}

export function createGame(defs: Defs, seed: string): GameState {
  const planets = {} as Record<PlanetId, PlanetState>
  let nextId = 1
  for (const id of PLANET_IDS) {
    const made = newPlanet(defs.planets[id], nextId)
    planets[id] = made.planet
    nextId = made.nextId
  }
  return {
    version: 6,
    seed,
    rng: createRng(seed),
    tick: 0,
    nextId,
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
      route: 'short',
    },
    shield: { units: defs.tuning.shield.startPoints * SHIELD_UNITS_PER_POINT, lockdown: false, cutTimer: 0 },
    tribute: { tier: 1, given: {} },
    flags: { landedOnMire: false, tier1Complete: false, receiptSeen: 0 },
    milestones: {},
    events: [],
  }
}
