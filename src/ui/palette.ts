// Palette order (plan Step 18): the buildings the player can place, in hotkey order
// (1 = belt ... 8 = harness). Kinds the content does not define are skipped, so the
// list keeps working as the sim's building set grows.

import type { BuildingKind, Defs } from '../sim/types.ts'
import type { IconName } from './art/shapes.ts'

export const PALETTE_ORDER: readonly BuildingKind[] = [
  'belt',
  'splitter',
  'merger',
  'filter',
  'intake',
  'dispenser',
  'altar',
  'harness',
]

export function paletteKinds(defs: Defs): BuildingKind[] {
  return PALETTE_ORDER.filter((k) => defs.buildings[k] !== undefined)
}

/** Icon per kind for palette buttons (same shapes the canvas draws in Step 18b-2). */
export const KIND_ICON: Record<string, IconName> = {
  belt: 'belt',
  splitter: 'splitter',
  merger: 'merger',
  filter: 'filter',
  intake: 'intake',
  dispenser: 'dispenser',
  altar: 'altar',
  harness: 'harness',
}
