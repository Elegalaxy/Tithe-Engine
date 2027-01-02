// Canvas 2D scene drawing, "Living Machine" language (doc/UI_DESIGN.md section 3).
// Pure drawing: it takes one planet's state, the rigged creatures, the item positions from
// itemMotion and per-planet palettes read from the CSS tokens. Everything is procedural
// (paths and primitives); icons reuse the SVG path strings in art/shapes.ts through Path2D.
// Coordinates: one tile = `tile` CSS pixels; the canvas is exactly the grid.
// Layers: static floor and deposits and the structure layer (belt tubes, harness plates, nodes,
// depot tiles) are cached offscreen (layers.ts); each frame draws ribs, stall overlays,
// creatures, badges and items on top.
// Shape encoding (never colour alone): items differ in outline, stalled belts carry a hatch and
// a knot badge, hunger shows as glow size, feed arcs, a hollow body and a badge icon.
// Every switch over building kinds or statuses has a `default:` so new kinds from later sim
// steps draw a neutral placeholder instead of breaking.

import { SHAPES, itemIconName } from '../art/shapes.ts'
import type { IconName } from '../art/shapes.ts'
import { burrowPartner, isBurrowEnd } from '../../sim/burrow.ts'
import type { BurrowEnd } from '../../sim/burrow.ts'
import { hungerState } from '../../sim/creatures.ts'
import { PLANET_IDS } from '../../sim/types.ts'
import type { Building, BuildingKind, BuildingStatus, Creature, Defs, Dir, PlanetId, PlanetState } from '../../sim/types.ts'
import { guideLabel } from '../guide.ts'
import type { Overlay } from './input.ts'
import type { MotionItem } from './itemMotion.ts'
import { LayerCache, withAlpha } from './layers.ts'
import { FEED_SEGMENTS, RIBS_PER_TILE, beltBend, beltPhase, feedSegments, ghostPorts, hungerVisual, itemMark, structureSignature, tileDiscs, trapLook } from './visual.ts'
import type { HungerVisual, ItemMark } from './visual.ts'

export const MIN_TILE = 24
export const MAX_TILE = 64
/** Tile size of the large view, a full touch target; offered when the fitted tile is smaller. */
export const ZOOM_TILE = 44

/** Colours for one planet's canvas, read from the CSS tokens (the single source of truth). */
export type Palette = {
  id: PlanetId
  floorA: string
  floorB: string
  floorLine: string
  floorCrack: string
  beltSheath: string
  beltEdge: string
  beltRib: string
  creatureBody: string
  creatureRim: string
  glow: string
  accent: string
  surface0: string
  surface1: string
  text: string
  textMuted: string
  textFaint: string
  good: string
  bad: string
  warn: string
  info: string
  focus: string
  brassHi: string
  brass: string
  brassLo: string
  itemCoal: string
  itemCoalRim: string
  itemOre: string
  itemSpores: string
  itemIngot: string
  itemCloth: string
  itemResin: string
  itemSalt: string
  itemShroud: string
  itemFuel: string
  itemSeal: string
  itemOutline: string
  ledgerBg: string
  ledgerInk: string
  ledgerRule: string
}

function readOne(el: Element, id: PlanetId): Palette {
  const css = getComputedStyle(el)
  const v = (name: string): string => css.getPropertyValue(name).trim()
  return {
    id,
    floorA: v('--floor-a'),
    floorB: v('--floor-b'),
    floorLine: v('--floor-line'),
    floorCrack: v('--floor-crack'),
    beltSheath: v('--belt-sheath'),
    beltEdge: v('--belt-edge'),
    beltRib: v('--belt-rib'),
    creatureBody: v('--creature-body'),
    creatureRim: v('--creature-rim'),
    glow: v('--glow'),
    accent: v('--accent'),
    surface0: v('--surface-0'),
    surface1: v('--surface-1'),
    text: v('--text'),
    textMuted: v('--text-muted'),
    textFaint: v('--text-faint'),
    good: v('--good'),
    bad: v('--bad'),
    warn: v('--warn'),
    info: v('--info'),
    focus: v('--focus'),
    brassHi: v('--brass-hi'),
    brass: v('--brass'),
    brassLo: v('--brass-lo'),
    itemCoal: v('--item-coal'),
    itemCoalRim: v('--item-coal-rim'),
    itemOre: v('--item-ore'),
    itemSpores: v('--item-spores'),
    itemIngot: v('--item-ingot'),
    itemCloth: v('--item-cloth'),
    itemResin: v('--item-resin'),
    itemSalt: v('--item-salt'),
    itemShroud: v('--item-shroud'),
    itemFuel: v('--item-fuel'),
    itemSeal: v('--item-seal'),
    itemOutline: v('--item-outline'),
    ledgerBg: v('--ledger-bg'),
    ledgerInk: v('--ledger-ink'),
    ledgerRule: v('--ledger-rule'),
  }
}

/**
 * Read every planet's palette once from the hidden probes
 * (`<span class="palette-probe" data-planet="ember" hidden>`), so a planet switch never
 * touches the DOM. A missing probe falls back to the document root (Ember tokens).
 */
export function readPalettes(root: ParentNode): Record<PlanetId, Palette> {
  const out = {} as Record<PlanetId, Palette>
  for (const id of PLANET_IDS) {
    const probe = root.querySelector(`.palette-probe[data-planet="${id}"]`)
    out[id] = readOne(probe ?? document.documentElement, id)
  }
  return out
}

/** Tile size that fits the container, clamped to [MIN_TILE, MAX_TILE]. */
export function fitTile(containerW: number, containerH: number, cols: number, rows: number): number {
  const fit = Math.floor(Math.min(containerW / cols, containerH / rows))
  return Math.max(MIN_TILE, Math.min(MAX_TILE, Number.isFinite(fit) ? fit : MIN_TILE))
}

// ------------------------------------------------------------------ small helpers

const DX = [0, 1, 0, -1] as const
const DY = [-1, 0, 1, 0] as const
const TAU = Math.PI * 2
const TUBE_HALF = 0.28

/** Deterministic hash of a tile to [0, 1); static art only (never touches sim state). */
function hash2(x: number, y: number, salt: number): number {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 1, 2147483647)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

const pathCache = new Map<string, Path2D>()
function iconPath(name: IconName): Path2D {
  let p = pathCache.get(name)
  if (p === undefined) {
    p = new Path2D(SHAPES[name])
    pathCache.set(name, p)
  }
  return p
}

/** Fill an icon from art/shapes.ts, centred on (cx, cy), `size` px wide. */
function drawIcon(ctx: CanvasRenderingContext2D, name: IconName, cx: number, cy: number, size: number, color: string): void {
  ctx.save()
  ctx.translate(cx - size / 2, cy - size / 2)
  ctx.scale(size / 24, size / 24)
  ctx.fillStyle = color
  ctx.fill(iconPath(name), 'evenodd')
  ctx.restore()
}

function itemColor(id: string, p: Palette): string {
  switch (id) {
    case 'coal':
      return p.itemCoalRim
    case 'ore':
      return p.itemOre
    case 'spores':
      return p.itemSpores
    case 'ingot':
      return p.itemIngot
    case 'cloth':
      return p.itemCloth
    case 'resin':
      return p.itemResin
    case 'censer':
    case 'reliquary':
      return p.ledgerInk
    case 'salt':
      return p.itemSalt
    case 'shroud':
      return p.itemShroud
    case 'fuel':
      return p.itemFuel
    case 'seal':
      return p.itemSeal
    default:
      return p.textMuted
  }
}

/** Small circular badge (top-right of a tile): surface fill, 2px status ring, icon. */
function drawBadge(ctx: CanvasRenderingContext2D, icon: IconName, color: string, cx: number, cy: number, tile: number, p: Palette): void {
  ctx.fillStyle = p.surface0
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  const r = tileDiscs(tile).badge.r
  ctx.arc(cx, cy, r, 0, TAU)
  ctx.fill()
  ctx.stroke()
  drawIcon(ctx, icon, cx, cy, r * 1.4, color)
}

/** Status badges (icon plus ring colour, never colour alone). `ok` and `idle` draw nothing. */
function statusBadge(status: BuildingStatus, p: Palette): { icon: IconName; color: string } | null {
  switch (status) {
    case 'blocked':
      return { icon: 'blocked', color: p.bad }
    case 'dormant':
      return { icon: 'dormant', color: p.warn }
    case 'noRecipe':
      return { icon: 'noRecipe', color: p.warn }
    case 'empty':
      return { icon: 'empty', color: p.textMuted }
    default:
      return null
  }
}

// ------------------------------------------------------------------ static layer: floor, deposits

function paintFloorTile(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, p: Palette): void {
  const px = x * tile
  const py = y * tile
  const base = (x + y) % 2 === 1 ? p.floorB : p.floorA
  if (p.id === 'mire') {
    // Wet loam: a soft radial pool per tile, spore specks, an occasional ripple.
    const g = ctx.createRadialGradient(px + tile * 0.5, py + tile * 0.5, tile * 0.05, px + tile * 0.5, py + tile * 0.5, tile * 0.75)
    g.addColorStop(0, p.floorB)
    g.addColorStop(1, p.floorA)
    ctx.fillStyle = base
    ctx.fillRect(px, py, tile, tile)
    ctx.fillStyle = g
    ctx.fillRect(px, py, tile, tile)
    const specks = 3 + Math.floor(hash2(x, y, 1) * 3)
    ctx.fillStyle = p.floorCrack
    ctx.globalAlpha = 0.35
    for (let i = 0; i < specks; i += 1) {
      const sx = px + tile * (0.1 + 0.8 * hash2(x, y, 10 + i))
      const sy = py + tile * (0.1 + 0.8 * hash2(x, y, 20 + i))
      ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2)
    }
    ctx.globalAlpha = 1
    if (hash2(x, y, 2) < 1 / 7) {
      ctx.strokeStyle = p.floorLine
      ctx.globalAlpha = 0.6
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.ellipse(px + tile * 0.5, py + tile * 0.5, tile * 0.28, tile * 0.16, 0, 0, TAU)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    return
  }
  if (p.id === 'rime') {
    paintSaltPan(ctx, x, y, tile, base, p)
    return
  }
  // Ember: basalt plates with lightness jitter, grout lines, cracks and the odd ember fleck.
  ctx.fillStyle = base
  ctx.fillRect(px, py, tile, tile)
  const j = (hash2(x, y, 3) - 0.5) * 0.06
  ctx.fillStyle = j > 0 ? `rgba(255,255,255,${j})` : `rgba(0,0,0,${-j})`
  ctx.fillRect(px, py, tile, tile)
  ctx.strokeStyle = p.floorLine
  ctx.globalAlpha = 0.45
  ctx.lineWidth = 1
  ctx.strokeRect(px + 0.5, py + 0.5, tile - 1, tile - 1)
  ctx.globalAlpha = 1
  if (hash2(x, y, 4) < 1 / 3) {
    const x0 = px + tile * (0.15 + 0.3 * hash2(x, y, 5))
    const y0 = py + tile * (0.15 + 0.3 * hash2(x, y, 6))
    ctx.strokeStyle = p.floorCrack
    ctx.globalAlpha = 0.3
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.lineTo(x0 + tile * (0.1 + 0.15 * hash2(x, y, 7)), y0 + tile * 0.1)
    ctx.lineTo(x0 + tile * (0.2 + 0.2 * hash2(x, y, 8)), y0 + tile * (0.2 + 0.2 * hash2(x, y, 9)))
    ctx.stroke()
    ctx.globalAlpha = 1
  }
  if (hash2(x, y, 11) < 1 / 9) {
    ctx.fillStyle = p.floorCrack
    ctx.globalAlpha = 0.85
    ctx.fillRect(Math.round(px + tile * (0.2 + 0.6 * hash2(x, y, 12))), Math.round(py + tile * (0.2 + 0.6 * hash2(x, y, 13))), 2, 2)
    ctx.globalAlpha = 1
  }
}

