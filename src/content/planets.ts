// Planets (GAME_DESIGN 8.1 grid 12 x 8, 5.4 slots, 6 traps, 9 start kit, 15 D8 and D10 deposits).

import type { PlanetDef, PlanetId } from '../sim/types.ts'

export const PLANETS: Record<PlanetId, PlanetDef> = {
  ember: {
    id: 'ember',
    name: 'Ember',
    width: 12,
    height: 8,
    deposits: [
      { x: 1, y: 1, item: 'coal' },
      { x: 1, y: 2, item: 'coal' },
      { x: 1, y: 3, item: 'coal' },
      { x: 1, y: 5, item: 'ore' },
      { x: 1, y: 6, item: 'ore' },
    ],
    slots: 8,
    freeTraps: 2,
    trapTiles: [
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ],
    startStock: { coal: 12, ore: 6 },
    startsUnlocked: true,
  },
  mire: {
    id: 'mire',
    name: 'Mire',
    width: 12,
    height: 8,
    deposits: [
      { x: 1, y: 1, item: 'spores' },
      { x: 1, y: 2, item: 'spores' },
      { x: 1, y: 5, item: 'spores' },
      { x: 1, y: 6, item: 'spores' },
    ],
    slots: 6,
    freeTraps: 1,
    trapTiles: [{ x: 2, y: 0 }],
    startStock: {},
    startsUnlocked: false,
  },
}
