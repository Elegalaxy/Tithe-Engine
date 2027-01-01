// Building definitions (plan Step 3, GAME_DESIGN 8 and 15 D3). Only the harness costs anything;
// its costs live in tuning.ts (single source) and are referenced here, not duplicated.

import type { BuildingDef, BuildingKind } from '../sim/types.ts'
import { TUNING } from './tuning.ts'

const FREE = { ember: {}, mire: {}, rime: {} }

export const BUILDINGS: Record<BuildingKind, BuildingDef> = {
  belt: { kind: 'belt', name: 'Belt', cost: FREE },
  burrow: { kind: 'burrow', name: 'Burrow', cost: FREE },
  burrowExit: { kind: 'burrowExit', name: 'Burrow exit', cost: FREE },
  splitter: { kind: 'splitter', name: 'Splitter', cost: FREE },
  merger: { kind: 'merger', name: 'Merger', cost: FREE },
  filter: { kind: 'filter', name: 'Filter', cost: FREE },
  intake: { kind: 'intake', name: 'Intake', cost: FREE },
  dispenser: { kind: 'dispenser', name: 'Dispenser', cost: FREE },
  altar: { kind: 'altar', name: 'Altar', cost: FREE, planets: ['ember'] },
  trap: {
    kind: 'trap',
    name: 'Trap',
    cost: {
      ember: { ...TUNING.trap.extraTrapCost },
      mire: { ...TUNING.trap.extraTrapCost },
      rime: { ...(TUNING.trap.extraTrapCostOn?.rime ?? TUNING.trap.extraTrapCost) },
    },
  },
  harness: {
    kind: 'harness',
    name: 'Harness',
    cost: {
      ember: { ...TUNING.harness.buildCost.ember },
      mire: { ...TUNING.harness.buildCost.mire },
      rime: { ...TUNING.harness.buildCost.rime },
    },
  },
}