/**
 * Rime: a pale cracked salt pan. Each tile has a faint crust and four cracks running to points on its
 * edges; an edge point is hashed from the edge itself, so cracks join across neighbouring tiles.
 */
function paintSaltPan(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, base: string, p: Palette): void {
  const px = x * tile
  const py = y * tile
  ctx.fillStyle = base
  ctx.fillRect(px, py, tile, tile)
  ctx.fillStyle = withAlpha(p.floorCrack, 0.02 + 0.04 * hash2(x, y, 3))
  ctx.fillRect(px, py, tile, tile)
  const at = (h: number): number => 0.25 + 0.5 * h
  const cx = px + tile * (0.35 + 0.3 * hash2(x, y, 4))
  const cy = py + tile * (0.35 + 0.3 * hash2(x, y, 5))
  const ends: [number, number][] = [
    [px + tile * at(hash2(x, y, 6)), py],
    [px + tile * at(hash2(x, y + 1, 6)), py + tile],
    [px, py + tile * at(hash2(x, y, 7))],
    [px + tile, py + tile * at(hash2(x + 1, y, 7))],
  ]
  ctx.strokeStyle = withAlpha(p.floorCrack, 0.2)
  ctx.lineWidth = 1
  ctx.beginPath()
  for (const [ex, ey] of ends) {
    ctx.moveTo(cx, cy)
    ctx.lineTo(ex, ey)
  }
  ctx.stroke()
  ctx.fillStyle = withAlpha(p.floorCrack, 0.45)
  for (let i = 0; i < 2; i += 1) {
    const sx = px + tile * (0.12 + 0.76 * hash2(x, y, 10 + i))
    const sy = py + tile * (0.12 + 0.76 * hash2(x, y, 20 + i))
    ctx.fillRect(Math.round(sx), Math.round(sy), 2, 2)
  }
}

/** Deposit art: brass corner brackets, strata / zigzag / mushroom caps / salt crystals, and an item icon bottom-right. */
function paintDeposit(ctx: CanvasRenderingContext2D, item: string, x: number, y: number, tile: number, p: Palette): void {
  const px = x * tile
  const py = y * tile
  ctx.save()
  ctx.beginPath()
  ctx.rect(px + 3, py + 3, tile - 6, tile - 6)
  ctx.clip()
  ctx.lineCap = 'round'
  switch (item) {
    case 'coal': {
      for (let i = 0; i < 3; i += 1) {
        const dy = tile * (0.28 + 0.2 * i)
        ctx.strokeStyle = p.itemCoal
        ctx.lineWidth = tile * 0.13
        ctx.beginPath()
        ctx.moveTo(px + tile * 0.1, py + dy + tile * 0.2)
        ctx.lineTo(px + tile * 0.9, py + dy - tile * 0.2)
        ctx.stroke()
        ctx.strokeStyle = p.glow
        ctx.globalAlpha = 0.75
        ctx.lineWidth = Math.max(1, tile / 28)
        ctx.beginPath()
        ctx.moveTo(px + tile * 0.1, py + dy + tile * 0.2 - tile * 0.07)
        ctx.lineTo(px + tile * 0.9, py + dy - tile * 0.2 - tile * 0.07)
        ctx.stroke()
        ctx.globalAlpha = 1
      }
      break
    }
    case 'ore': {
      const pts: [number, number][] = [
        [0.12, 0.62],
        [0.3, 0.36],
        [0.48, 0.64],
        [0.66, 0.34],
        [0.88, 0.58],
      ]
      for (const [dyOff, color, w] of [
        [0, p.itemOre, 3],
        [-1.5, p.text, 1],
      ] as const) {
        ctx.strokeStyle = color
        ctx.lineWidth = w
        ctx.globalAlpha = color === p.text ? 0.8 : 1
        ctx.beginPath()
        pts.forEach(([ux, uy], i) => {
          if (i === 0) ctx.moveTo(px + tile * ux, py + tile * uy + dyOff)
          else ctx.lineTo(px + tile * ux, py + tile * uy + dyOff)
        })
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      break
    }
    case 'spores': {
      const caps = 5 + Math.floor(hash2(x, y, 40) * 3)
      for (let i = 0; i < caps; i += 1) {
        const cx = px + tile * (0.2 + 0.6 * hash2(x, y, 41 + i))
        const cy = py + tile * (0.35 + 0.4 * hash2(x, y, 51 + i))
        const r = tile * (0.06 + 0.04 * hash2(x, y, 61 + i))
        ctx.fillStyle = withAlpha(p.itemSpores, 0.16)
        ctx.beginPath()
        ctx.arc(cx, cy - r * 0.4, r * 2.2, 0, TAU)
        ctx.fill()
        ctx.strokeStyle = p.itemSpores
        ctx.lineWidth = Math.max(1, tile / 28)
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx, cy + r * 1.3)
        ctx.stroke()
        ctx.fillStyle = p.itemSpores
        ctx.beginPath()
        ctx.arc(cx, cy, r, Math.PI, 0)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    case 'salt': {
      // A clump of cubic crystals on a soft halo, one facet line each.
      ctx.fillStyle = withAlpha(p.itemSalt, 0.1)
      ctx.beginPath()
      ctx.arc(px + tile * 0.48, py + tile * 0.52, tile * 0.34, 0, TAU)
      ctx.fill()
      const crystals = 4 + Math.floor(hash2(x, y, 70) * 3)
      for (let i = 0; i < crystals; i += 1) {
        const s = tile * (0.11 + 0.08 * hash2(x, y, 71 + i))
        ctx.save()
        ctx.translate(px + tile * (0.24 + 0.46 * hash2(x, y, 81 + i)), py + tile * (0.26 + 0.46 * hash2(x, y, 91 + i)))
        ctx.rotate(hash2(x, y, 101 + i) * Math.PI)
        ctx.fillStyle = withAlpha(p.itemSalt, 0.85)
        ctx.fillRect(-s / 2, -s / 2, s, s)
        ctx.strokeStyle = p.itemOutline
        ctx.lineWidth = 1
        ctx.strokeRect(-s / 2, -s / 2, s, s)
        ctx.beginPath()
        ctx.moveTo(-s / 2, -s / 2)
        ctx.lineTo(s / 2, s / 2)
        ctx.strokeStyle = withAlpha(p.itemOutline, 0.4)
        ctx.stroke()
        ctx.restore()
      }
      break
    }
    default: {
      drawIcon(ctx, 'noRecipe', px + tile / 2, py + tile / 2, tile * 0.4, p.textMuted)
      break
    }
  }
  ctx.restore()
  // Brass corner brackets mark the tile as a deposit even without colour.
  ctx.strokeStyle = p.brass
  ctx.lineWidth = 2
  ctx.lineCap = 'butt'
  const a = 2.5
  const l = tile * 0.24
  ctx.beginPath()
  ctx.moveTo(px + a, py + a + l)
  ctx.lineTo(px + a, py + a)
  ctx.lineTo(px + a + l, py + a)
  ctx.moveTo(px + tile - a - l, py + a)
  ctx.lineTo(px + tile - a, py + a)
  ctx.lineTo(px + tile - a, py + a + l)
  ctx.moveTo(px + a, py + tile - a - l)
  ctx.lineTo(px + a, py + tile - a)
  ctx.lineTo(px + a + l, py + tile - a)
  ctx.moveTo(px + tile - a - l, py + tile - a)
  ctx.lineTo(px + tile - a, py + tile - a)
  ctx.lineTo(px + tile - a, py + tile - a - l)
  ctx.stroke()
  // Item icon on a small plate, bottom-right.
  const ix = px + tile * 0.79
  const iy = py + tile * 0.79
  ctx.fillStyle = withAlpha(p.surface0, 0.85)
  ctx.beginPath()
  ctx.arc(ix, iy, tile * 0.14, 0, TAU)
  ctx.fill()
  drawIcon(ctx, itemIconName(item), ix, iy, tile * 0.2, itemColor(item, p))
}

function paintStatic(ctx: CanvasRenderingContext2D, planet: PlanetState, tile: number, p: Palette): void {
  const { width, height } = planet.size
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) paintFloorTile(ctx, x, y, tile, p)
  for (const d of planet.deposits) paintDeposit(ctx, d.item, d.x, d.y, tile, p)
}

// ------------------------------------------------------------------ belts (tendons)

/** Tube segment in a frame where the tube points toward -y: from `top` to `bottom` (in tiles). */
function tubeSegment(ctx: CanvasRenderingContext2D, tile: number, p: Palette, top: number, bottom: number): void {
  const x0 = -tile * TUBE_HALF
  const w = tile * TUBE_HALF * 2
  ctx.fillStyle = p.beltSheath
  ctx.fillRect(x0, tile * top, w, tile * (bottom - top))
  const g = ctx.createLinearGradient(x0, 0, x0 + w, 0)
  g.addColorStop(0, withAlpha(p.beltEdge, 0))
  g.addColorStop(0.5, withAlpha(p.beltEdge, 0.18))
  g.addColorStop(1, withAlpha(p.beltEdge, 0))
  ctx.fillStyle = g
  ctx.fillRect(x0, tile * top, w, tile * (bottom - top))
  // Edge lines only (no end caps) so neighbouring tubes read as one strip; they carry the 3:1.
  ctx.strokeStyle = p.beltEdge
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x0, tile * top)
  ctx.lineTo(x0, tile * bottom)
  ctx.moveTo(x0 + w, tile * top)
  ctx.lineTo(x0 + w, tile * bottom)
  ctx.stroke()
}

function clampBand(ctx: CanvasRenderingContext2D, tile: number, p: Palette, y: number): void {
  const h = tile * 0.07
  const x = -tile * 0.31
  const w = tile * 0.62
  ctx.fillStyle = p.brass
  ctx.fillRect(x, tile * y - h / 2, w, h)
  ctx.strokeStyle = p.brassLo
  ctx.lineWidth = 1
  ctx.strokeRect(x + 0.5, tile * y - h / 2 + 0.5, w - 1, h - 1)
}

/** A belt is clamped where it meets a node; running on into a belt or a mouth's back is the same tube. */
function clampsFront(front: Building | undefined, dir: Dir): boolean {
  return front !== undefined && front.kind !== 'belt' && !(front.kind === 'burrow' && front.dir === dir)
}

