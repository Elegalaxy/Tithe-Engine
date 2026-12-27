// Pure input helpers for the grid canvas (plan Step 18): pixel -> tile, the belt drag path,
// and the overlay (ghost, drag preview, selection, hover, keyboard cursor) that draw.ts paints
// each frame. Validity always comes from the sim (`canPlace`), so the preview and the sim
// agree. No DOM and no React in here. All footprints are 1 x 1. With no tool picked, the
// label names the tile under the cursor (`tileInfo`), so deposits and open ground are readable.

import { buildingAt, canPlace, depositAt, inBounds, neighbor, placeCost, tileIndex } from '../../sim/grid.ts'
import type { PlaceCommand, Point } from '../../sim/grid.ts'
import { TICKS_PER_SECOND } from '../../sim/constants.ts'
import type { BuildingKind, Defs, Dir, GameState, ItemId, PlanetId, Trap } from '../../sim/types.ts'
import { trapStatus } from '../../sim/traps.ts'
import { reasonText } from '../blockReason.ts'
import { guideGhosts, spotTile } from '../guide.ts'
import type { GuideGhost } from '../guide.ts'
import type { UiState } from '../uiState.ts'

/** Tile under a point given in canvas CSS pixels (the canvas is exactly the grid). */
export function tileAt(px: number, py: number, tile: number, cols: number, rows: number): Point | null {
  if (!(tile > 0) || !Number.isFinite(px) || !Number.isFinite(py)) return null
  const x = Math.floor(px / tile)
  const y = Math.floor(py / tile)
  return x < 0 || y < 0 || x >= cols || y >= rows ? null : { x, y }
}

export type DragPlan = {
  /** The full L-path, including occupied tiles, each with the facing it would get. */
  path: { x: number; y: number; dir: Dir; skipped: boolean }[]
  /** Place commands for the free tiles, in path order. */
  place: PlaceCommand[]
  skipped: Point[]
  /** Total cost of `place` as item counts. */
  cost: Record<ItemId, number>
  /** Why the drag cannot be committed as a whole (sim reason text), or null. */
  reason: string | null
}

function dirBetween(a: Point, b: Point): Dir {
  if (b.x > a.x) return 1
  if (b.x < a.x) return 3
  return b.y > a.y ? 2 : 0
}

/** Tiles of the L-path from `from` to `to`: horizontal first, then vertical. */
export function lPath(from: Point, to: Point): Point[] {
  const out: Point[] = [{ x: from.x, y: from.y }]
  const sx = Math.sign(to.x - from.x)
  for (let x = from.x + sx; sx !== 0 && x - sx !== to.x; x += sx) out.push({ x, y: from.y })
  const sy = Math.sign(to.y - from.y)
  for (let y = from.y + sy; sy !== 0 && y - sy !== to.y; y += sy) out.push({ x: to.x, y })
  return out
}

/**
 * Plan a belt drag on `planet`: an L-path (horizontal first, then vertical). Each belt faces
 * the next tile; the last one keeps the previous step's direction (or `fallbackDir` for a
 * single tile). Occupied tiles are skipped. The drag is all-or-nothing: `reason` is the sim's
 * reject reason for the first tile that cannot take a belt (a deposit, ...) or when nothing
 * can be placed at all.
 */
export function planBeltDrag(
  state: GameState,
  defs: Defs,
  planet: PlanetId,
  from: Point,
  to: Point,
  fallbackDir: Dir,
): DragPlan {
  const p = state.planets[planet]
  const tiles = lPath(from, to).filter((t) => inBounds(p, t.x, t.y))
  const path: DragPlan['path'] = []
  for (let i = 0; i < tiles.length; i += 1) {
    const t = tiles[i]
    const dir: Dir =
      i + 1 < tiles.length ? dirBetween(t, tiles[i + 1]) : i > 0 ? dirBetween(tiles[i - 1], t) : fallbackDir
    path.push({ x: t.x, y: t.y, dir, skipped: p.tiles[tileIndex(p, t.x, t.y)] !== null })
  }
  const place: PlaceCommand[] = path
    .filter((q) => !q.skipped)
    .map((q) => ({ type: 'place', planet, kind: 'belt', x: q.x, y: q.y, dir: q.dir }))
  const skipped = path.filter((q) => q.skipped).map((q) => ({ x: q.x, y: q.y }))
  const cost: Record<ItemId, number> = {}
  const unit = defs.buildings.belt.cost[planet]
  for (let i = 0; i < place.length; i += 1) for (const [item, qty] of Object.entries(unit)) cost[item] = (cost[item] ?? 0) + qty
  let reason: string | null = null
  if (place.length === 0) reason = skipped.length > 0 ? 'occupied' : 'out of bounds'
  else {
    for (const cmd of place) {
      const why = canPlace(state, defs, cmd)
      if (why !== null) {
        reason = why
        break
      }
    }
    // The belts are paid for together, so check the total against stock too.
    if (reason === null) {
      for (const [item, qty] of Object.entries(cost)) {
        const have = p.stock[item] ?? 0
        if (qty > have) {
          reason = `cannot afford: missing ${qty - have} ${item}`
          break
        }
      }
    }
  }
  return { path, place, skipped, cost, reason }
}

