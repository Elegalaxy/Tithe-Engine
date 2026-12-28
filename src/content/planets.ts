// Planets (GAME_DESIGN 8.1 grid 12 x 8, 12 x 12 after tribute tier 2, 5.4 slots, 6 traps, 9 start kit, 15 D8 and D10 deposits).

import type { PlanetDef, PlanetId } from '../sim/types.ts'
import { TIER3_UNLOCK } from './release.ts'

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
    expansion: {
      width: 12,
      height: 12,
      deposits: [
        { x: 1, y: 9, item: 'coal' },
        { x: 1, y: 10, item: 'ore' },
      ],
    },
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
    freeTraps: 2,
    trapTiles: [
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ],
    startStock: { spores: 6 },
    startsUnlocked: false,
    expansion: {
      width: 12,
      height: 12,
      deposits: [
        { x: 1, y: 9, item: 'spores' },
        { x: 1, y: 10, item: 'spores' },
      ],
    },
  },
  // Do not change this layout: the v3 -> v4 save migration (persist/save.ts) holds a frozen copy of it.
  rime: {
    id: 'rime',
    name: 'Rime',
    width: 12,
    height: 12,
    deposits: [
      { x: 1, y: 1, item: 'salt' },
      { x: 1, y: 2, item: 'salt' },
      { x: 1, y: 5, item: 'salt' },
      { x: 1, y: 6, item: 'salt' },
      { x: 1, y: 9, item: 'salt' },
      { x: 1, y: 10, item: 'salt' },
    ],
    slots: 6,
    freeTraps: 1,
    trapTiles: [{ x: 2, y: 0 }],
    startStock: {},
    startsUnlocked: false,
    unlockTier: TIER3_UNLOCK,
  },
}