/** Belt tube without ribs (ribs and stall overlays are per-frame). Also used for ghosts. */
function drawBeltBody(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => Building | undefined, b: Extract<Building, { kind: 'belt' }>, tile: number, p: Palette): void {
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((b.dir * Math.PI) / 2)
  const bend = beltBend(at, b.x, b.y, b.dir)
  const front = at(b.x + DX[b.dir], b.y + DY[b.dir])
  const backDir = ((b.dir + 2) % 4) as Dir
  const back = at(b.x + DX[backDir], b.y + DY[backDir])
  if (bend !== 0) {
    ctx.scale(bend === -1 ? 1 : -1, 1)
    const rIn = tile * (0.5 - TUBE_HALF)
    const rOut = tile * (0.5 + TUBE_HALF)
    ctx.beginPath()
    ctx.arc(-tile / 2, -tile / 2, rOut, 0, Math.PI / 2)
    ctx.arc(-tile / 2, -tile / 2, rIn, Math.PI / 2, 0, true)
    ctx.closePath()
    ctx.fillStyle = p.beltSheath
    ctx.fill()
    ctx.beginPath()
    ctx.arc(-tile / 2, -tile / 2, tile * 0.5, 0, Math.PI / 2)
    ctx.strokeStyle = withAlpha(p.beltEdge, 0.18)
    ctx.lineWidth = tile * 0.2
    ctx.stroke()
    ctx.strokeStyle = p.beltEdge
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(-tile / 2, -tile / 2, rOut, 0, Math.PI / 2)
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(-tile / 2, -tile / 2, rIn, 0, Math.PI / 2)
    ctx.stroke()
    if (clampsFront(front, b.dir)) clampBand(ctx, tile, p, -0.46)
  } else {
    tubeSegment(ctx, tile, p, -0.5, 0.5)
    if (clampsFront(front, b.dir)) clampBand(ctx, tile, p, -0.46)
    // An exit that runs on into this belt is the same tube.
    if (back !== undefined && back.kind !== 'belt' && !(back.kind === 'burrowExit' && back.dir === b.dir)) clampBand(ctx, tile, p, 0.46)
  }
  ctx.restore()
}

function chevron(ctx: CanvasRenderingContext2D, tile: number): void {
  ctx.beginPath()
  ctx.moveTo(-tile * 0.14, tile * 0.05)
  ctx.lineTo(0, -tile * 0.05)
  ctx.lineTo(tile * 0.14, tile * 0.05)
  ctx.stroke()
}

/** Ribs: 3 chevrons per tile, offset by `phase` ribs along the flow (0 = resting positions). */
function drawRibs(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => Building | undefined, b: Extract<Building, { kind: 'belt' }>, tile: number, p: Palette, phase: number): void {
  const bend = beltBend(at, b.x, b.y, b.dir)
  ctx.save()
  ctx.translate(b.x * tile + tile / 2, b.y * tile + tile / 2)
  ctx.rotate((b.dir * Math.PI) / 2)
  ctx.beginPath()
  ctx.rect(-tile / 2, -tile / 2, tile, tile)
  ctx.clip()
  ctx.strokeStyle = p.beltRib
  ctx.lineWidth = Math.max(1.5, tile / 20)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (bend !== 0) {
    ctx.scale(bend === -1 ? 1 : -1, 1)
    for (let k = 0; k < RIBS_PER_TILE; k += 1) {
      const s = (k + phase) / RIBS_PER_TILE
      const a = (Math.PI / 2) * (1 - s)
      ctx.save()
      ctx.translate(-tile / 2 + tile * 0.5 * Math.cos(a), -tile / 2 + tile * 0.5 * Math.sin(a))
      ctx.rotate(a)
      chevron(ctx, tile * 0.85)
      ctx.restore()
    }
  } else {
    for (let k = 0; k < RIBS_PER_TILE; k += 1) {
      ctx.save()
      ctx.translate(0, tile * (0.5 - (k + phase) / RIBS_PER_TILE))
      chevron(ctx, tile)
      ctx.restore()
    }
  }
  ctx.restore()
}

/** Ribs on the half of a Burrow end that is above ground (back of a mouth, front of an exit). */
function drawBurrowRibs(ctx: CanvasRenderingContext2D, b: BurrowEnd, tile: number, p: Palette, phase: number): void {
  ctx.save()
  ctx.translate(b.x * tile + tile / 2, b.y * tile + tile / 2)
  ctx.rotate((b.dir * Math.PI) / 2)
  ctx.beginPath()
  ctx.rect(-tile / 2, b.kind === 'burrow' ? tile * 0.04 : -tile / 2, tile, tile * 0.46)
  ctx.clip()
  ctx.strokeStyle = p.beltRib
  ctx.lineWidth = Math.max(1.5, tile / 20)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (let k = 0; k < RIBS_PER_TILE; k += 1) {
    ctx.save()
    ctx.translate(0, tile * (0.5 - (k + phase) / RIBS_PER_TILE))
    chevron(ctx, tile)
    ctx.restore()
  }
  ctx.restore()
}

/**
 * A Burrow end: half a belt tube that goes underground. The shapes differ, not just the colour: a mouth is a
 * round arch over its front half, an exit a flat-sided mound over its back half, each with a dark opening
 * toward the tube.
 */
function drawBurrow(ctx: CanvasRenderingContext2D, b: BurrowEnd, tile: number, p: Palette): void {
  ctx.save()
  ctx.translate(b.x * tile + tile / 2, b.y * tile + tile / 2)
  ctx.rotate((b.dir * Math.PI) / 2)
  const mouth = b.kind === 'burrow'
  tubeSegment(ctx, tile, p, mouth ? 0 : -0.5, mouth ? 0.5 : 0)
  ctx.fillStyle = p.beltSheath
  ctx.strokeStyle = p.brass
  ctx.lineWidth = Math.max(2, tile / 16)
  ctx.lineJoin = 'round'
  ctx.beginPath()
  if (mouth) {
    ctx.arc(0, tile * 0.04, tile * 0.4, Math.PI, TAU)
  } else {
    ctx.moveTo(-tile * 0.4, -tile * 0.04)
    ctx.lineTo(tile * 0.4, -tile * 0.04)
    ctx.lineTo(tile * 0.4, tile * 0.16)
    ctx.lineTo(tile * 0.16, tile * 0.4)
    ctx.lineTo(-tile * 0.16, tile * 0.4)
    ctx.lineTo(-tile * 0.4, tile * 0.16)
  }
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.itemOutline
  ctx.beginPath()
  if (mouth) ctx.arc(0, tile * 0.04, tile * 0.22, Math.PI, TAU)
  else ctx.rect(-tile * 0.22, -tile * 0.04, tile * 0.44, tile * 0.16)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

/** Stalled belt: tube pinches at the front, 45-degree hatch in `bad`, and a knot badge. */
function drawStall(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => Building | undefined, b: Extract<Building, { kind: 'belt' }>, tile: number, p: Palette): void {
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  const bend = beltBend(at, b.x, b.y, b.dir)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((b.dir * Math.PI) / 2)
  if (bend !== 0) ctx.scale(bend === -1 ? 1 : -1, 1)
  // Clip to the tube so the hatch stays inside it.
  ctx.beginPath()
  if (bend !== 0) {
    ctx.arc(-tile / 2, -tile / 2, tile * (0.5 + TUBE_HALF), 0, Math.PI / 2)
    ctx.arc(-tile / 2, -tile / 2, tile * (0.5 - TUBE_HALF), Math.PI / 2, 0, true)
    ctx.closePath()
  } else {
    ctx.rect(-tile * TUBE_HALF, -tile / 2, tile * TUBE_HALF * 2, tile)
  }
  ctx.clip()
  ctx.strokeStyle = withAlpha(p.bad, 0.45)
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let d = -tile; d < tile; d += tile / 4) {
    ctx.moveTo(d - tile / 2, tile / 2)
    ctx.lineTo(d + tile / 2, -tile / 2)
  }
  ctx.stroke()
  ctx.restore()
  if (bend === 0) {
    // Pinch from 0.56 to 0.4 wide at the front end.
    ctx.save()
    ctx.translate(cx, cy)
    ctx.rotate((b.dir * Math.PI) / 2)
    ctx.fillStyle = p.floorA
    ctx.strokeStyle = p.beltEdge
    ctx.lineWidth = 1.5
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(s * tile * TUBE_HALF, -tile / 2)
      ctx.lineTo(s * tile * 0.2, -tile / 2)
      ctx.lineTo(s * tile * TUBE_HALF, -tile * 0.36)
      ctx.closePath()
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(s * tile * 0.2, -tile / 2)
      ctx.lineTo(s * tile * TUBE_HALF, -tile * 0.36)
      ctx.stroke()
    }
    ctx.restore()
  }
  drawBadge(ctx, 'blocked', p.bad, b.x * tile + tile * 0.8, b.y * tile + tile * 0.2, tile, p)
}

// ------------------------------------------------------------------ nodes, depots, harness plates

/** Local ports (0 = front, 1 = right, 2 = back, 3 = left, in the building's frame) with a tube stub. */
function nodePorts(kind: BuildingKind): number[] {
  switch (kind) {
    case 'splitter':
      return [1, 2, 3]
    case 'merger':
      return [0, 1, 2, 3]
    case 'filter':
      return [0, 2, 3]
    case 'intake':
      return [1, 2, 3]
    default:
      return []
  }
}

function strokeLines(ctx: CanvasRenderingContext2D, color: string, width: number, lines: [number, number, number, number][], tile: number): void {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.beginPath()
  for (const [x0, y0, x1, y1] of lines) {
    ctx.moveTo(x0 * tile, y0 * tile)
    ctx.lineTo(x1 * tile, y1 * tile)
  }
  ctx.stroke()
}

function bulb(ctx: CanvasRenderingContext2D, tile: number, p: Palette): void {
  const g = ctx.createRadialGradient(-tile * 0.08, -tile * 0.08, tile * 0.02, 0, 0, tile * 0.3)
  g.addColorStop(0, p.beltEdge)
  g.addColorStop(1, p.beltSheath)
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(0, 0, tile * 0.3, 0, TAU)
  ctx.fill()
  ctx.strokeStyle = p.brass
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(0, 0, tile * 0.34, 0, TAU)
  ctx.stroke()
}

function drawNode(ctx: CanvasRenderingContext2D, b: Building, tile: number, p: Palette): void {
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((b.dir * Math.PI) / 2)
  for (const side of nodePorts(b.kind)) {
    ctx.save()
    ctx.rotate((side * Math.PI) / 2)
    tubeSegment(ctx, tile, p, -0.5, 0)
    ctx.restore()
  }
  bulb(ctx, tile, p)
  const lw = Math.max(1.5, tile / 22)
  const ink = withAlpha(p.text, 0.9)
  switch (b.kind) {
    case 'splitter':
      // Y crease: one in from the back, two out left and right.
      strokeLines(ctx, ink, lw, [[0, 0.2, 0, 0.02], [0, 0.02, -0.13, -0.12], [0, 0.02, 0.13, -0.12]], tile)
      break
    case 'merger':
      // Inverted Y: three in, one out the front.
      strokeLines(ctx, ink, lw, [[-0.13, 0.12, 0, -0.02], [0.13, 0.12, 0, -0.02], [0, -0.02, 0, -0.2]], tile)
      break
    case 'filter': {
      // Three-blade iris valve.
      const r = 0.17
      const pts = [0, 1, 2].map((i) => [Math.cos(-Math.PI / 2 + (i * TAU) / 3) * r, Math.sin(-Math.PI / 2 + (i * TAU) / 3) * r] as const)
      strokeLines(ctx, ink, lw, [
        [pts[0][0], pts[0][1], pts[1][0], pts[1][1]],
        [pts[1][0], pts[1][1], pts[2][0], pts[2][1]],
        [pts[2][0], pts[2][1], pts[0][0], pts[0][1]],
      ], tile)
      break
    }
    default:
      break
  }
  ctx.restore()
  if (b.kind === 'filter') {
    // The filtered item sits on the side port; a dash when unset.
    const left = ((b.dir + 3) % 4) as Dir
    const gx = cx + DX[left] * tile * 0.4
    const gy = cy + DY[left] * tile * 0.4
    ctx.fillStyle = p.surface0
    ctx.strokeStyle = p.brass
    ctx.lineWidth = 1.5
    ctx.beginPath()
    ctx.arc(gx, gy, tile * 0.12, 0, TAU)
    ctx.fill()
    ctx.stroke()
    if (b.filterItem === null) {
      ctx.strokeStyle = p.textMuted
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(gx - tile * 0.06, gy)
      ctx.lineTo(gx + tile * 0.06, gy)
      ctx.stroke()
    } else {
      drawIcon(ctx, itemIconName(b.filterItem), gx, gy, tile * 0.17, itemColor(b.filterItem, p))
    }
  }
}