export type GhostPiece = {
  kind: BuildingKind
  x: number
  y: number
  dir: Dir
  /** ok = would be placed; bad = invalid; skip = occupied tile left alone in a drag. */
  status: 'ok' | 'bad' | 'skip'
}

export type Overlay = {
  ghosts: GhostPiece[]
  /** Suggested tiles of the guided opening (tutorial T3): faint, never placed, never block input. */
  guides: GuideGhost[]
  /** Trap tile the bait step asks the player to select: a pulsing focus ring (static under reduced motion). */
  spotTile: Point | null
  /** Text pill drawn next to the cursor: reason or cost, or the tile's name when `info`. */
  label: { text: string; ok: boolean; info?: boolean; at: Point } | null
  /** Selected building tile. */
  selection: Point | null
  /** Tile of the building under the cursor (select mode), drawn as a hover outline. */
  hover: Point | null
  /** Keyboard cursor tile (drawn so it can be seen). */
  keyCursor: Point | null
  /** The pointer is over something clickable. */
  clickable: boolean
}

/** Cost as short text, e.g. "4 ore, 2 coal"; "Free" when empty. */
export function costText(defs: Defs, cost: Record<ItemId, number>): string {
  const parts = Object.entries(cost)
    .filter(([, qty]) => qty > 0)
    .map(([item, qty]) => `${qty} ${defs.items[item]?.name.toLowerCase() ?? item}`)
  return parts.length === 0 ? 'Free' : parts.join(', ')
}

const DEPOSIT_NAME: Record<ItemId, string> = { coal: 'Coal seam', ore: 'Ore vein', spores: 'Spore bed' }

function depositName(defs: Defs, item: ItemId): string {
  return DEPOSIT_NAME[item] ?? `${defs.items[item]?.name ?? item} deposit`
}

/** Names of this planet's species with the given role, e.g. "Cinder mole". */
function speciesNames(defs: Defs, planet: PlanetId, role: 'harvester' | 'processor'): string {
  return Object.values(defs.species)
    .filter((s) => s.planet === planet && s.role === role)
    .map((s) => s.name)
    .join(' or ')
}

/** Hover text of a trap building: bait, held buffer, status and seconds to the next catch. */
function trapInfo(state: GameState, defs: Defs, planetId: PlanetId, b: Trap): string {
  const cfg = defs.tuning.trap
  if (b.bait === null) return 'Trap: No bait set. Select it and choose a bait.'
  const bait = defs.items[b.bait]?.name ?? b.bait
  const held = `${b.buffer}/${cfg.bufferCap} held`
  switch (trapStatus(state, defs, planetId, b)) {
    case 'waitingBait':
      return b.buffer >= cfg.baitCost
        ? `Trap: ${bait} bait, ${held}. Arms when the game runs.`
        : `Trap: ${bait} bait, ${held}. Needs ${cfg.baitCost - b.buffer} more bait loaded to arm.`
    case 'penFull':
      return `Trap: ${bait} bait, ${held}. Pen full: the catch waits for a free slot.`
    default:
      return `Trap: ${bait} bait, ${held}. Armed: catch in ${Math.max(0, Math.ceil((cfg.catchTicks - b.progress) / TICKS_PER_SECOND))} s.`
  }
}

