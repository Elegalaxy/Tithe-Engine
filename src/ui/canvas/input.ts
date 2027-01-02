// Pure input helpers for the grid canvas (plan Step 18): pixel -> tile, the belt drag path,
// and the overlay (ghost, drag preview, selection, hover, keyboard cursor) that draw.ts paints
// each frame. Validity always comes from the sim (`canPlace`), so the preview and the sim
// agree. No DOM and no React in here. All footprints are 1 x 1. With no tool picked, the
// label names the tile under the cursor (`tileInfo`): deposits, open ground, and a building's
// recipe, facing and why it is waiting, so a line can be read without opening the Inspector.

import { burrowKindFor, burrowPartner, isBurrowEnd } from '../../sim/burrow.ts'
import type { BurrowEnd } from '../../sim/burrow.ts'
import { buildingAt, canPlace, depositAt, inBounds, neighbor, placeCost, tileIndex } from '../../sim/grid.ts'
import type { PlaceCommand, Point } from '../../sim/grid.ts'
import { TICKS_PER_SECOND } from '../../sim/constants.ts'
import type { Building, BuildingKind, Defs, Dir, GameState, ItemId, PlanetId, Trap } from '../../sim/types.ts'
import { trapStatus } from '../../sim/traps.ts'
import { buildingWhy, reasonText } from '../blockReason.ts'
import { dirName } from '../format.ts'
import { guideGhosts, spotTile } from '../guide.ts'
import type { GuideGhost } from '../guide.ts'
import type { UiState } from '../uiState.ts'
import { outputsToward } from './visual.ts'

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
  /** Place commands for the free tiles, in path order: belts, and the two ends of each hop. */
  place: PlaceCommand[]
  /** Occupied tiles left alone (not those a hop passes under). */
  skipped: Point[]
  /** Burrows the drag adds to get under obstacles. `hidden` is the number of tiles between the ends. */
  hops: { from: Point; to: Point; hidden: number }[]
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

const ALL_DIRS: Dir[] = [0, 1, 2, 3]

function buildingOn(state: GameState, planet: PlanetId, at: Point): Building | undefined {
  const p = state.planets[planet]
  const id = buildingAt(p, at.x, at.y)
  return id === null ? undefined : p.buildings.find((b) => b.id === id)
}

/** Output directions of `b`, or empty when it does not push items. */
function outputDirs(b: Building): Dir[] {
  return ALL_DIRS.filter((d) => outputsToward(b, d))
}

/**
 * Port a belt drag should leave through when it starts on `b`. Prefer an output that
 * points toward `to`; otherwise the output that lands closest to `to`.
 */
function portOut(b: Building, from: Point, to: Point, fallback: Dir): Dir | null {
  const outs = outputDirs(b)
  if (outs.length === 0) return null
  const toward: Dir[] = []
  if (to.x > from.x) toward.push(1)
  if (to.x < from.x) toward.push(3)
  if (to.y > from.y) toward.push(2)
  if (to.y < from.y) toward.push(0)
  const aligned = toward.filter((d) => outs.includes(d))
  if (aligned.length === 1) return aligned[0]
  if (aligned.length > 1) {
    const horiz = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
    return aligned.find((d) => (horiz ? d === 1 || d === 3 : d === 0 || d === 2)) ?? aligned[0]
  }
  if (outs.includes(fallback)) return fallback
  let best = outs[0]
  let bestDist = Infinity
  for (const d of outs) {
    const n = neighbor(from.x, from.y, d)
    const dist = Math.abs(to.x - n.x) + Math.abs(to.y - n.y)
    if (dist < bestDist) {
      bestDist = dist
      best = d
    }
  }
  return best
}