function drawIntake(ctx: CanvasRenderingContext2D, b: Building, tile: number, p: Palette): void {
  ctx.save()
  ctx.translate(b.x * tile + tile / 2, b.y * tile + tile / 2)
  ctx.rotate((b.dir * Math.PI) / 2)
  for (const side of nodePorts('intake')) {
    ctx.save()
    ctx.rotate((side * Math.PI) / 2)
    tubeSegment(ctx, tile, p, -0.5, 0)
    ctx.restore()
  }
  ctx.fillStyle = p.itemOutline
  ctx.beginPath()
  ctx.arc(0, 0, tile * 0.34, 0, TAU)
  ctx.fill()
  // Six brass teeth pointing inward.
  ctx.fillStyle = p.brass
  for (let i = 0; i < 6; i += 1) {
    const a = (i * TAU) / 6 + Math.PI / 6
    const rb = tile * 0.34
    const rt = tile * 0.2
    const da = 0.28
    ctx.beginPath()
    ctx.moveTo(Math.cos(a - da) * rb, Math.sin(a - da) * rb)
    ctx.lineTo(Math.cos(a) * rt, Math.sin(a) * rt)
    ctx.lineTo(Math.cos(a + da) * rb, Math.sin(a + da) * rb)
    ctx.closePath()
    ctx.fill()
  }
  ctx.strokeStyle = p.brassHi
  ctx.lineWidth = 2.5
  ctx.beginPath()
  ctx.arc(0, 0, tile * 0.36, 0, TAU)
  ctx.stroke()
  ctx.restore()
}

function drawDispenser(ctx: CanvasRenderingContext2D, b: Extract<Building, { kind: 'dispenser' }>, tile: number, p: Palette): void {
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((b.dir * Math.PI) / 2)
  // Nozzle first, so the bulb overlaps its root.
  const ng = ctx.createLinearGradient(-tile * 0.09, 0, tile * 0.09, 0)
  ng.addColorStop(0, p.brassHi)
  ng.addColorStop(1, p.brassLo)
  ctx.fillStyle = ng
  ctx.fillRect(-tile * 0.09, -tile * 0.5, tile * 0.18, tile * 0.26)
  ctx.strokeStyle = p.brassLo
  ctx.lineWidth = 1
  ctx.strokeRect(-tile * 0.09 + 0.5, -tile * 0.5 + 0.5, tile * 0.18 - 1, tile * 0.26 - 1)
  bulb(ctx, tile, p)
  ctx.restore()
  if (b.item === null) {
    ctx.strokeStyle = p.textMuted
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(cx - tile * 0.09, cy)
    ctx.lineTo(cx + tile * 0.09, cy)
    ctx.stroke()
  } else {
    drawIcon(ctx, itemIconName(b.item), cx, cy, tile * 0.28, itemColor(b.item, p))
  }
}

/** The altar is the Assessors' tile: square, hairline double rule, pale-gold diamond, no curves, no glow. */
function drawAltar(ctx: CanvasRenderingContext2D, b: Building, tile: number, p: Palette): void {
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  ctx.fillStyle = p.ledgerBg
  ctx.fillRect(cx - tile * 0.42, cy - tile * 0.42, tile * 0.84, tile * 0.84)
  ctx.strokeStyle = p.ledgerRule
  ctx.lineWidth = 1.5
  ctx.strokeRect(cx - tile * 0.4, cy - tile * 0.4, tile * 0.8, tile * 0.8)
  ctx.lineWidth = 1
  ctx.strokeRect(cx - tile * 0.34, cy - tile * 0.34, tile * 0.68, tile * 0.68)
  ctx.fillStyle = p.ledgerInk
  ctx.beginPath()
  ctx.moveTo(cx, cy - tile * 0.17)
  ctx.lineTo(cx + tile * 0.17, cy)
  ctx.lineTo(cx, cy + tile * 0.17)
  ctx.lineTo(cx - tile * 0.17, cy)
  ctx.closePath()
  ctx.fill()
}

/** Rotate into the harness's frame (front = -y) in tile units; caller restores. */
function harnessFrame(ctx: CanvasRenderingContext2D, b: Extract<Building, { kind: 'harness' }>, tile: number): void {
  ctx.save()
  ctx.translate(b.x * tile + tile / 2, b.y * tile + tile / 2)
  ctx.rotate((b.dir * Math.PI) / 2)
  ctx.scale(tile, tile)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
}

function brassDot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, p: Palette): void {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fillStyle = p.brassLo
  ctx.fill()
  ctx.beginPath()
  ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.4, 0, TAU)
  ctx.fillStyle = p.brassHi
  ctx.fill()
}

/** Harness rig (UI_DESIGN 3): open rail, output spout(s), input notches. No plate, so the floor shows. */
function drawHarnessRig(ctx: CanvasRenderingContext2D, b: Extract<Building, { kind: 'harness' }>, tile: number, p: Palette): void {
  const px = 1 / tile
  harnessFrame(ctx, b, tile)
  const spout = (): void => {
    ctx.beginPath()
    ctx.moveTo(-0.17, -0.35)
    ctx.lineTo(0.17, -0.35)
    ctx.lineTo(0.11, -0.5)
    ctx.lineTo(-0.11, -0.5)
    ctx.closePath()
    const g = ctx.createLinearGradient(-0.17, 0, 0.17, 0)
    g.addColorStop(0, p.brassHi)
    g.addColorStop(1, p.brassLo)
    ctx.fillStyle = g
    ctx.fill()
    ctx.strokeStyle = p.brassLo
    ctx.lineWidth = px
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(-0.09, -0.485)
    ctx.lineTo(0.09, -0.485)
    ctx.strokeStyle = p.itemOutline
    ctx.lineWidth = Math.max(2 * px, 0.03)
    ctx.stroke()
  }
  const notch = (): void => {
    ctx.beginPath()
    ctx.moveTo(-0.07, -0.4)
    ctx.lineTo(0.07, -0.4)
    ctx.lineTo(0, -0.31)
    ctx.closePath()
    ctx.fillStyle = p.brassHi
    ctx.fill()
    ctx.strokeStyle = p.brassLo
    ctx.lineWidth = px
    ctx.stroke()
  }
  if (b.tier >= 2) {
    // Half-machine: pipes along both side rails, curving into the spout.
    for (const sx of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(sx * 0.46, 0.3)
      ctx.lineTo(sx * 0.46, -0.3)
      ctx.quadraticCurveTo(sx * 0.46, -0.44, sx * 0.14, -0.44)
      ctx.strokeStyle = p.brassLo
      ctx.lineWidth = Math.max(3 * px, 0.05)
      ctx.stroke()
      ctx.strokeStyle = p.brassHi
      ctx.lineWidth = Math.max(px, 0.018)
      ctx.stroke()
    }
  }
  roundRect(ctx, -0.4, -0.4, 0.8, 0.8, 0.12)
  ctx.strokeStyle = p.brassLo
  ctx.lineWidth = Math.max(3 * px, 0.06)
  ctx.stroke()
  ctx.strokeStyle = p.brassHi
  ctx.lineWidth = Math.max(px, 0.02)
  ctx.stroke()
  if (b.tier >= 2) {
    roundRect(ctx, -0.35, -0.35, 0.7, 0.7, 0.09)
    ctx.strokeStyle = withAlpha(p.brassHi, 0.7)
    ctx.lineWidth = Math.max(px, 0.015)
    ctx.stroke()
  }
  spout()
  // Right, back, left: the right side is a second spout when side2 is on, otherwise an input notch.
  const sides: [number, boolean][] = [
    [Math.PI / 2, b.side2],
    [Math.PI, false],
    [-Math.PI / 2, false],
  ]
  for (const [rot, out] of sides) {
    ctx.save()
    ctx.rotate(rot)
    if (out) spout()
    else notch()
    ctx.restore()
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) brassDot(ctx, sx * 0.365, sy * 0.365, 0.035, p)
  if (b.tier >= 2) for (const sx of [-1, 1]) for (const sy of [-1, 1]) brassDot(ctx, sx * 0.22, sy * 0.4, 0.028, p)
  if (b.tier === 3) {
    // Feed tube: a hopper on the back-left corner and a pipe leaning in toward the creature's mouth.
    ctx.beginPath()
    ctx.moveTo(-0.34, 0.34)
    ctx.quadraticCurveTo(-0.34, 0.12, -0.17, 0.1)
    ctx.strokeStyle = p.brassLo
    ctx.lineWidth = Math.max(4 * px, 0.085)
    ctx.stroke()
    ctx.strokeStyle = p.brassHi
    ctx.lineWidth = Math.max(1.5 * px, 0.035)
    ctx.stroke()
    brassDot(ctx, -0.34, 0.34, 0.1, p)
    brassDot(ctx, -0.34, 0.34, 0.045, p)
  }
  ctx.restore()
}

/** Brass clamps hooked over the creature's flanks, drawn per frame on top of it; swung open when empty. */
function drawClamps(ctx: CanvasRenderingContext2D, b: Extract<Building, { kind: 'harness' }>, tile: number, p: Palette, open: boolean): void {
  const px = 1 / tile
  harnessFrame(ctx, b, tile)
  for (const sx of [-1, 1]) {
    for (const y of [-0.12, 0.16]) {
      ctx.beginPath()
      ctx.moveTo(sx * 0.4, y)
      if (open) ctx.quadraticCurveTo(sx * 0.42, y - 0.08, sx * 0.36, y - 0.13)
      else ctx.quadraticCurveTo(sx * 0.3, y - 0.09, sx * 0.2, y + 0.05)
      ctx.strokeStyle = p.brassLo
      ctx.lineWidth = Math.max(3.5 * px, 0.07)
      ctx.stroke()
      ctx.strokeStyle = p.brassHi
      ctx.lineWidth = Math.max(1.2 * px, 0.025)
      ctx.stroke()
      brassDot(ctx, sx * 0.4, y, 0.04, p)
    }
  }
  ctx.restore()
}