/** Short name and purpose of a tile, e.g. "Coal seam: harness a Cinder mole here". */
export function tileInfo(state: GameState, defs: Defs, planetId: PlanetId, x: number, y: number): string | null {
  const planet = state.planets[planetId]
  if (!inBounds(planet, x, y)) return null
  const deposit = depositAt(planet, x, y)
  const id = buildingAt(planet, x, y)
  if (id === null) {
    if (deposit !== null) return `${depositName(defs, deposit)}: harness a ${speciesNames(defs, planetId, 'harvester')} here`
    return `Open ground: belts, or a harness for a ${speciesNames(defs, planetId, 'processor')}`
  }
  const b = planet.buildings.find((v) => v.id === id)
  if (b === undefined) return null
  let text = defs.buildings[b.kind]?.name ?? b.kind
  if (b.kind === 'harness' && b.creatureId !== null) {
    const c = state.creatures.find((v) => v.id === b.creatureId)
    if (c !== undefined) text += `: ${defs.species[c.species]?.name ?? c.species}`
  }
  if (b.kind === 'trap') return trapInfo(state, defs, planetId, b)
  if (deposit !== null) text += ` on a ${depositName(defs, deposit).toLowerCase()}`
  return text
}

/**
 * What a screen reader is told when the keyboard moves the grid cursor: the tile and the same
 * label the canvas draws (tile purpose, or the ghost's cost or refusal). Null for pointer use.
 */
export function cursorAnnouncement(state: GameState, defs: Defs, ui: UiState): string | null {
  const c = ui.cursor
  if (c === null || !ui.cursorFromKeys) return null
  const label = computeOverlay(state, defs, ui).label
  return label === null ? `Tile ${c.x}, ${c.y}` : `Tile ${c.x}, ${c.y}: ${label.text}`
}

export function computeOverlay(state: GameState, defs: Defs, ui: UiState): Overlay {
  const o: Overlay = { ghosts: [], guides: guideGhosts(state, ui), spotTile: spotTile(state, ui), label: null, selection: null, hover: null, keyCursor: null, clickable: false }
  const planet = state.planets[ui.activePlanet]
  if (ui.selectedId !== null) {
    const sel = planet.buildings.find((b) => b.id === ui.selectedId)
    if (sel !== undefined) o.selection = { x: sel.x, y: sel.y }
  }
  const c = ui.cursor
  if (c === null || !inBounds(planet, c.x, c.y)) return o
  if (ui.cursorFromKeys) o.keyCursor = c
  const underId = buildingAt(planet, c.x, c.y)

  if (ui.tool === null) {
    if (underId !== null) {
      o.hover = { x: c.x, y: c.y }
      o.clickable = true
    }
    if (ui.drag === null) {
      const text = tileInfo(state, defs, ui.activePlanet, c.x, c.y)
      if (text !== null) o.label = { text, ok: true, info: true, at: c }
    }
    return o
  }

  const kind = ui.tool
  if (kind === 'belt' && ui.drag !== null) {
    const plan = planBeltDrag(state, defs, ui.activePlanet, ui.drag.from, c, ui.dir)
    for (const q of plan.path) {
      o.ghosts.push({
        kind: 'belt',
        x: q.x,
        y: q.y,
        dir: q.dir,
        status: q.skipped ? 'skip' : plan.reason === null ? 'ok' : 'bad',
      })
    }
    const n = plan.place.length
    const note = plan.skipped.length > 0 ? ` (${plan.skipped.length} occupied skipped)` : ''
    o.label =
      plan.reason === null
        ? { text: `✓ ${n} ${n === 1 ? 'belt' : 'belts'} · ${costText(defs, plan.cost)}${note}`, ok: true, at: c }
        : { text: `✕ ${reasonText(plan.reason, defs)}`, ok: false, at: c }
    return o
  }

  const cmd: PlaceCommand = { type: 'place', planet: ui.activePlanet, kind, x: c.x, y: c.y, dir: ui.dir }
  const reason = canPlace(state, defs, cmd)
  o.ghosts.push({ kind, x: c.x, y: c.y, dir: ui.dir, status: reason === null ? 'ok' : 'bad' })
  o.label =
    reason === null
      ? { text: `✓ ${costText(defs, placeCost(state, defs, ui.activePlanet, kind))}`, ok: true, at: c }
      : { text: `✕ ${reasonText(reason, defs)}`, ok: false, at: c }
  return o
}

/** Next tile in `dir` from `p`, or null when it falls off the grid. */
export function stepTile(state: GameState, planet: PlanetId, p: Point, dir: Dir): Point | null {
  const n = neighbor(p.x, p.y, dir)
  return inBounds(state.planets[planet], n.x, n.y) ? n : null
}
