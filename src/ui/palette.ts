// Palette order (plan Step 18): the buildings the player can place, in hotkey order
// (1 = belt ... 8 = harness). Kinds the content does not define are skipped, so the
// list keeps working as the sim's building set grows.

import type { BuildingKind, Defs } from '../sim/types.ts'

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

/** Short glyph per kind for palette buttons (matches the canvas glyphs). */
export const KIND_GLYPH: Record<string, string> = {
  belt: '➡️',
  splitter: '⑂',
  merger: '⑃',
  filter: '▽',
  intake: '⤓',
  dispenser: '⤒',
  altar: '⛩️',
  harness: '⚙️',
}
