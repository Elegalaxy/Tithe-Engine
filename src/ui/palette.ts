// Palette order (plan Step 18): the buildings the player can place, in hotkey order
// (1 = belt ... 8 = harness, 9 = trap, 0 = Burrow; the Burrow exit has no entry, the tool chooses it). Kinds the content does not define are skipped, so the
// list keeps working as the sim's building set grows.

import { placeCost, trapCount } from '../sim/grid.ts'
import type { BuildingKind, Defs, GameState, ItemId, PlanetId } from '../sim/types.ts'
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
  'trap',
  'burrow',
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
  trap: 'trap',
  burrow: 'burrow',
  burrowExit: 'burrow',
}

export type PaletteCost = {
  /** What placing costs right now (the sim's `placeCost`: a trap is free while the free allowance lasts). */
  cost: Record<ItemId, number>
  /** "(1 of 2 left)" while a trap is still free, else null. */
  freeNote: string | null
}

/** Cost line data for a palette entry, from the sim's own `placeCost` (never a copy of the price). */
export function paletteCost(state: GameState, defs: Defs, planet: PlanetId, kind: BuildingKind): PaletteCost {
  const cost = placeCost(state, defs, planet, kind)
  let freeNote: string | null = null
  if (kind === 'trap') {
    const free = defs.planets[planet].freeTraps
    const left = free - trapCount(state.planets[planet])
    if (left > 0) freeNote = `(${left} of ${free} left)`
  }
  return { cost, freeNote }
}