/** The trap's fixed body (cached with the structure layer): a small cage with a snare hoop. No state in here. */
function drawTrapBody(ctx: CanvasRenderingContext2D, b: Building, tile: number, p: Palette): void {
  const x = b.x * tile
  const y = b.y * tile
  const cx = x + tile / 2
  roundRect(ctx, x + tile * 0.16, y + tile * 0.2, tile * 0.68, tile * 0.6, tile * 0.1)
  ctx.fillStyle = p.surface1
  ctx.fill()
  ctx.strokeStyle = p.brass
  ctx.lineWidth = Math.max(1.5, tile / 22)
  ctx.stroke()
  // Cage bars.
  ctx.strokeStyle = withAlpha(p.textMuted, 0.7)
  ctx.lineWidth = Math.max(1, tile / 30)
  ctx.beginPath()
  for (const f of [0.36, 0.5, 0.64]) {
    ctx.moveTo(x + tile * f, y + tile * 0.24)
    ctx.lineTo(x + tile * f, y + tile * 0.76)
  }
  ctx.stroke()
  // Snare hoop on top.
  ctx.strokeStyle = p.brassHi
  ctx.lineWidth = Math.max(1.5, tile / 20)
  ctx.beginPath()
  ctx.arc(cx, y + tile * 0.2, tile * 0.1, Math.PI, TAU)
  ctx.stroke()
}

/** Per-frame trap state: catch ring or dashed ring, bait glyph, buffer pips. Needs `drawTrapBody` underneath. */
function drawTrapState(ctx: CanvasRenderingContext2D, b: Extract<Building, { kind: 'trap' }>, tile: number, p: Palette, defs: Defs): void {
  const look = trapLook(b, defs.tuning.trap)
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  const lw = Math.max(2, tile * 0.06)
  const r = tile * 0.46
  ctx.save()
  ctx.lineWidth = lw
  if (look.ring === 'dashed') {
    ctx.strokeStyle = p.textMuted
    ctx.setLineDash([tile * 0.1, tile * 0.08])
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.stroke()
  } else {
    ctx.strokeStyle = withAlpha(p.textMuted, 0.45)
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.stroke()
    if (look.progress > 0) {
      ctx.strokeStyle = look.badge === 'penFull' ? p.warn : p.good
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + TAU * look.progress)
      ctx.stroke()
    }
  }
  ctx.restore()
  // Bait glyph on a disc, so it reads over the bars.
  if (look.bait !== null) {
    ctx.fillStyle = withAlpha(p.surface0, 0.9)
    ctx.beginPath()
    ctx.arc(cx, cy - tile * 0.04, tile * 0.17, 0, TAU)
    ctx.fill()
    drawIcon(ctx, itemIconName(look.bait), cx, cy - tile * 0.04, tile * 0.26, itemColor(look.bait, p))
  }
  // Buffer pips: filled = bait held.
  if (look.pips > 0) {
    const s = Math.max(2, tile * 0.085)
    const gap = Math.max(1, tile * 0.025)
    const w = look.pips * s + (look.pips - 1) * gap
    const px = cx - w / 2
    const py = cy + tile * 0.27
    ctx.lineWidth = 1
    ctx.strokeStyle = p.itemOutline
    for (let i = 0; i < look.pips; i += 1) {
      const filled = i < look.filled
      ctx.fillStyle = filled && look.bait !== null ? itemColor(look.bait, p) : p.surface0
      ctx.fillRect(px + i * (s + gap), py, s, s)
      ctx.strokeRect(px + i * (s + gap) + 0.5, py + 0.5, s - 1, s - 1)
    }
  }
}

/** Neutral stand-in for kinds this renderer does not know yet. */
function drawPlaceholder(ctx: CanvasRenderingContext2D, b: Building, tile: number, p: Palette): void {
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  roundRect(ctx, b.x * tile + tile * 0.1, b.y * tile + tile * 0.1, tile * 0.8, tile * 0.8, tile * 0.1)
  ctx.fillStyle = p.surface1
  ctx.fill()
  ctx.strokeStyle = p.textMuted
  ctx.lineWidth = 1.5
  ctx.setLineDash([4, 3])
  ctx.stroke()
  ctx.setLineDash([])
  drawIcon(ctx, 'noRecipe', cx, cy, tile * 0.4, p.textMuted)
}

/** Non-belt building body (structure layer and ghosts). */
function drawBuildingBody(ctx: CanvasRenderingContext2D, b: Building, tile: number, p: Palette): void {
  switch (b.kind) {
    case 'splitter':
    case 'merger':
    case 'filter':
      drawNode(ctx, b, tile, p)
      break
    case 'intake':
      drawIntake(ctx, b, tile, p)
      break
    case 'dispenser':
      drawDispenser(ctx, b, tile, p)
      break
    case 'altar':
      drawAltar(ctx, b, tile, p)
      break
    case 'harness':
      drawHarnessRig(ctx, b, tile, p)
      break
    case 'trap':
      drawTrapBody(ctx, b, tile, p)
      break
    case 'burrow':
    case 'burrowExit':
      drawBurrow(ctx, b, tile, p)
      break
    default:
      drawPlaceholder(ctx, b, tile, p)
      break
  }
}

function paintStructure(ctx: CanvasRenderingContext2D, planet: PlanetState, at: (x: number, y: number) => Building | undefined, tile: number, p: Palette): void {
  for (const b of planet.buildings) {
    if (b.kind === 'belt') drawBeltBody(ctx, at, b, tile, p)
  }
  for (const b of planet.buildings) {
    if (b.kind !== 'belt') drawBuildingBody(ctx, b, tile, p)
  }
}

// ------------------------------------------------------------------ creatures

type Env = {
  tile: number
  p: Palette
  t: number
  layers: LayerCache
  dpr: number
}

type Brush = { K: number; hollow: boolean; p: Palette; rim: CanvasGradient }

/** Fill the current path as a body part: solid with a top-left rim, or an outline when hollow. */
function paintBody(ctx: CanvasRenderingContext2D, br: Brush): void {
  if (br.hollow) {
    ctx.lineWidth = 1.5 / br.K
    ctx.strokeStyle = br.p.textFaint
    ctx.stroke()
    return
  }
  ctx.fillStyle = br.p.creatureBody
  ctx.fill()
  // Full warm outline so the body reads on the bare floor (no plate behind it since the rig change).
  ctx.lineWidth = 1.5 / br.K
  ctx.strokeStyle = withAlpha(br.p.creatureRim, 0.45)
  ctx.stroke()
  ctx.lineWidth = 1 / br.K
  ctx.strokeStyle = br.rim
  ctx.globalAlpha = 0.4
  ctx.stroke()
  ctx.globalAlpha = 1
}

/** Bone-coloured detail (snout, claws, eye dots): solid, or an outline when hollow. */
function paintBone(ctx: CanvasRenderingContext2D, br: Brush): void {
  if (br.hollow) {
    ctx.lineWidth = 1.2 / br.K
    ctx.strokeStyle = br.p.textFaint
    ctx.stroke()
  } else {
    ctx.fillStyle = br.p.text
    ctx.fill()
  }
}

function strokeBone(ctx: CanvasRenderingContext2D, br: Brush): void {
  ctx.lineCap = 'round'
  ctx.lineWidth = 1.6 / br.K
  ctx.strokeStyle = br.hollow ? br.p.textFaint : br.p.text
  ctx.stroke()
}

function ellipse(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, rot = 0): void {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU)
}

/** Species silhouettes in tile units, centred, facing -y. `a` is the (already rate-scaled) animation clock in ms. */
function drawSpecies(ctx: CanvasRenderingContext2D, species: string, a: number, br: Brush): void {
  const p = br.p
  const rad = (deg: number): number => (deg * Math.PI) / 180
  switch (species) {
    case 'mole': {
      ellipse(ctx, 0, 0.04, 0.26, 0.3)
      paintBody(ctx, br)
      ctx.beginPath()
      ctx.arc(0, -0.24, 0.14, 0, TAU)
      paintBody(ctx, br)
      ctx.beginPath()
      ctx.moveTo(-0.06, -0.34)
      ctx.lineTo(0.06, -0.34)
      ctx.lineTo(0, -0.43)
      ctx.closePath()
      paintBone(ctx, br)
      for (const s of [-1, 1]) {
        ctx.save()
        ctx.translate(s * 0.22, -0.18)
        ctx.rotate(rad(12) * Math.sin(a * 0.008 + (s < 0 ? Math.PI : 0)))
        ctx.beginPath()
        for (const ang of [-0.5, 0, 0.5]) {
          ctx.moveTo(0, 0)
          ctx.lineTo(Math.sin(ang) * 0.14, -Math.cos(ang) * 0.14)
        }
        strokeBone(ctx, br)
        ctx.restore()
      }
      break
    }
    case 'beetle': {
      ctx.beginPath()
      for (const s of [-1, 1]) {
        for (const y of [-0.12, 0.05, 0.2]) {
          ctx.moveTo(s * 0.2, y)
          ctx.lineTo(s * 0.38, y + (y > 0 ? 0.07 : -0.05))
        }
      }
      ctx.lineCap = 'round'
      ctx.lineWidth = 1.5 / br.K
      ctx.strokeStyle = br.hollow ? p.textFaint : withAlpha(p.creatureRim, 0.7)
      ctx.stroke()
      ellipse(ctx, 0, 0, 0.24, 0.3)
      paintBody(ctx, br)
      ctx.beginPath()
      ctx.moveTo(0, -0.28)
      ctx.lineTo(0, 0.3)
      ctx.lineWidth = 1 / br.K
      ctx.strokeStyle = br.hollow ? p.textFaint : withAlpha(p.creatureRim, 0.55)
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(0, -0.3, 0.12, Math.PI, TAU)
      ctx.closePath()
      paintBody(ctx, br)
      ctx.beginPath()
      ctx.arc(-0.07, -0.42, 0.05, rad(100), rad(280))
      ctx.moveTo(0.07 + 0.05 * Math.cos(rad(260)), -0.42 + 0.05 * Math.sin(rad(260)))
      ctx.arc(0.07, -0.42, 0.05, rad(260), rad(80), true)
      strokeBone(ctx, br)
      if (!br.hollow) {
        ctx.globalAlpha = 0.6 + 0.4 * (0.5 + 0.5 * Math.sin(a * 0.006))
        ctx.fillStyle = p.glow
        ctx.beginPath()
        ctx.arc(0, 0.2, 0.06, 0, TAU)
        ctx.fill()
        ctx.globalAlpha = 1
      }
      break
    }
    case 'grub': {
      const segs: [number, number][] = [
        [0.15, 0.2],
        [0.14, 0.06],
        [0.12, -0.08],
        [0.1, -0.2],
      ]
      segs.forEach(([r, y], i) => {
        ctx.beginPath()
        ctx.arc(0, y + Math.sin(a * 0.004 + i) * 0.02, r, 0, TAU)
        paintBody(ctx, br)
      })
      const hy = -0.22 + Math.sin(a * 0.004 + 3) * 0.02
      ctx.beginPath()
      ctx.arc(-0.035, hy, 0.02, 0, TAU)
      ctx.moveTo(0.055, hy)
      ctx.arc(0.035, hy, 0.02, 0, TAU)
      paintBone(ctx, br)
      break
    }
    case 'moth': {
      const flap = 1 - 0.075 * (1 + Math.sin(a * 0.012))
      ctx.save()
      ctx.scale(flap, 1)
      for (const s of [-1, 1]) {
        ellipse(ctx, s * 0.17, -0.05, 0.26, 0.14, s * rad(-35))
        paintBody(ctx, br)
        ellipse(ctx, s * 0.12, 0.14, 0.16, 0.1, s * rad(20))
        paintBody(ctx, br)
        if (!br.hollow) {
          ctx.fillStyle = p.glow
          ctx.beginPath()
          ctx.arc(s * 0.22, -0.07, 0.035, 0, TAU)
          ctx.fill()
        }
      }
      ctx.restore()
      ellipse(ctx, 0, 0, 0.06, 0.24)
      paintBody(ctx, br)
      ctx.beginPath()
      for (const s of [-1, 1]) {
        ctx.moveTo(s * 0.03, -0.22)
        ctx.lineTo(s * 0.13, -0.42)
        ctx.moveTo(s * 0.08, -0.32)
        ctx.lineTo(s * 0.14, -0.3)
        ctx.moveTo(s * 0.1, -0.37)
        ctx.lineTo(s * 0.17, -0.36)
      }
      strokeBone(ctx, br)
      break
    }
    case 'snail': {
      // Long foot, coiled shell behind, two eye stalks towards the front.
      ellipse(ctx, 0, -0.01, 0.13, 0.34)
      paintBody(ctx, br)
      ctx.beginPath()
      for (const s of [-1, 1]) {
        const sway = Math.sin(a * 0.004 + s) * 0.025
        ctx.moveTo(s * 0.05, -0.28)
        ctx.lineTo(s * 0.13 + sway, -0.43)
      }
      strokeBone(ctx, br)
      for (const s of [-1, 1]) {
        ctx.beginPath()
        ctx.arc(s * 0.13 + Math.sin(a * 0.004 + s) * 0.025, -0.43, 0.035, 0, TAU)
        paintBone(ctx, br)
      }
      ctx.beginPath()
      ctx.arc(0, 0.11, 0.25, 0, TAU)
      paintBody(ctx, br)
      ctx.beginPath()
      ctx.arc(0, 0.11, 0.17, rad(-90), rad(180))
      ctx.arc(0.035, 0.11, 0.095, rad(180), rad(450))
      ctx.lineWidth = 1.2 / br.K
      ctx.strokeStyle = br.hollow ? p.textFaint : withAlpha(p.creatureRim, 0.65)
      ctx.stroke()
      if (!br.hollow) {
        ctx.fillStyle = p.glow
        ctx.beginPath()
        ctx.arc(0.02, 0.13, 0.035, 0, TAU)
        ctx.fill()
      }
      break
    }
    case 'spider': {
      ctx.beginPath()
      for (const s of [-1, 1]) {
        ;[-0.26, -0.08, 0.14, 0.32].forEach((y, i) => {
          const step = Math.sin(a * 0.01 + i * 2 + (s < 0 ? Math.PI : 0)) * 0.02
          ctx.moveTo(s * 0.05, -0.12 + i * 0.03)
          ctx.lineTo(s * 0.27, y - 0.07 + step)
          ctx.lineTo(s * 0.4, y + 0.04 + step)
        })
      }
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      ctx.lineWidth = 1.5 / br.K
      ctx.strokeStyle = br.hollow ? p.textFaint : withAlpha(p.creatureRim, 0.7)
      ctx.stroke()
      ellipse(ctx, 0, 0.14, 0.19, 0.22)
      paintBody(ctx, br)
      ctx.beginPath()
      ctx.arc(0, -0.17, 0.12, 0, TAU)
      paintBody(ctx, br)
      ctx.beginPath()
      for (const s of [-1, 1]) {
        ctx.moveTo(s * 0.04, -0.28)
        ctx.quadraticCurveTo(s * 0.11, -0.38, s * 0.02, -0.41)
      }
      strokeBone(ctx, br)
      if (!br.hollow) {
        ctx.fillStyle = p.glow
        ctx.beginPath()
        ctx.moveTo(0, 0.05)
        ctx.lineTo(0.055, 0.14)
        ctx.lineTo(0, 0.23)
        ctx.lineTo(-0.055, 0.14)
        ctx.closePath()
        ctx.fill()
      }
      break
    }
    default: {
      ctx.beginPath()
      ctx.arc(0, 0, 0.25, 0, TAU)
      paintBody(ctx, br)
      break
    }
  }
}

