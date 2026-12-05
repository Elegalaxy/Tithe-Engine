// Canvas 2D scene drawing (plan Step 17). Pure drawing: it takes one planet's state, the item
// positions from itemMotion and a palette read from the CSS tokens.
// Coordinates: one tile = `tile` CSS pixels; the canvas is exactly the grid.
// Shape encoding (never colour alone): raw items = circle, processed = rounded square,
// seal = diamond. Stalled belt = hatching + no-entry glyph. Statuses = glyph badge + colour.
// Every switch over building kinds or statuses has a `default:` so new kinds from later
// sim steps draw a neutral placeholder instead of breaking.

import type { Building, BuildingKind, BuildingStatus, Dir, PlanetState } from '../../sim/types.ts'
import type { Overlay } from './input.ts'
import type { MotionItem } from './itemMotion.ts'

export const MIN_TILE = 24
export const MAX_TILE = 64

export type Palette = {
  surface: string
  surfaceRaised: string
  text: string
  textMuted: string
  textFaint: string
  good: string
  bad: string
  warn: string
  info: string
  money: string
  focus: string
  shield: string
  essence: string
}

/** Read the colour tokens from styles.css (single source of truth; no palette here). */
export function readPalette(): Palette {
  const css = getComputedStyle(document.documentElement)
  const v = (name: string): string => css.getPropertyValue(name).trim()
  return {
    surface: v('--surface'),
    surfaceRaised: v('--surface-raised'),
    text: v('--text'),
    textMuted: v('--text-muted'),
    textFaint: v('--text-faint'),
    good: v('--good'),
    bad: v('--bad'),
    warn: v('--warn'),
    info: v('--info'),
    money: v('--money'),
    focus: v('--focus'),
    shield: v('--shield'),
    essence: v('--essence'),
  }
}

/** Tile size that fits the container, clamped to [MIN_TILE, MAX_TILE]. */
export function fitTile(containerW: number, containerH: number, cols: number, rows: number): number {
  const fit = Math.floor(Math.min(containerW / cols, containerH / rows))
  return Math.max(MIN_TILE, Math.min(MAX_TILE, Number.isFinite(fit) ? fit : MIN_TILE))
}

const EMOJI_FONT = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif'

/** UI-side glyphs (content has no art). Unknown ids fall back to '?' / a neutral square. */
export const ITEM_GLYPH: Record<string, string> = {
  coal: '⚫',
  ore: '🪨',
  spores: '🍄',
  ingot: '🧱',
  cloth: '🧵',
  fuel: '🛢️',
  seal: '🔰',
}
const BUILDING_GLYPH: Record<string, string> = {
  splitter: '⑂',
  merger: '⑃',
  filter: '▽',
  intake: '⤓',
  dispenser: '⤒',
  altar: '⛩️',
  harness: '⚙️',
}
/** Raw items are circles, processed items rounded squares, the tribute good a diamond. */
const PROCESSED = new Set(['ingot', 'cloth', 'fuel'])

