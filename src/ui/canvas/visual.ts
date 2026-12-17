// Pure visual rules for the canvas (UI_DESIGN section 3): how many feed arcs are lit, how a
// hunger state looks, where the belt ribs are, and when the cached structure layer is stale.
// No DOM, no canvas: unit-tested in visual.test.ts.

import { hungerState } from '../../sim/creatures.ts'
import type { HungerState } from '../../sim/creatures.ts'
import { FEED_UNITS_PER_ITEM } from '../../sim/constants.ts'
import type { Building, Defs, ItemId, PlanetState, Trap } from '../../sim/types.ts'

/** Feed ring arcs. */
export const FEED_SEGMENTS = 4
/** Chevron ribs per belt tile. */
export const RIBS_PER_TILE = 3

/** Lit feed arcs (UI_DESIGN 3): ceil of diet items held, 0..4, so an arc stays lit until its item is fully eaten. */
export function feedSegments(feed: number, _defs?: Defs): number {
  if (!(feed > 0)) return 0
  return Math.min(FEED_SEGMENTS, Math.ceil(feed / FEED_UNITS_PER_ITEM))
}

export type HungerVisual = {
  state: HungerState
  /** Glow sprite alpha and radius (in tiles); alpha 0 means no glow. */
  glowAlpha: number
  glowRadius: number
  /** Breathe amplitude (fraction of the radius) and whether the dim is irregular. */
  breathe: number
  irregular: boolean
  /** Dormant bodies are drawn as an outline only, curled up. */
  hollow: boolean
  /** Share of the working animation speed (the sim's own work rate is separate). */
  animRate: number
  /** Status badge to show when nothing worse (blocked, no recipe) is on the harness. */
  badge: 'hungry' | 'dormant' | null
}

export function hungerVisual(state: HungerState): HungerVisual {
  switch (state) {
    case 'wellFed':
      return { state, glowAlpha: 0.55, glowRadius: 0.55, breathe: 0.03, irregular: false, hollow: false, animRate: 1, badge: null }
    case 'hungry':
      return { state, glowAlpha: 0.2, glowRadius: 0.4, breathe: 0, irregular: true, hollow: false, animRate: 0.5, badge: 'hungry' }
    case 'dormant':
      return { state, glowAlpha: 0, glowRadius: 0, breathe: 0, irregular: false, hollow: true, animRate: 0, badge: 'dormant' }
  }
}

export function hungerVisualFor(feed: number, defs: Defs): HungerVisual {
  return hungerVisual(hungerState(feed, defs))
}

/**
 * Rib offset along a belt, in ribs (0 up to but not including 1). `flowMs` is a clock that
 * only advances while the game runs (already scaled by game speed); `periodMs` is the time
 * one belt step takes. Stalled belts and a stopped clock give 0, so ribs keep their resting
 * positions (chevrons still show the direction).
 */
export function beltPhase(flowMs: number, periodMs: number, stalled: boolean): number {
  if (stalled || !(flowMs > 0) || !(periodMs > 0)) return 0
  // Items move half a tile per step; a rib spacing is 1 / RIBS_PER_TILE of a tile.
  const ribsPerMs = (0.5 * RIBS_PER_TILE) / periodMs
  const v = (flowMs * ribsPerMs) % 1
  return v < 0 ? v + 1 : v
}

/**
 * How a trap building looks (shape-coded, never colour alone). `ring`: dashed = no bait chosen,
 * track = bait chosen but not armed yet, arc = armed (the arc length is `progress`, a full arc with
 * the pen-full badge when the catch is held). `pips` is the buffer capacity, `filled` the bait held.
 * Reads the building's own `status` (written by the sim each tick: idle / empty / ok / blocked).
 */
export type TrapLook = {
  ring: 'dashed' | 'track' | 'arc'
  progress: number
  pips: number
  filled: number
  badge: 'needsBait' | 'penFull' | null
  bait: ItemId | null
}

export function trapLook(b: Trap, cfg: { catchTicks: number; bufferCap: number }): TrapLook {
  const pips = Math.max(0, Math.floor(cfg.bufferCap))
  const filled = Math.max(0, Math.min(pips, Math.floor(b.buffer)))
  const base = { pips, filled, bait: b.bait }
  if (b.bait === null || b.status === 'idle') return { ...base, ring: 'dashed', progress: 0, badge: null }
  if (b.status === 'empty' || !b.armed) return { ...base, ring: 'track', progress: 0, badge: 'needsBait' }
  const progress = b.status === 'blocked' ? 1 : Math.max(0, Math.min(1, b.progress / cfg.catchTicks))
  return { ...base, ring: 'arc', progress, badge: b.status === 'blocked' ? 'penFull' : null }
}

function sigOf(b: Building): string {
  const tier = b.kind === 'harness' ? b.tier : ''
  const creature = b.kind === 'harness' ? (b.creatureId ?? '') : ''
  const filter = b.kind === 'filter' ? (b.filterItem ?? '') : ''
  const item = b.kind === 'dispenser' ? (b.item ?? '') : ''
  const side2 = b.kind === 'harness' ? (b.side2 ? 1 : 0) : ''
  return `${b.kind},${b.x},${b.y},${b.dir},${tier},${creature},${filter},${item},${side2}`
}

/**
 * Key of everything the cached structure layer draws. Changes when a building is added,
 * removed, rotated or configured; never changes as items move or statuses flip.
 */
export function structureSignature(planet: Pick<PlanetState, 'id' | 'buildings'>): string {
  let out = planet.id
  for (const b of planet.buildings) out += `;${sigOf(b)}`
  return out
}