function drawFeedRing(ctx: CanvasRenderingContext2D, cx: number, cy: number, segs: number, tile: number, p: Palette): void {
  const gap = (10 * Math.PI) / 180
  ctx.lineWidth = 2.5
  ctx.lineCap = 'butt'
  for (let i = 0; i < FEED_SEGMENTS; i += 1) {
    const start = -Math.PI / 2 + (i * Math.PI) / 2 + gap / 2
    const end = start + Math.PI / 2 - gap
    const lit = i < segs
    // Empty arcs are dark (the plate beneath is brass); dashed when nothing is left at all.
    ctx.strokeStyle = lit ? p.glow : withAlpha(p.itemOutline, 0.8)
    ctx.setLineDash(segs === 0 ? [3, 3] : [])
    ctx.beginPath()
    ctx.arc(cx, cy, tile * 0.46, start, end)
    ctx.stroke()
  }
  ctx.setLineDash([])
}

function drawCreature(ctx: CanvasRenderingContext2D, b: Extract<Building, { kind: 'harness' }>, c: Creature, hv: HungerVisual, segs: number, env: Env, reduced: boolean): void {
  const { tile, p, t } = env
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  if (hv.glowAlpha > 0) {
    const breathe = reduced ? 0 : hv.breathe * Math.sin((t * TAU) / 2400)
    const r = hv.glowRadius * (1 + breathe)
    const irregular = hv.irregular && !reduced ? 0.75 + 0.25 * Math.sin(t * 0.0011) * Math.sin(t * 0.0027 + 1) : 1
    ctx.globalAlpha = hv.glowAlpha * irregular
    ctx.drawImage(env.layers.glow(p.glow, tile, env.dpr), cx - r * tile, cy - r * tile, 2 * r * tile, 2 * r * tile)
    ctx.globalAlpha = 1
  }
  const K = tile * 0.95
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((b.dir * Math.PI) / 2)
  if (hv.hollow) {
    ctx.rotate((20 * Math.PI) / 180)
    ctx.scale(0.85, 0.85)
  }
  ctx.scale(K, K)
  const rim = ctx.createLinearGradient(-0.3, -0.3, 0.25, 0.25)
  rim.addColorStop(0, p.creatureRim)
  rim.addColorStop(0.6, withAlpha(p.creatureRim, 0))
  const working = b.status === 'ok'
  drawSpecies(ctx, c.species, working ? t * hv.animRate : 0, { K, hollow: hv.hollow, p, rim })
  ctx.restore()
  drawFeedRing(ctx, cx, cy, segs, tile, p)
}

// ------------------------------------------------------------------ items

/** One item in the 0.18-tile radius, outlined 1.5px. Shapes differ per item. */
export function drawItem(ctx: CanvasRenderingContext2D, type: string, cx: number, cy: number, tile: number, p: Palette): void {
  const r = tile * 0.18
  ctx.save()
  ctx.translate(cx, cy)
  ctx.scale(r, r)
  ctx.lineWidth = 1.5 / r
  ctx.lineJoin = 'round'
  ctx.strokeStyle = p.itemOutline
  const poly = (pts: [number, number][]): void => {
    ctx.beginPath()
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
    ctx.closePath()
  }
  switch (type) {
    case 'coal': {
      poly([[-0.85, -0.05], [-0.45, -0.9], [0.5, -0.8], [0.95, 0.1], [0.15, 0.95], [-0.7, 0.6]])
      ctx.fillStyle = p.itemCoal
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.arc(0, 0, 0.62, Math.PI * 1.08, Math.PI * 1.6)
      ctx.strokeStyle = p.itemCoalRim
      ctx.lineWidth = 1.2 / r
      ctx.stroke()
      break
    }
    case 'ore': {
      poly([[0, -1], [0.87, -0.5], [0.87, 0.5], [0, 1], [-0.87, 0.5], [-0.87, -0.5]])
      ctx.fillStyle = p.itemOre
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-0.45, -0.75)
      ctx.lineTo(-0.15, 0.1)
      ctx.moveTo(0.45, -0.75)
      ctx.lineTo(0.15, 0.1)
      ctx.strokeStyle = withAlpha(p.itemOutline, 0.55)
      ctx.lineWidth = 1 / r
      ctx.stroke()
      break
    }
    case 'spores': {
      ctx.fillStyle = p.itemSpores
      for (const [x, y] of [[0, -0.5], [-0.55, 0.42], [0.55, 0.42]] as const) {
        ctx.beginPath()
        ctx.arc(x, y, 0.55, 0, TAU)
        ctx.fill()
        ctx.stroke()
      }
      break
    }
    case 'ingot': {
      const g = ctx.createLinearGradient(0, -0.7, 0, 0.7)
      g.addColorStop(0, p.itemIngot)
      g.addColorStop(1, p.brass)
      poly([[-0.65, -0.65], [0.65, -0.65], [1.05, 0.65], [-1.05, 0.65]])
      ctx.fillStyle = g
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'cloth': {
      roundRect(ctx, -0.85, -0.85, 1.7, 1.7, 0.3)
      ctx.fillStyle = p.itemCloth
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-0.6, -0.25)
      ctx.lineTo(0.6, -0.25)
      ctx.moveTo(-0.6, 0.25)
      ctx.lineTo(0.6, 0.25)
      ctx.strokeStyle = withAlpha(p.itemOutline, 0.45)
      ctx.lineWidth = 1 / r
      ctx.stroke()
      break
    }
    case 'resin': {
      poly([[-0.4, -0.95], [0.5, -0.9], [1, -0.15], [0.65, 0.8], [-0.2, 1], [-0.95, 0.25]])
      ctx.fillStyle = p.itemResin
      ctx.fill()
      ctx.stroke()
      // Facet edges meeting inside the nugget.
      ctx.beginPath()
      ctx.moveTo(-0.4, -0.95)
      ctx.lineTo(0.05, -0.1)
      ctx.lineTo(1, -0.15)
      ctx.moveTo(0.05, -0.1)
      ctx.lineTo(-0.2, 1)
      ctx.strokeStyle = withAlpha(p.itemOutline, 0.55)
      ctx.lineWidth = 1 / r
      ctx.stroke()
      break
    }
    case 'censer': {
      // Cap, diamond body, three vents.
      ctx.fillStyle = p.ledgerInk
      ctx.beginPath()
      ctx.rect(-0.45, -1.35, 0.9, 0.4)
      ctx.fill()
      ctx.stroke()
      poly([[0, -1], [1.2, 0.2], [0, 1.4], [-1.2, 0.2]])
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = p.ledgerBg
      ctx.fillRect(-0.55, 0, 0.22, 0.4)
      ctx.fillRect(-0.11, -0.15, 0.22, 0.7)
      ctx.fillRect(0.33, 0, 0.22, 0.4)
      break
    }
    case 'salt': {
      // Cube cluster: one on two, a facet line each.
      ctx.fillStyle = p.itemSalt
      for (const [x, y] of [[-0.45, -0.95], [-0.98, 0], [0.08, 0]] as const) {
        ctx.beginPath()
        ctx.rect(x, y, 0.9, 0.9)
        ctx.fill()
        ctx.stroke()
        ctx.save()
        ctx.beginPath()
        ctx.moveTo(x + 0.2, y + 0.28)
        ctx.lineTo(x + 0.7, y + 0.28)
        ctx.strokeStyle = withAlpha(p.itemOutline, 0.45)
        ctx.lineWidth = 1 / r
        ctx.stroke()
        ctx.restore()
      }
      break
    }
    case 'shroud': {
      // Folded cloth tied with a knot.
      ctx.fillStyle = p.itemShroud
      poly([[-0.55, -1.1], [0, -0.75], [0.55, -1.1], [0.35, -0.35], [-0.35, -0.35]])
      ctx.fill()
      ctx.stroke()
      poly([[-0.75, -0.35], [0.75, -0.35], [1.05, 0.95], [-1.05, 0.95]])
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.moveTo(-0.55, -0.15)
      ctx.lineTo(0.5, 0.95)
      ctx.strokeStyle = withAlpha(p.itemOutline, 0.55)
      ctx.lineWidth = 1 / r
      ctx.stroke()
      break
    }
    case 'reliquary': {
      // Assessor goods: a ledger-ink casket with a pitched lid and a diamond window.
      ctx.fillStyle = p.ledgerInk
      poly([[0, -1.2], [1.15, -0.35], [-1.15, -0.35]])
      ctx.fill()
      ctx.stroke()
      ctx.beginPath()
      ctx.rect(-0.95, -0.35, 1.9, 1.35)
      ctx.fill()
      ctx.stroke()
      poly([[0, -0.1], [0.38, 0.32], [0, 0.74], [-0.38, 0.32]])
      ctx.fillStyle = p.ledgerBg
      ctx.fill()
      break
    }
    case 'fuel': {
      ctx.beginPath()
      ctx.moveTo(0, -1.1)
      ctx.bezierCurveTo(0.5, -0.5, 0.85, 0, 0.85, 0.3)
      ctx.arc(0, 0.3, 0.85, 0, Math.PI)
      ctx.bezierCurveTo(-0.85, 0, -0.5, -0.5, 0, -1.1)
      ctx.closePath()
      ctx.fillStyle = p.itemFuel
      ctx.fill()
      ctx.stroke()
      break
    }
    case 'seal': {
      poly([[0, -1.25], [1.25, 0], [0, 1.25], [-1.25, 0]])
      ctx.fillStyle = p.itemSeal
      ctx.fill()
      ctx.stroke()
      poly([[0, -0.65], [0.65, 0], [0, 0.65], [-0.65, 0]])
      ctx.strokeStyle = p.ledgerBg
      ctx.lineWidth = 1 / r
      ctx.stroke()
      break
    }
    default: {
      ctx.beginPath()
      ctx.rect(-0.9, -0.9, 1.8, 1.8)
      ctx.fillStyle = p.textMuted
      ctx.fill()
      ctx.stroke()
      ctx.restore()
      drawIcon(ctx, 'noRecipe', cx, cy, r * 1.5, p.surface0)
      return
    }
  }
  ctx.restore()
}