function glyph(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
  ctx.font = `${size}px ${EMOJI_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y)
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

/** Building tint, by token. Meaning: intake = good, dispenser = warn, altar = essence, harness = info. */
function tintOf(kind: string, p: Palette): string {
  switch (kind) {
    case 'belt':
      return p.textFaint
    case 'intake':
      return p.good
    case 'dispenser':
      return p.warn
    case 'altar':
      return p.essence
    case 'harness':
      return p.info
    case 'splitter':
    case 'merger':
    case 'filter':
      return p.shield
    default:
      return p.textMuted
  }
}

function drawFloor(ctx: CanvasRenderingContext2D, planet: PlanetState, tile: number, p: Palette): void {
  const { width, height } = planet.size
  ctx.fillStyle = p.surface
  ctx.fillRect(0, 0, width * tile, height * tile)
  ctx.fillStyle = p.surfaceRaised
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((x + y) % 2 === 1) ctx.fillRect(x * tile, y * tile, tile, tile)
    }
  }
}

/** Deposits: a textured (dotted, dashed-outline) floor patch with the resource glyph. */
function drawDeposits(ctx: CanvasRenderingContext2D, planet: PlanetState, tile: number, p: Palette): void {
  for (const d of planet.deposits) {
    const px = d.x * tile
    const py = d.y * tile
    ctx.save()
    ctx.fillStyle = p.textFaint
    ctx.globalAlpha = 0.18
    ctx.fillRect(px + 2, py + 2, tile - 4, tile - 4)
    ctx.globalAlpha = 0.5
    const dot = Math.max(1, tile / 24)
    for (let i = 1; i < 4; i += 1) {
      for (let j = 1; j < 4; j += 1) {
        if ((i + j) % 2 === 0) ctx.fillRect(px + (tile * i) / 4 - dot / 2, py + (tile * j) / 4 - dot / 2, dot, dot)
      }
    }
    ctx.globalAlpha = 0.9
    ctx.strokeStyle = p.textMuted
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 3])
    ctx.strokeRect(px + 2.5, py + 2.5, tile - 5, tile - 5)
    ctx.setLineDash([])
    ctx.globalAlpha = 0.7
    ctx.fillStyle = p.text
    glyph(ctx, ITEM_GLYPH[d.item] ?? '?', px + tile / 2, py + tile / 2 + 0.5, tile * 0.42)
    ctx.restore()
  }
}

function drawArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, dir: Dir, tile: number, color: string, big = false): void {
  const w = big ? 0.17 : 0.1
  const base = big ? 0.28 : 0.35
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((dir * Math.PI) / 2)
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(0, -tile * 0.47)
  ctx.lineTo(tile * w, -tile * base)
  ctx.lineTo(-tile * w, -tile * base)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

const DX = [0, 1, 0, -1] as const
const DY = [-1, 0, 1, 0] as const

/** Small arrow at a tile edge: `side` is the edge (from the tile centre); `outward` points it away from the tile. */
function drawEdgeArrow(ctx: CanvasRenderingContext2D, cx: number, cy: number, side: Dir, outward: boolean, tile: number, color: string): void {
  if (outward) drawArrow(ctx, cx, cy, side, tile, color)
  else drawArrow(ctx, cx + DX[side] * tile * 0.85, cy + DY[side] * tile * 0.85, ((side + 2) % 4) as Dir, tile, color)
}

/**
 * Entrances and exits of routing buildings: splitter = in from the back, out left and right;
 * merger = in from left, right and back; filter = out left (with the chosen item's glyph, or
 * a dash) plus the front arrow. Shapes differ even without colour.
 */
function drawRouting(ctx: CanvasRenderingContext2D, b: Building, cx: number, cy: number, tile: number, color: string, p: Palette): void {
  const left = ((b.dir + 3) % 4) as Dir
  const right = ((b.dir + 1) % 4) as Dir
  const back = ((b.dir + 2) % 4) as Dir
  switch (b.kind) {
    case 'splitter':
      drawEdgeArrow(ctx, cx, cy, left, true, tile, color)
      drawEdgeArrow(ctx, cx, cy, right, true, tile, color)
      drawEdgeArrow(ctx, cx, cy, back, false, tile, color)
      break
    case 'merger':
      for (const side of [left, right, back]) drawEdgeArrow(ctx, cx, cy, side, false, tile, color)
      break
    case 'filter': {
      drawEdgeArrow(ctx, cx, cy, left, true, tile, color)
      const gx = cx + DX[left] * tile * 0.3
      const gy = cy + DY[left] * tile * 0.3
      ctx.fillStyle = p.text
      if (b.filterItem === null) {
        ctx.font = `bold ${Math.round(tile * 0.2)}px system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText('–', gx, gy)
      } else {
        glyph(ctx, ITEM_GLYPH[b.filterItem] ?? '?', gx, gy, tile * 0.22)
      }
      break
    }
    default:
      break
  }
}

/** -1 / +1 when this belt turns a corner (fed only from its left / right), else 0. */
function beltBend(at: (x: number, y: number) => Building | undefined, x: number, y: number, dir: Dir): -1 | 0 | 1 {
  const feeds = (side: Dir): boolean => {
    const nb = at(x + DX[side], y + DY[side])
    return nb !== undefined && nb.kind === 'belt' && nb.dir === (((side + 2) % 4) as Dir)
  }
  if (feeds(((dir + 2) % 4) as Dir)) return 0
  const left = feeds(((dir + 3) % 4) as Dir)
  const right = feeds(((dir + 1) % 4) as Dir)
  if (left === right) return 0
  return left ? -1 : 1
}

