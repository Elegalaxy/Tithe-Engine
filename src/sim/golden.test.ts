// Golden determinism test (plan Step 5): a fixed command script on an inline Defs fixture
// (sim tests may not import content) must always end in the same stateHash.
//
// CHANGING THIS HASH IS A DELIBERATE ACT. It changes whenever tick order, RNG draw order,
// building behaviour, the state shape or the numbers in the fixture below change. The real
// content numbers (src/content) do not feed this fixture, so a content-only retune does not
// move it; a tick-order or RNG-order change does. Update the constant only on purpose, and
// say so in the commit message.

import { describe, expect, it } from 'vitest'
import { applyCommand } from './commands.ts'
import { createGame } from './game.ts'
import { stateHash } from './hash.ts'
import { runTicks } from './tick.ts'
import type { BuildingKind, Command, Defs, Dir, GameState } from './types.ts'

const FREE = { ember: {}, mire: {}, rime: {} }
const KINDS: BuildingKind[] = ['belt', 'splitter', 'merger', 'filter', 'intake', 'dispenser', 'altar', 'harness']
const N: Dir = 0
const E: Dir = 1
const S: Dir = 2

const DEFS: Defs = {
  buildings: Object.fromEntries(KINDS.map((kind) => [kind, { kind, name: kind, cost: FREE }])) as Defs['buildings'],
  items: {
    coal: { id: 'coal', name: 'Coal' },
    ore: { id: 'ore', name: 'Ore' },
    seal: { id: 'seal', name: 'Seal', tributeTier: 1 },
  },
  itemOrder: ['coal', 'ore', 'seal'],
  species: {},
  recipes: {},
  harvestTicks: 60,
  planets: {
    ember: {
      id: 'ember',
      name: 'Ember',
      width: 12,
      height: 8,
      deposits: [],
      slots: 8,
      freeTraps: 2,
      trapTiles: [
        { x: 2, y: 0 },
        { x: 3, y: 0 },
      ],
      startStock: { coal: 30, ore: 30, seal: 4 },
      startsUnlocked: true,
    },
    rime: { id: 'rime', name: 'Rime', width: 12, height: 8, deposits: [], slots: 4, freeTraps: 0, startStock: {}, startsUnlocked: false },
    mire: {
      id: 'mire',
      name: 'Mire',
      width: 12,
      height: 8,
      deposits: [],
      slots: 6,
      freeTraps: 1,
      trapTiles: [{ x: 2, y: 0 }],
      startStock: {},
      startsUnlocked: false,
    },
  },
  tuning: {
    logistics: { beltCapacity: 2, beltStepTicks: 3, dispenserIntervalTicks: 3 },
    ship: { defaultManifest: { ember: {}, mire: {}, rime: {} } },
    shield: { startPoints: 100 },
  } as unknown as Defs['tuning'],
}

const put = (kind: BuildingKind, x: number, y: number, dir: Dir = E): Command => ({
  type: 'place',
  planet: 'ember',
  kind,
  x,
  y,
  dir,
})

/** Routing script: two dispensers -> merger -> filter(ore) -> splitter -> merger -> intakes; seals to an altar. */
const SCRIPT: Command[] = [
  put('dispenser', 3, 2, S),
  { type: 'configure', planet: 'ember', x: 3, y: 2, item: 'ore' },
  put('dispenser', 3, 4, N),
  { type: 'configure', planet: 'ember', x: 3, y: 4, item: 'coal' },
  put('merger', 3, 3),
  put('belt', 4, 3),
  put('belt', 5, 3),
  put('filter', 6, 3),
  { type: 'configure', planet: 'ember', x: 6, y: 3, filterItem: 'ore' },
  put('belt', 6, 2, N),
  put('intake', 6, 1, N),
  put('splitter', 7, 3),
  put('belt', 7, 2),
  put('belt', 8, 2, S),
  put('belt', 8, 3, S),
  put('belt', 7, 4),
  put('merger', 8, 4),
  put('intake', 9, 4),
  put('dispenser', 0, 6),
  { type: 'configure', planet: 'ember', x: 0, y: 6, item: 'seal' },
  put('belt', 1, 6),
  put('altar', 2, 6),
  // A rejected command must not disturb the run.
  put('belt', 99, 99),
]

function run(): GameState {
  let s = createGame(DEFS, 'golden')
  for (const c of SCRIPT) s = applyCommand(s, DEFS, c).state
  s = runTicks(s, DEFS, 1500)
  // Mid-run edit: retarget the filter from ore to coal.
  s = applyCommand(s, DEFS, { type: 'configure', planet: 'ember', x: 6, y: 3, filterItem: 'coal' }).state
  s = runTicks(s, DEFS, 1500)
  return s
}

/** Hash of the run at tick 3000. Update only on purpose (see the file header). */
const GOLDEN_HASH = '1fa4436dfc997f3d'

describe('golden determinism', () => {
  it('fixed script ends in the golden stateHash', () => {
    const s = run()
    expect(s.tick).toBe(3000)
    expect(stateHash(s)).toBe(GOLDEN_HASH)
  })

  it('a second run gives the same hash', () => {
    expect(stateHash(run())).toBe(stateHash(run()))
  })
})
