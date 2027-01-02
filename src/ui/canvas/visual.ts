// Pure visual rules for the canvas (UI_DESIGN section 3): how many feed arcs are lit, how a
// hunger state looks, where the belt ribs are, when a belt curves, which ports a placement
// ghost marks, and when the cached structure layer is stale. No DOM, no canvas: unit-tested
// in visual.test.ts.

import { hungerState } from '../../sim/creatures.ts'
import type { HungerState } from '../../sim/creatures.ts'
import { FEED_UNITS_PER_ITEM } from '../../sim/constants.ts'
import { depositAt } from '../../sim/grid.ts'
import { activeRecipe, side2Dir } from '../../sim/harness.ts'
import { leftOf, rightOf } from '../../sim/logistics.ts'
import type { Building, BuildingKind, Creature, Defs, Dir, ItemId, PlanetState, Trap } from '../../sim/types.ts'

const DX = [0, 1, 0, -1] as const
const DY = [-1, 0, 1, 0] as const

/** Feed ring arcs. */
export const FEED_SEGMENTS = 4
/** Chevron ribs per belt tile. */
export const RIBS_PER_TILE = 3

function opposite(dir: Dir): Dir {
  return ((dir + 2) % 4) as Dir
}

/** True when `b` can push an item out in direction `out`. */
export function outputsToward(b: Building, out: Dir): boolean {
  switch (b.kind) {
    case 'belt':
    case 'burrowExit':
    case 'merger':
    case 'dispenser':
      return b.dir === out
    case 'harness':
      return b.dir === out || (b.side2 && side2Dir(b.dir) === out)
    case 'splitter':
      return leftOf(b.dir) === out || rightOf(b.dir) === out
    case 'filter':
      return b.dir === out || leftOf(b.dir) === out
    default:
      return false
  }
}

/**
 * -1 / +1 when this belt turns a corner (fed only from its left / right), else 0.
 * A feeder is any neighbour that outputs into this tile: a belt, or a node such as a
 * splitter side, filter left, merger front, harness spout or dispenser.
 */
export function beltBend(at: (x: number, y: number) => Building | undefined, x: number, y: number, dir: Dir): -1 | 0 | 1 {
  const feeds = (side: Dir): boolean => {
    const nb = at(x + DX[side], y + DY[side])
    return nb !== undefined && outputsToward(nb, opposite(side))
  }
  if (feeds(((dir + 2) % 4) as Dir)) return 0
  const left = feeds(((dir + 3) % 4) as Dir)
  const right = feeds(((dir + 1) % 4) as Dir)
  if (left === right) return 0
  return left ? -1 : 1
}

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

/** What the "Item marks" view writes on a building: the item it handles, or an Intake's stock limit. */
export type ItemMark = { kind: 'item'; item: ItemId } | { kind: 'limit'; limit: number }

/**
 * A harvester shows its deposit item, a processor its recipe output, a filter its item and an Intake
 * its stock limit. Dispensers and traps already draw their item, so they get no mark.
 */
export function itemMark(planet: PlanetState, b: Building, creature: Creature | undefined, defs: Defs): ItemMark | null {
  const item = (id: ItemId | null | undefined): ItemMark | null => (id === null || id === undefined ? null : { kind: 'item', item: id })
  switch (b.kind) {
    case 'filter':
      return item(b.filterItem)
    case 'intake':
      return b.limit === null ? null : { kind: 'limit', limit: b.limit }
    case 'harness': {
      const species = creature === undefined ? undefined : defs.species[creature.species]
      if (species === undefined) return null
      return item(species.role === 'harvester' ? depositAt(planet, b.x, b.y) : activeRecipe(defs, species, b)?.output)
    }
    default:
      return null
  }
}

/** A disc drawn on a tile, in pixels from the tile's top-left corner. */
export type Disc = { x: number; y: number; r: number }

/** The three corner discs of a tile: status badge top-right, held count bottom-left, item mark bottom-right. */
export function tileDiscs(tile: number): { badge: Disc; count: Disc; mark: Disc } {
  return {
    badge: { x: tile * 0.8, y: tile * 0.2, r: Math.max(6, tile * 0.17) },
    count: { x: tile * 0.2, y: tile * 0.82, r: tile * 0.16 },
    mark: { x: tile * 0.75, y: tile * 0.75, r: Math.max(7, tile * 0.2) },
  }
}

export type GhostPort = { dir: Dir; flow: 'in' | 'out' }

/**
 * Ports a placement ghost marks for a splitter, filter or harness, in world directions.
 * Other kinds already read from their body, so they return none.
 */
export function ghostPorts(kind: BuildingKind, dir: Dir, side2 = false): GhostPort[] {
  const back = opposite(dir)
  switch (kind) {
    case 'splitter':
      return [
        { dir: back, flow: 'in' },
        { dir: leftOf(dir), flow: 'out' },
        { dir: rightOf(dir), flow: 'out' },
      ]
    case 'filter':
      return [
        { dir: back, flow: 'in' },
        { dir, flow: 'out' },
        { dir: leftOf(dir), flow: 'out' },
      ]
    case 'harness':
      return [
        { dir, flow: 'out' },
        { dir: back, flow: 'in' },
        { dir: leftOf(dir), flow: 'in' },
        { dir: rightOf(dir), flow: side2 ? 'out' : 'in' },
      ]
    default:
      return []
  }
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