// ------------------------------------------------------------------ scene

/** Held-item count inside a building (a number, not moving shapes). */
function heldCount(b: Building): number {
  switch (b.kind) {
    case 'splitter':
    case 'merger':
    case 'filter':
      return b.buf === null ? 0 : 1
    case 'harness':
      return b.output.length
    default:
      return 0
  }
}

function countBadge(ctx: CanvasRenderingContext2D, n: number, x: number, y: number, tile: number, p: Palette): void {
  ctx.fillStyle = p.surface0
  ctx.strokeStyle = p.text
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(x, y, tileDiscs(tile).count.r, 0, TAU)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.text
  ctx.font = `bold ${Math.round(tile * 0.2)}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(n), x, y + 0.5)
}

export type SceneOptions = {
  defs: Defs
  layers: LayerCache
  /** Clock in ms that only advances while the game runs (already scaled by game speed). */
  flowMs: number
  /** Duration of one belt step in ms (`beltStepTicks` x tick length). */
  beltPeriodMs: number
  /** Draw the item marks (the "Item marks" view). */
  marks: boolean
  /** Harnesses that have waited for inputs long enough to be flagged (alerts.ts). */
  starved: ReadonlySet<number>
}

/** Draw the whole scene for one planet and one frame. `t` is the decorative clock in ms. */
export function drawScene(
  ctx: CanvasRenderingContext2D,
  planet: PlanetState,
  creatures: ReadonlyMap<number, Creature>,
  items: MotionItem[],
  tile: number,
  p: Palette,
  t: number,
  reducedMotion: boolean,
  opts: SceneOptions,
): void {
  const { width, height } = planet.size
  const W = width * tile
  const H = height * tile
  const dpr = ctx.getTransform().a || 1
  const tt = reducedMotion ? 0 : t
  const flow = reducedMotion ? 0 : opts.flowMs
  const byTile = new Map<number, Building>()
  for (const b of planet.buildings) byTile.set(b.y * width + b.x, b)
  const at = (x: number, y: number): Building | undefined => (x < 0 || y < 0 || x >= width || y >= height ? undefined : byTile.get(y * width + x))

  ctx.drawImage(opts.layers.layer(`static|${planet.id}`, `${width}x${height}|${tile}|${dpr}`, W, H, dpr, (c) => paintStatic(c, planet, tile, p)), 0, 0, W, H)
  ctx.drawImage(
    opts.layers.layer(`structure|${planet.id}`, `${structureSignature(planet)}|${tile}|${dpr}`, W, H, dpr, (c) => paintStructure(c, planet, at, tile, p)),
    0,
    0,
    W,
    H,
  )

  const env: Env = { tile, p, t: tt, layers: opts.layers, dpr }
  for (const b of planet.buildings) {
    if (isBurrowEnd(b)) drawBurrowRibs(ctx, b, tile, p, beltPhase(flow, opts.beltPeriodMs, b.stalled))
    if (b.kind !== 'belt') continue
    drawRibs(ctx, at, b, tile, p, beltPhase(flow, opts.beltPeriodMs, b.stalled))
    if (b.stalled) drawStall(ctx, at, b, tile, p)
  }
  for (const b of planet.buildings) {
    if (b.kind === 'belt') continue
    if (b.kind === 'dispenser' && b.item !== null) {
      // A droplet travels the nozzle about every 1.2 s (parked mid-nozzle under reduced motion).
      const u = reducedMotion ? 0.5 : (tt / 1200) % 1
      const dy = -tile * (0.26 + 0.2 * u)
      ctx.save()
      ctx.translate(b.x * tile + tile / 2, b.y * tile + tile / 2)
      ctx.rotate((b.dir * Math.PI) / 2)
      ctx.fillStyle = itemColor(b.item, p)
      ctx.strokeStyle = p.itemOutline
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.arc(0, dy, tile * 0.04, 0, TAU)
      ctx.fill()
      ctx.stroke()
      ctx.restore()
    }
    let badge = statusBadge(b.status, p)
    if (isBurrowEnd(b) && burrowPartner(planet, b, opts.defs.tuning.logistics.burrowMaxHidden) === null) {
      badge = { icon: 'warning', color: p.warn }
    }
    if (b.kind === 'trap') {
      drawTrapState(ctx, b, tile, p, opts.defs)
      const tb = trapLook(b, opts.defs.tuning.trap).badge
      badge = tb === 'penFull' ? { icon: 'warning', color: p.warn } : tb === 'needsBait' ? { icon: 'clock', color: p.warn } : null
    }
    if (b.kind === 'harness') {
      const c = b.creatureId === null ? undefined : creatures.get(b.creatureId)
      // A wait for inputs outranks hunger: it has stopped the work, hunger only slows it.
      if (badge === null && opts.starved.has(b.id)) badge = { icon: 'clock', color: p.warn }
      if (c !== undefined) {
        const hv = hungerVisual(hungerState(c.feed, opts.defs))
        drawCreature(ctx, b, c, hv, feedSegments(c.feed, opts.defs), env, reducedMotion)
        if (badge === null && hv.badge === 'hungry') badge = { icon: 'hungry', color: p.warn }
        if (badge === null && hv.badge === 'dormant') badge = { icon: 'dormant', color: p.warn }
      }
      drawClamps(ctx, b, tile, p, c === undefined)
    }
    if (badge !== null) drawBadge(ctx, badge.icon, badge.color, b.x * tile + tile * 0.8, b.y * tile + tile * 0.2, tile, p)
    const count = heldCount(b)
    if (count > 0) countBadge(ctx, count, b.x * tile + tile * 0.2, b.y * tile + tile * 0.82, tile, p)
  }
  for (const it of items) drawItem(ctx, it.type, it.pos.x * tile, it.pos.y * tile, tile, p)
  if (!opts.marks) return
  // After the belt items, so nothing passing by hides a mark.
  for (const b of planet.buildings) {
    const creature = b.kind === 'harness' && b.creatureId !== null ? creatures.get(b.creatureId) : undefined
    const mark = itemMark(planet, b, creature, opts.defs)
    if (mark !== null) drawMark(ctx, mark, b.x * tile, b.y * tile, tile, p)
  }
}

/** Item mark (bottom-right): the item's icon shape in a disc; an Intake limit is a number, widened leftwards to fit. */
function drawMark(ctx: CanvasRenderingContext2D, mark: ItemMark, left: number, top: number, tile: number, p: Palette): void {
  const { x, y, r } = tileDiscs(tile).mark
  const cx = left + x
  const cy = top + y
  ctx.fillStyle = p.surface0
  ctx.strokeStyle = p.textMuted
  ctx.lineWidth = 1
  if (mark.kind === 'item') {
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, TAU)
    ctx.fill()
    ctx.stroke()
    drawIcon(ctx, itemIconName(mark.item), cx, cy, r * 1.4, itemColor(mark.item, p))
    return
  }
  ctx.font = `bold ${Math.max(9, Math.round(tile * 0.22))}px system-ui, sans-serif`
  const text = String(mark.limit)
  const w = Math.max(2 * r, ctx.measureText(text).width + 6)
  roundRect(ctx, cx + r - w, cy - r, w, 2 * r, r)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, cx + r - w / 2, cy + 0.5)
}

// ------------------------------------------------------------------ overlay

/** A throwaway building used only to paint a ghost with the same code as real ones. */
function ghostBuilding(kind: BuildingKind, x: number, y: number, dir: Dir): Building | null {
  const base = { id: -1, x, y, dir, status: 'idle' as const }
  switch (kind) {
    case 'belt':
      return { ...base, kind, slots: [null, null], stalled: false }
    case 'splitter':
    case 'merger':
      return { ...base, kind, buf: null, rr: 0 }
    case 'filter':
      return { ...base, kind, filterItem: null, buf: null }
    case 'intake':
      return { ...base, kind, limit: null }
    case 'altar':
      return { ...base, kind }
    case 'dispenser':
      return { ...base, kind, item: null, cooldown: 0 }
    case 'trap':
      return { ...base, kind, bait: null, buffer: 0, progress: 0, armed: false }
    case 'burrow':
    case 'burrowExit':
      return { ...base, kind, slots: [null, null], stalled: false }
    case 'harness':
      return { ...base, kind, tier: 1, creatureId: null, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false }
    default:
      return null
  }
}

function outline(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, color: string, width: number, dash: number[] = [], inset = 2): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  roundRect(ctx, x * tile + inset, y * tile + inset, tile - inset * 2, tile - inset * 2, tile * 0.12)
  ctx.stroke()
  ctx.restore()
}

/** Filled triangle on a ghost port: pointing out for an output, in for an input. Drawn at full alpha so it stays readable. */
function drawGhostPorts(ctx: CanvasRenderingContext2D, kind: BuildingKind, x: number, y: number, dir: Dir, tile: number, p: Palette): void {
  const ports = ghostPorts(kind, dir)
  if (ports.length === 0) return
  const cx = x * tile + tile / 2
  const cy = y * tile + tile / 2
  const reach = tile * 0.52
  const len = Math.max(5, tile * 0.14)
  const half = Math.max(3.5, tile * 0.09)
  ctx.save()
  ctx.lineJoin = 'round'
  for (const port of ports) {
    const px = cx + DX[port.dir] * reach
    const py = cy + DY[port.dir] * reach
    const point = port.flow === 'out' ? port.dir : (((port.dir + 2) % 4) as Dir)
    const fx = DX[point]
    const fy = DY[point]
    const sx = -fy
    const sy = fx
    ctx.beginPath()
    ctx.moveTo(px + fx * len, py + fy * len)
    ctx.lineTo(px - fx * len * 0.45 + sx * half, py - fy * len * 0.45 + sy * half)
    ctx.lineTo(px - fx * len * 0.45 - sx * half, py - fy * len * 0.45 - sy * half)
    ctx.closePath()
    ctx.fillStyle = p.brassHi
    ctx.fill()
    ctx.strokeStyle = p.surface0
    ctx.lineWidth = Math.max(1.5, tile / 28)
    ctx.stroke()
  }
  ctx.restore()
}

/** The dashed line between the two ends of a Burrow, on a dark underlay so it reads over anything. */
function drawTunnel(ctx: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number }, tile: number, p: Palette): void {
  ctx.save()
  ctx.beginPath()
  ctx.moveTo((from.x + 0.5) * tile, (from.y + 0.5) * tile)
  ctx.lineTo((to.x + 0.5) * tile, (to.y + 0.5) * tile)
  ctx.strokeStyle = p.surface0
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.strokeStyle = p.brassHi
  ctx.lineWidth = 2
  ctx.setLineDash([5, 4])
  ctx.stroke()
  ctx.restore()
}

/** Four brass L-corner brackets (3px) around a tile. */
function brackets(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, p: Palette): void {
  const a = 1.5
  const l = tile * 0.28
  const px = x * tile
  const py = y * tile
  ctx.save()
  ctx.strokeStyle = p.brassHi
  ctx.lineWidth = 3
  ctx.lineCap = 'butt'
  ctx.beginPath()
  ctx.moveTo(px + a, py + a + l)
  ctx.lineTo(px + a, py + a)
  ctx.lineTo(px + a + l, py + a)
  ctx.moveTo(px + tile - a - l, py + a)
  ctx.lineTo(px + tile - a, py + a)
  ctx.lineTo(px + tile - a, py + a + l)
  ctx.moveTo(px + a, py + tile - a - l)
  ctx.lineTo(px + a, py + tile - a)
  ctx.lineTo(px + a + l, py + tile - a)
  ctx.moveTo(px + tile - a - l, py + tile - a)
  ctx.lineTo(px + tile - a, py + tile - a)
  ctx.lineTo(px + tile - a, py + tile - a - l)
  ctx.stroke()
  ctx.restore()
}

/** Bone-tag pill with the reject reason or cost and a leading check or cross (info icon for a tile name), clamped inside the canvas. */
function drawLabel(ctx: CanvasRenderingContext2D, label: NonNullable<Overlay['label']>, tile: number, cols: number, rows: number, p: Palette): void {
  const size = Math.max(11, Math.round(tile * 0.26))
  ctx.font = `600 ${size}px system-ui, sans-serif`
  const iconW = size * 1.1
  const w = ctx.measureText(label.text).width + size * 1.2 + iconW
  const h = size * 1.7
  const maxX = cols * tile - w - 2
  let x = Math.min(Math.max(2, label.at.x * tile + tile * 0.5 - w / 2), Math.max(2, maxX))
  // Prefer above the tile; flip below at the top edge.
  let y = label.at.y * tile - h - 4
  if (y < 2) y = (label.at.y + 1) * tile + 4
  y = Math.min(y, rows * tile - h - 2)
  x = Math.round(x)
  y = Math.round(y)
  const color = label.info === true ? p.info : label.ok ? p.good : p.bad
  ctx.fillStyle = p.surface0
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  roundRect(ctx, x, y, w, h, [h / 2, h * 0.2, h / 2, h * 0.2])
  ctx.fill()
  ctx.stroke()
  drawIcon(ctx, label.info === true ? 'info' : label.ok ? 'ok' : 'remove', x + size * 0.6 + iconW / 2, y + h / 2, iconW, color)
  ctx.fillStyle = p.text
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(label.text, x + size * 0.6 + iconW + size * 0.3, y + h / 2 + 0.5)
}

/** Small diamond marker (a shape no placement ghost uses), so "suggested" is not colour-only. */
function drawDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, color: string, ink: string): void {
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(cx, cy - r)
  ctx.lineTo(cx + r, cy)
  ctx.lineTo(cx, cy + r)
  ctx.lineTo(cx - r, cy)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.fill()
  ctx.strokeStyle = ink
  ctx.lineWidth = 1.5
  ctx.stroke()
  ctx.restore()
}

/**
 * Suggested tiles of the guided opening: the building glyph at low alpha, a dashed brass outline and
 * a diamond marker; the tile the current step asks for also gets a focus ring (static under reduced
 * motion) and a text label. Painted under the player's own ghost; never interactive.
 */
function drawGuides(ctx: CanvasRenderingContext2D, planet: PlanetState, o: Overlay, tile: number, p: Palette, t: number, reducedMotion: boolean): void {
  const { width, height } = planet.size
  const ghosts = new Map<number, Building>()
  for (const g of o.guides) {
    const gb = ghostBuilding(g.kind, g.x, g.y, g.dir)
    if (gb !== null) ghosts.set(g.y * width + g.x, gb)
  }
  const real = new Map<number, Building>()
  for (const b of planet.buildings) real.set(b.y * width + b.x, b)
  const at = (x: number, y: number): Building | undefined =>
    x < 0 || y < 0 || x >= width || y >= height ? undefined : (real.get(y * width + x) ?? ghosts.get(y * width + x))
  let labelled = false
  for (const g of o.guides) {
    const gb = ghosts.get(g.y * width + g.x)
    ctx.save()
    ctx.globalAlpha = g.emphasis ? 0.45 : 0.3
    if (gb !== undefined && gb.kind === 'belt') {
      drawBeltBody(ctx, at, gb, tile, p)
      drawRibs(ctx, at, gb, tile, p, 0)
    } else if (gb !== undefined) {
      drawBuildingBody(ctx, gb, tile, p)
      if (gb.kind === 'harness') drawClamps(ctx, gb, tile, p, true)
    }
    ctx.restore()
    outline(ctx, g.x, g.y, tile, p.brassHi, 2, [5, 4])
    drawDiamond(ctx, g.x * tile + tile * 0.8, g.y * tile + tile * 0.2, Math.max(4, tile * 0.1), p.brassHi, p.surface0)
    if (g.emphasis) {
      const pulse = reducedMotion ? 0 : (Math.sin((t * TAU) / 1600) + 1) / 2
      outline(ctx, g.x, g.y, tile, p.focus, 2 + pulse * 1.5, [], 1 - pulse)
      if (!labelled && o.label === null) {
        labelled = true
        drawLabel(ctx, { text: guideLabel(g.kind), ok: true, info: true, at: { x: g.x, y: g.y } }, tile, width, height, p)
      }
    }
  }
}

/** Ghosts, hover, selection and keyboard cursor, painted over the scene. */
export function drawOverlay(ctx: CanvasRenderingContext2D, planet: PlanetState, o: Overlay, tile: number, p: Palette, t: number, reducedMotion: boolean): void {
  const { width, height } = planet.size
  if (o.hover !== null) outline(ctx, o.hover.x, o.hover.y, tile, p.textMuted, 1)
  if (o.guides.length > 0) drawGuides(ctx, planet, o, tile, p, t, reducedMotion)
  if (o.spotTile !== null) {
    const pulse = reducedMotion ? 0 : (Math.sin((t * TAU) / 1600) + 1) / 2
    outline(ctx, o.spotTile.x, o.spotTile.y, tile, p.focus, 3 + pulse * 1.5, [], 1 - pulse * 0.5)
    if (o.label === null) drawLabel(ctx, { text: 'Select this trap', ok: true, info: true, at: o.spotTile }, tile, width, height, p)
  }
  if (o.ghosts.length > 0) {
    const ghosts = new Map<number, Building>()
    for (const g of o.ghosts) {
      const gb = ghostBuilding(g.kind, g.x, g.y, g.dir)
      if (gb !== null) ghosts.set(g.y * width + g.x, gb)
    }
    const real = new Map<number, Building>()
    for (const b of planet.buildings) real.set(b.y * width + b.x, b)
    const at = (x: number, y: number): Building | undefined =>
      x < 0 || y < 0 || x >= width || y >= height ? undefined : (real.get(y * width + x) ?? ghosts.get(y * width + x))
    for (const g of o.ghosts) {
      if (g.status === 'skip') {
        outline(ctx, g.x, g.y, tile, p.textMuted, 2, [4, 3])
        continue
      }
      const gb = ghostBuilding(g.kind, g.x, g.y, g.dir)
      ctx.save()
      ctx.globalAlpha = g.status === 'ok' ? 0.6 : 0.35
      if (gb === null) {
        roundRect(ctx, g.x * tile + tile * 0.06, g.y * tile + tile * 0.06, tile * 0.88, tile * 0.88, tile * 0.12)
        ctx.fillStyle = p.textMuted
        ctx.fill()
      } else if (gb.kind === 'belt') {
        drawBeltBody(ctx, at, gb, tile, p)
        drawRibs(ctx, at, gb, tile, p, 0)
      } else {
        drawBuildingBody(ctx, gb, tile, p)
        if (gb.kind === 'harness') drawClamps(ctx, gb, tile, p, true)
      }
      ctx.restore()
      if (gb !== null) drawGhostPorts(ctx, gb.kind, g.x, g.y, g.dir, tile, p)
      const color = g.status === 'ok' ? p.good : p.bad
      outline(ctx, g.x, g.y, tile, color, 2.5, g.status === 'ok' ? [] : [5, 3])
      // Corner mark: shape differs (check vs cross), so the state is not colour-only.
      drawBadge(ctx, g.status === 'ok' ? 'ok' : 'remove', color, g.x * tile + tile * 0.8, g.y * tile + tile * 0.2, tile, p)
    }
  }
  for (const line of o.tunnels) drawTunnel(ctx, line.from, line.to, tile, p)
  if (o.selection !== null) {
    const breathe = reducedMotion ? 0 : Math.sin((t * TAU) / 2400)
    outline(ctx, o.selection.x, o.selection.y, tile, p.focus, 1.5, [], 5 + breathe)
    brackets(ctx, o.selection.x, o.selection.y, tile, p)
  }
  if (o.keyCursor !== null) {
    outline(ctx, o.keyCursor.x, o.keyCursor.y, tile, p.text, 3)
    outline(ctx, o.keyCursor.x, o.keyCursor.y, tile, p.focus, 1.5)
  }
  if (o.label !== null) drawLabel(ctx, o.label, tile, width, height, p)
}