function drawChevron(ctx: CanvasRenderingContext2D, tile: number, dy: number): void {
  ctx.beginPath()
  ctx.moveTo(-tile * 0.14, tile * (dy + 0.05))
  ctx.lineTo(0, tile * (dy - 0.05))
  ctx.lineTo(tile * 0.14, tile * (dy + 0.05))
  ctx.stroke()
}

function drawBelt(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => Building | undefined, b: Extract<Building, { kind: 'belt' }>, tile: number, p: Palette): void {
  const cx = b.x * tile + tile / 2
  const cy = b.y * tile + tile / 2
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate((b.dir * Math.PI) / 2)
  const bend = beltBend(at, b.x, b.y, b.dir)
  ctx.fillStyle = p.surfaceRaised
  ctx.strokeStyle = p.textFaint
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (bend !== 0) {
    // Corner: a quarter ring around the tile corner between the entry side and the front.
    ctx.scale(bend === -1 ? 1 : -1, 1)
    const rIn = tile * 0.14
    const rOut = tile * 0.86
    ctx.beginPath()
    ctx.arc(-tile / 2, -tile / 2, rOut, 0, Math.PI / 2)
    ctx.arc(-tile / 2, -tile / 2, rIn, Math.PI / 2, 0, true)
    ctx.closePath()
    ctx.fill()
    ctx.beginPath()
    ctx.arc(-tile / 2, -tile / 2, rOut, 0, Math.PI / 2)
    ctx.moveTo(-tile / 2 + rIn, -tile / 2)
    ctx.arc(-tile / 2, -tile / 2, rIn, 0, Math.PI / 2)
    ctx.stroke()
    ctx.lineWidth = Math.max(1.5, tile / 20)
    const mid = Math.PI / 4
    const r = tile * 0.5
    const mx = -tile / 2 + r * Math.cos(mid)
    const my = -tile / 2 + r * Math.sin(mid)
    ctx.beginPath()
    ctx.moveTo(mx + tile * 0.1, my + tile * 0.02)
    ctx.lineTo(mx, my - tile * 0.07)
    ctx.lineTo(mx - tile * 0.02, my + tile * 0.1)
    ctx.stroke()
  } else {
    ctx.beginPath()
    ctx.rect(-tile * 0.36, -tile / 2, tile * 0.72, tile)
    ctx.fill()
    // Edge lines only (no end caps) so neighbouring belts read as one strip.
    ctx.beginPath()
    ctx.moveTo(-tile * 0.36, -tile / 2)
    ctx.lineTo(-tile * 0.36, tile / 2)
    ctx.moveTo(tile * 0.36, -tile / 2)
    ctx.lineTo(tile * 0.36, tile / 2)
    ctx.stroke()
    ctx.lineWidth = Math.max(1.5, tile / 20)
    for (const dy of [-0.3, 0.05, 0.4]) drawChevron(ctx, tile, dy)
  }
  ctx.restore()
  if (b.stalled) drawStall(ctx, b.x, b.y, tile, p)
}

/** Stalled belt: red diagonal hatch plus a no-entry glyph, so it is not colour-only. */
function drawStall(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, p: Palette): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(x * tile, y * tile, tile, tile)
  ctx.clip()
  ctx.strokeStyle = p.bad
  ctx.globalAlpha = 0.55
  ctx.lineWidth = 2
  ctx.beginPath()
  for (let d = -tile; d < tile * 2; d += tile / 4) {
    ctx.moveTo(x * tile + d, y * tile + tile)
    ctx.lineTo(x * tile + d + tile, y * tile)
  }
  ctx.stroke()
  ctx.restore()
  ctx.fillStyle = p.text
  glyph(ctx, '⛔', x * tile + tile * 0.8, y * tile + tile * 0.2, tile * 0.28)
}

