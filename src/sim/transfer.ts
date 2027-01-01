// Item hand-over between buildings (plan Step 4).
// `tryInsert(state, planet, building, item, fromDir)` puts `item` into `building` if it
// accepts it and returns true; otherwise it changes nothing and returns false. `fromDir` is
// the direction from the receiving building towards the sender. Rules so far:
//   belt: accepts into slot 0 from its back, left or right, only if slot 0 is empty.
//         Never from its front.
//   burrow (mouth): accepts into slot 0 from its back only, if empty. burrowExit refuses everything; only
//         its mouth fills it (tick.ts).
//   intake, altar: see depot.ts (never from the front).
//   splitter, merger, filter: see logistics.ts (acceptRouting).
//   harness: see harness.ts (acceptHarness). Dispenser refuses everything.
//   trap: see traps.ts (acceptTrap), any side.

import { acceptAltar, acceptIntake } from './depot.ts'
import { acceptHarness } from './harness.ts'
import { acceptRouting } from './logistics.ts'
import { acceptTrap } from './traps.ts'
import type { Building, Defs, Dir, GameState, Item, PlanetState } from './types.ts'

export function opposite(dir: Dir): Dir {
  return ((dir + 2) % 4) as Dir
}

export function tryInsert(
  state: GameState,
  defs: Defs,
  planet: PlanetState,
  building: Building,
  item: Item,
  fromDir: Dir,
): boolean {
  switch (building.kind) {
    case 'belt': {
      if (fromDir === building.dir) return false
      if (building.slots[0] !== null) return false
      building.slots[0] = item
      return true
    }
    case 'burrow': {
      if (fromDir !== opposite(building.dir) || building.slots[0] !== null) return false
      building.slots[0] = item
      return true
    }
    case 'intake':
      return acceptIntake(state, planet, building, item, fromDir)
    case 'altar':
      return acceptAltar(state, defs, planet, building, item, fromDir)
    case 'splitter':
    case 'merger':
    case 'filter':
      return acceptRouting(state, planet, building, item, fromDir)
    case 'harness':
      return acceptHarness(state, defs, building, item, fromDir)
    case 'trap':
      return acceptTrap(defs, building, item)
    default:
      return false
  }
}