/** Drag tiles: from a node, leave through an output port, then the usual L-path. */
function beltDragTiles(state: GameState, planet: PlanetId, from: Point, to: Point, fallbackDir: Dir): Point[] {
  if (from.x === to.x && from.y === to.y) return [from]
  const start = buildingOn(state, planet, from)
  const port = start === undefined ? null : portOut(start, from, to, fallbackDir)
  if (port === null) return lPath(from, to)
  const first = neighbor(from.x, from.y, port)
  return [from, ...lPath(first, to)]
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

/** Tiles that pass items on: one already facing the drag's way is left as it is, never tunnelled under. */
const CARRIERS: readonly BuildingKind[] = ['belt', 'splitter', 'merger', 'filter']

/** `planet` with extra Burrow ends on it, for asking `burrowPartner` about a grid that does not exist yet. */
function withEnds(planet: GameState['planets'][PlanetId], ends: BurrowEnd[]): GameState['planets'][PlanetId] {
  const tiles = planet.tiles.slice()
  for (const b of ends) tiles[tileIndex(planet, b.x, b.y)] = b.id
  return { ...planet, tiles, buildings: [...planet.buildings, ...ends] }
}

/**
 * Where a belt drag can offer a Burrow: a run of 1 to `burrowMaxHidden` blocked tiles on one straight segment,
 * with a free path tile directly before (the mouth) and after (the exit). Two runs with one free tile between
 * them cannot each have a pair (that tile cannot be both an exit and a mouth), so one tunnel passes under both
 * when it is short enough. A pair is offered only when the resulting grid pairs the two new ends with each
 * other and leaves every other end's partner as it was. Returns path indices.
 */
function findHops(state: GameState, defs: Defs, planet: PlanetId, path: DragPlan['path']): { mouth: number; exit: number }[] {
  const p = state.planets[planet]
  const max = defs.tuning.logistics.burrowMaxHidden
  const ground = path.map((q) => {
    const id = buildingAt(p, q.x, q.y)
    if (id === null) return depositAt(p, q.x, q.y) === null ? 'free' : 'blocked'
    const b = p.buildings.find((o) => o.id === id)
    return b !== undefined && CARRIERS.includes(b.kind) && b.dir === q.dir ? 'carry' : 'blocked'
  })
  const runs: { first: number; last: number }[] = []
  for (let i = 0; i < ground.length; i += 1) {
    if (ground[i] !== 'blocked') continue
    const run = runs[runs.length - 1]
    if (run !== undefined && run.last === i - 1) run.last = i
    else runs.push({ first: i, last: i })
  }
  const hops: { mouth: number; exit: number }[] = []
  let ends: BurrowEnd[] = []
  const pairUp = (mouth: number, exit: number): BurrowEnd[] | null => {
    const hidden = exit - mouth - 1
    if (hidden < 1 || hidden > max || ground[exit] !== 'free') return null
    // Straight from the tile feeding the mouth to the exit, so neither end sits on the corner.
    const dir = path[mouth].dir
    for (let i = Math.max(0, mouth - 1); i <= exit; i += 1) if (path[i].dir !== dir) return null
    const end = (kind: BurrowEnd['kind'], i: number, id: number): BurrowEnd => ({
      kind, id, x: path[i].x, y: path[i].y, dir, status: 'idle', slots: [null, null], stalled: false,
    })
    const a = end('burrow', mouth, -1 - ends.length)
    const b = end('burrowExit', exit, -2 - ends.length)
    const before = withEnds(p, ends)
    const after = withEnds(p, [...ends, a, b])
    if (burrowPartner(after, a, max)?.id !== b.id || burrowPartner(after, b, max)?.id !== a.id) return null
    const stolen = before.buildings.some(
      (o) => isBurrowEnd(o) && burrowPartner(before, o, max)?.id !== burrowPartner(after, o, max)?.id,
    )
    return stolen ? null : [a, b]
  }
  for (let r = 0; r < runs.length; r += 1) {
    const mouth = runs[r].first - 1
    if (mouth < 0 || ground[mouth] !== 'free' || hops[hops.length - 1]?.exit === mouth) continue
    // Widest first: take in the following runs that are only one free tile away.
    let last = r
    while (
      last + 1 < runs.length &&
      runs[last + 1].first === runs[last].last + 2 &&
      ground[runs[last].last + 1] === 'free' &&
      runs[last + 1].last - mouth <= max
    ) last += 1
    for (let j = last; j >= r; j -= 1) {
      const exit = runs[j].last + 1
      const pair = exit < path.length ? pairUp(mouth, exit) : null
      if (pair === null) continue
      hops.push({ mouth, exit })
      ends = [...ends, ...pair]
      r = j
      break
    }
  }
  return hops
}

/**
 * Plan a belt drag on `planet`: an L-path (horizontal first, then vertical). A drag that
 * starts on a node leaves through an output port first, so the first belt faces out of that
 * port. Each belt faces the next tile; the last one keeps the previous step's direction (or
 * `fallbackDir` for a single tile). Where `findHops` allows, the drag goes under an obstacle
 * with a Burrow pair; other occupied tiles are skipped. The drag is all-or-nothing: `reason`
 * is the sim's reject reason for the first tile that cannot take its piece (a deposit, ...)
 * or when nothing can be placed at all.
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
  const tiles = beltDragTiles(state, planet, from, to, fallbackDir).filter((t) => inBounds(p, t.x, t.y))
  const path: DragPlan['path'] = []
  for (let i = 0; i < tiles.length; i += 1) {
    const t = tiles[i]
    const dir: Dir =
      i + 1 < tiles.length ? dirBetween(t, tiles[i + 1]) : i > 0 ? dirBetween(tiles[i - 1], t) : fallbackDir
    path.push({ x: t.x, y: t.y, dir, skipped: p.tiles[tileIndex(p, t.x, t.y)] !== null })
  }
  const found = findHops(state, defs, planet, path)
  const place: PlaceCommand[] = []
  const skipped: Point[] = []
  for (let i = 0; i < path.length; i += 1) {
    const q = path[i]
    if (found.some((h) => i > h.mouth && i < h.exit)) continue
    if (q.skipped) {
      skipped.push({ x: q.x, y: q.y })
      continue
    }
    const kind: BuildingKind = found.some((h) => h.mouth === i) ? 'burrow' : found.some((h) => h.exit === i) ? 'burrowExit' : 'belt'
    place.push({ type: 'place', planet, kind, x: q.x, y: q.y, dir: q.dir })
  }
  const hops = found.map((h) => ({
    from: { x: path[h.mouth].x, y: path[h.mouth].y },
    to: { x: path[h.exit].x, y: path[h.exit].y },
    hidden: h.exit - h.mouth - 1,
  }))
  const cost: Record<ItemId, number> = {}
  for (const cmd of place) {
    for (const [item, qty] of Object.entries(defs.buildings[cmd.kind].cost[planet])) cost[item] = (cost[item] ?? 0) + qty
  }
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
    // The pieces are paid for together, so check the total against stock too.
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
  return { path, place, skipped, hops, cost, reason }
}

/** The tools that lay by dragging: the drag starts on press and commits on release. */
export function isDragTool(tool: BuildingKind | null): boolean {
  return tool === 'belt' || tool === 'burrow'
}

export type BurrowPlan = {
  /** The exit tile: `to` brought into line with the mouth. */
  end: Point
  dir: Dir
  /** Mouth then exit. */
  place: PlaceCommand[]
  /** Tiles between the two ends. */
  hidden: number
  /** Why the pair cannot be placed, or null. */
  reason: string | null
}

/**
 * Plan a Burrow drag: a mouth at `from` and its exit toward `to`, in a straight line along the longer axis
 * (horizontal on a tie), both facing that way. All-or-nothing. Null when the drag never left its tile.
 */
export function planBurrowDrag(state: GameState, defs: Defs, planet: PlanetId, from: Point, to: Point): BurrowPlan | null {
  const across = Math.abs(to.x - from.x) >= Math.abs(to.y - from.y)
  const end = across ? { x: to.x, y: from.y } : { x: from.x, y: to.y }
  const length = Math.abs(end.x - from.x) + Math.abs(end.y - from.y)
  if (length === 0) return null
  const dir = dirBetween(from, end)
  const place: PlaceCommand[] = [
    { type: 'place', planet, kind: 'burrow', x: from.x, y: from.y, dir },
    { type: 'place', planet, kind: 'burrowExit', x: end.x, y: end.y, dir },
  ]
  const p = state.planets[planet]
  let reason: string | null = null
  if (length - 1 > defs.tuning.logistics.burrowMaxHidden) reason = 'burrow too long'
  else reason = canPlace(state, defs, place[0]) ?? canPlace(state, defs, place[1])
  if (reason === null) {
    // A same-facing end between the two would take the pairing.
    const between = lPath(from, end).slice(1, -1)
    const inTheWay = p.buildings.some((b) => isBurrowEnd(b) && b.dir === dir && between.some((t) => t.x === b.x && t.y === b.y))
    if (inTheWay) reason = 'burrow interrupted'
  }
  return { end, dir, place, hidden: length - 1, reason }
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
  /** Burrow pairs to join with a dashed line: the selected or hovered end, and the one being placed. */
  tunnels: { from: Point; to: Point }[]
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
  if (b.kind === 'trap') return trapInfo(state, defs, planetId, b)
  const bits = [buildingLabel(state, defs, planet, b)]
  bits.push(`facing ${dirName(b.dir)}`)
  if (deposit !== null) {
    const on = depositName(defs, deposit).toLowerCase()
    bits.push(`on ${/^[aeiou]/.test(on) ? 'an' : 'a'} ${on}`)
  }
  const why = buildingWhy(state, defs, planetId, b)
  const head = bits.join(', ')
  return why === null ? head : `${head}. ${why}`
}

/** Name plus the setting a hover should show: creature and recipe, filter, dispenser item, or Burrow pair. */
function buildingLabel(
  state: GameState,
  defs: Defs,
  planet: GameState['planets'][PlanetId],
  b: Building,
): string {
  const name = defs.buildings[b.kind]?.name ?? b.kind
  if (b.kind === 'harness') {
    const creature = b.creatureId === null ? undefined : state.creatures.find((c) => c.id === b.creatureId)
    const who = creature === undefined ? null : defs.species[creature.species]?.name ?? creature.species
    const recipe = b.recipe === null ? null : defs.recipes[b.recipe]?.name ?? b.recipe
    const detail = [who, recipe].filter((part) => part !== null).join(', ')
    return detail === '' ? name : `${name}: ${detail}`
  }
  if (b.kind === 'filter') {
    const item = b.filterItem === null ? null : defs.items[b.filterItem]?.name ?? b.filterItem
    return item === null ? `${name}, all items go forward` : `${name}, sends ${item.toLowerCase()} left`
  }
  if (b.kind === 'dispenser') {
    const item = b.item === null ? null : defs.items[b.item]?.name ?? b.item
    return item === null ? `${name}, nothing chosen` : `${name}, ${item.toLowerCase()}`
  }
  if (isBurrowEnd(b)) {
    const other = burrowPartner(planet, b, defs.tuning.logistics.burrowMaxHidden)
    if (other === null) return name
    const word = b.kind === 'burrow' ? 'exit' : 'mouth'
    return `${name}, ${word} at ${other.x}, ${other.y}`
  }
  return name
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
  const o: Overlay = { ghosts: [], guides: guideGhosts(state, ui), spotTile: spotTile(state, ui), label: null, selection: null, tunnels: [], hover: null, keyCursor: null, clickable: false }
  const planet = state.planets[ui.activePlanet]
  const maxHidden = defs.tuning.logistics.burrowMaxHidden
  /** Join a Burrow end to the other one, if `b` is an end and has one. */
  const join = (b: Building | undefined): void => {
    if (b === undefined || !isBurrowEnd(b)) return
    const other = burrowPartner(planet, b, maxHidden)
    if (other === null) return
    const [mouth, exit] = b.kind === 'burrow' ? [b, other] : [other, b]
    o.tunnels.push({ from: { x: mouth.x, y: mouth.y }, to: { x: exit.x, y: exit.y } })
  }
  if (ui.selectedId !== null) {
    const sel = planet.buildings.find((b) => b.id === ui.selectedId)
    if (sel !== undefined) o.selection = { x: sel.x, y: sel.y }
    join(sel)
  }
  const c = ui.cursor
  if (c === null || !inBounds(planet, c.x, c.y)) return o
  if (ui.cursorFromKeys) o.keyCursor = c
  const underId = buildingAt(planet, c.x, c.y)

  if (ui.tool === null) {
    if (underId !== null) {
      o.hover = { x: c.x, y: c.y }
      o.clickable = true
      if (underId !== ui.selectedId) join(planet.buildings.find((b) => b.id === underId))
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
    const status = plan.reason === null ? 'ok' : 'bad'
    for (const q of plan.path) {
      const cmd = plan.place.find((v) => v.x === q.x && v.y === q.y)
      if (cmd !== undefined) o.ghosts.push({ kind: cmd.kind, x: q.x, y: q.y, dir: q.dir, status })
      // A tile a hop passes under gets no ghost: the dashed tunnel line crosses it.
      else if (plan.skipped.some((v) => v.x === q.x && v.y === q.y)) o.ghosts.push({ kind: 'belt', x: q.x, y: q.y, dir: q.dir, status: 'skip' })
    }
    for (const h of plan.hops) o.tunnels.push({ from: h.from, to: h.to })
    const n = plan.place.filter((v) => v.kind === 'belt').length
    const parts: string[] = []
    if (n > 0 || plan.hops.length === 0) parts.push(`${n} ${n === 1 ? 'belt' : 'belts'}`)
    if (plan.hops.length > 0) {
      const under = plan.hops.reduce((sum, h) => sum + h.hidden, 0)
      const word = plan.hops.length === 1 ? 'Burrow' : `${plan.hops.length} Burrows`
      parts.push(`${word} (${under} ${under === 1 ? 'tile' : 'tiles'} under)`)
    }
    const note = plan.skipped.length > 0 ? ` (${plan.skipped.length} occupied skipped)` : ''
    o.label =
      plan.reason === null
        ? { text: `✓ ${parts.join(' + ')} · ${costText(defs, plan.cost)}${note}`, ok: true, at: c }
        : { text: `✕ ${reasonText(plan.reason, defs)}`, ok: false, at: c }
    return o
  }

  if (kind === 'burrow' && ui.drag !== null) {
    const plan = planBurrowDrag(state, defs, ui.activePlanet, ui.drag.from, c)
    if (plan !== null) {
      const status = plan.reason === null ? 'ok' : 'bad'
      for (const q of plan.place) o.ghosts.push({ kind: q.kind, x: q.x, y: q.y, dir: q.dir, status })
      o.tunnels.push({ from: ui.drag.from, to: plan.end })
      o.label =
        plan.reason === null
          ? { text: `✓ Burrow · ${plan.hidden} hidden · ${costText(defs, {})}`, ok: true, at: c }
          : { text: `✕ ${reasonText(plan.reason, defs)}`, ok: false, at: c }
      return o
    }
  }

  // The Burrow tool places whichever end the tile calls for.
  const placed = kind === 'burrow' ? burrowKindFor(planet, c.x, c.y, ui.dir, maxHidden) : kind
  const cmd: PlaceCommand = { type: 'place', planet: ui.activePlanet, kind: placed, x: c.x, y: c.y, dir: ui.dir }
  const reason = canPlace(state, defs, cmd)
  o.ghosts.push({ kind: placed, x: c.x, y: c.y, dir: ui.dir, status: reason === null ? 'ok' : 'bad' })
  const end = placed === 'burrow' ? 'Mouth · ' : placed === 'burrowExit' ? 'Exit · ' : ''
  if (placed === 'burrowExit') {
    const mouth = burrowPartner(planet, { kind: 'burrowExit', x: c.x, y: c.y, dir: ui.dir }, maxHidden)
    if (mouth !== null) o.tunnels.push({ from: { x: mouth.x, y: mouth.y }, to: c })
  }
  o.label =
    reason === null
      ? { text: `✓ ${end}${costText(defs, placeCost(state, defs, ui.activePlanet, placed))}`, ok: true, at: c }
      : { text: `✕ ${reasonText(reason, defs)}`, ok: false, at: c }
  return o
}

/** Next tile in `dir` from `p`, or null when it falls off the grid. */
export function stepTile(state: GameState, planet: PlanetId, p: Point, dir: Dir): Point | null {
  const n = neighbor(p.x, p.y, dir)
  return inBounds(state.planets[planet], n.x, n.y) ? n : null
}