function badge(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, tile: number, p: Palette): void {
  const r = tile * 0.16
  ctx.fillStyle = p.surface
  ctx.strokeStyle = p.text
  ctx.lineWidth = 1
  ctx.beginPath()
  ctx.arc(x, y, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.text
  ctx.font = `bold ${Math.round(tile * 0.2)}px system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, x, y + 0.5)
}

/** Status badges (glyph plus colour, never colour alone). `ok` and `idle` draw nothing. */
function statusBadge(status: BuildingStatus, p: Palette): { glyph: string; color: string } | null {
  switch (status) {
    case 'blocked':
      return { glyph: '⛔', color: p.bad }
    case 'dormant':
      return { glyph: '💤', color: p.warn }
    case 'noRecipe':
      return { glyph: '❓', color: p.warn }
    case 'empty':
      return { glyph: '∅', color: p.textMuted }
    default:
      return null
  }
}

function drawStatusBadge(ctx: CanvasRenderingContext2D, status: BuildingStatus, x: number, y: number, tile: number, p: Palette): void {
  const sb = statusBadge(status, p)
  if (sb === null) return
  const cx = x * tile + tile * 0.8
  const cy = y * tile + tile * 0.2
  ctx.fillStyle = p.surface
  ctx.strokeStyle = sb.color
  ctx.lineWidth = 2
  ctx.beginPath()
  ctx.arc(cx, cy, tile * 0.17, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = sb.color
  glyph(ctx, sb.glyph, cx, cy + 0.5, tile * 0.2)
}

/** Items held inside a building (a count, not moving shapes). */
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

function drawBuilding(ctx: CanvasRenderingContext2D, b: Building, tile: number, p: Palette): void {
  const tint = tintOf(b.kind, p)
  const px = b.x * tile
  const py = b.y * tile
  roundRect(ctx, px + tile * 0.06, py + tile * 0.06, tile * 0.88, tile * 0.88, tile * 0.12)
  ctx.globalAlpha = 0.22
  ctx.fillStyle = tint
  ctx.fill()
  ctx.globalAlpha = 1
  ctx.strokeStyle = tint
  ctx.lineWidth = 2
  ctx.stroke()
  const cx = px + tile / 2
  const cy = py + tile / 2
  ctx.fillStyle = p.text
  glyph(ctx, BUILDING_GLYPH[b.kind] ?? '▫', cx, cy, tile * 0.46)
  // A splitter has no front output (it exits left and right), so no front arrow there.
  if (b.kind !== 'splitter') drawArrow(ctx, cx, cy, b.dir, tile, tint, true)
  drawRouting(ctx, b, cx, cy, tile, tint, p)
  drawStatusBadge(ctx, b.status, b.x, b.y, tile, p)
  const count = heldCount(b)
  if (count > 0) badge(ctx, String(count), px + tile * 0.2, py + tile * 0.82, tile, p)
}

export function drawItem(ctx: CanvasRenderingContext2D, type: string, cx: number, cy: number, tile: number, p: Palette): void {
  const r = tile * 0.2
  ctx.fillStyle = p.text
  ctx.strokeStyle = p.surface
  ctx.lineWidth = 1.5
  if (type === 'seal') {
    ctx.beginPath()
    ctx.moveTo(cx, cy - r * 1.2)
    ctx.lineTo(cx + r * 1.2, cy)
    ctx.lineTo(cx, cy + r * 1.2)
    ctx.lineTo(cx - r * 1.2, cy)
    ctx.closePath()
  } else if (PROCESSED.has(type)) {
    roundRect(ctx, cx - r, cy - r, r * 2, r * 2, r * 0.45)
  } else {
    ctx.beginPath()
    ctx.arc(cx, cy, r, 0, Math.PI * 2)
  }
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.surface
  glyph(ctx, ITEM_GLYPH[type] ?? '?', cx, cy + 0.5, r * 1.35)
}

/** Draw the whole scene for one planet and one frame. */
export function drawScene(ctx: CanvasRenderingContext2D, planet: PlanetState, items: MotionItem[], tile: number, p: Palette): void {
  drawFloor(ctx, planet, tile, p)
  drawDeposits(ctx, planet, tile, p)
  const byTile = new Map<number, Building>()
  for (const b of planet.buildings) byTile.set(b.y * planet.size.width + b.x, b)
  const at = (x: number, y: number): Building | undefined => (x < 0 || y < 0 || x >= planet.size.width || y >= planet.size.height ? undefined : byTile.get(y * planet.size.width + x))
  for (const b of planet.buildings) {
    if (b.kind === 'belt') drawBelt(ctx, at, b, tile, p)
    else drawBuilding(ctx, b, tile, p)
  }
  for (const it of items) drawItem(ctx, it.type, it.pos.x * tile, it.pos.y * tile, tile, p)
}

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
    case 'altar':
      return { ...base, kind }
    case 'dispenser':
      return { ...base, kind, item: null, cooldown: 0 }
    case 'harness':
      return { ...base, kind, tier: 1, creatureId: null, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false }
    default:
      return null
  }
}

function outline(ctx: CanvasRenderingContext2D, x: number, y: number, tile: number, color: string, width: number, dash: number[] = []): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  roundRect(ctx, x * tile + 2, y * tile + 2, tile - 4, tile - 4, tile * 0.12)
  ctx.stroke()
  ctx.restore()
}

/** Text pill with the reject reason or cost, clamped inside the canvas. Text, never colour alone. */
function drawLabel(ctx: CanvasRenderingContext2D, label: NonNullable<Overlay['label']>, tile: number, cols: number, rows: number, p: Palette): void {
  const size = Math.max(11, Math.round(tile * 0.26))
  ctx.font = `600 ${size}px system-ui, sans-serif`
  const w = ctx.measureText(label.text).width + size
  const h = size * 1.7
  const maxX = cols * tile - w - 2
  let x = Math.min(Math.max(2, label.at.x * tile + tile * 0.5 - w / 2), Math.max(2, maxX))
  // Prefer above the tile; flip below at the top edge.
  let y = label.at.y * tile - h - 4
  if (y < 2) y = (label.at.y + 1) * tile + 4
  y = Math.min(y, rows * tile - h - 2)
  x = Math.round(x)
  y = Math.round(y)
  const color = label.ok ? p.good : p.bad
  ctx.fillStyle = p.surface
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  roundRect(ctx, x, y, w, h, h / 2)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = p.text
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(label.text, x + w / 2, y + h / 2 + 0.5)
}

/** Ghosts, hover, selection and keyboard cursor, painted over the scene. */
export function drawOverlay(ctx: CanvasRenderingContext2D, planet: PlanetState, o: Overlay, tile: number, p: Palette): void {
  const { width, height } = planet.size
  if (o.hover !== null) outline(ctx, o.hover.x, o.hover.y, tile, p.textMuted, 2)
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
      ctx.globalAlpha = g.status === 'ok' ? 0.65 : 0.4
      if (gb === null) {
        roundRect(ctx, g.x * tile + tile * 0.06, g.y * tile + tile * 0.06, tile * 0.88, tile * 0.88, tile * 0.12)
        ctx.fillStyle = p.textMuted
        ctx.fill()
      } else if (gb.kind === 'belt') drawBelt(ctx, at, gb, tile, p)
      else drawBuilding(ctx, gb, tile, p)
      ctx.restore()
      const color = g.status === 'ok' ? p.good : p.bad
      outline(ctx, g.x, g.y, tile, color, 2.5, g.status === 'ok' ? [] : [5, 3])
      // Corner mark: shape differs (check vs cross), so the state is not colour-only.
      ctx.fillStyle = color
      glyph(ctx, g.status === 'ok' ? '✓' : '✕', g.x * tile + tile * 0.8, g.y * tile + tile * 0.2, tile * 0.28)
    }
  }
  if (o.selection !== null) outline(ctx, o.selection.x, o.selection.y, tile, p.focus, 3, [6, 3])
  if (o.keyCursor !== null) {
    outline(ctx, o.keyCursor.x, o.keyCursor.y, tile, p.text, 3)
    outline(ctx, o.keyCursor.x, o.keyCursor.y, tile, p.focus, 1.5)
  }
  if (o.label !== null) drawLabel(ctx, o.label, tile, width, height, p)
}
