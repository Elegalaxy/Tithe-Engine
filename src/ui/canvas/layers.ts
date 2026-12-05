// Offscreen caches for the grid canvas (UI_DESIGN section 3, "Layers / performance"):
//   static    floor and deposits, one per planet, rebuilt only when planet, tile size or dpr change;
//   structure belt tubes, harness plates, nodes and depot tiles, rebuilt only when the structure
//             signature changes (see visual.ts);
//   glow      one pre-rendered radial-gradient sprite per planet and tile size (never shadowBlur).
// This file only owns the canvases and their cache keys; the painting is passed in as callbacks.

export type Layer = { canvas: HTMLCanvasElement; key: string }

function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

/** `#rrggbb` to an rgba() string (palette tokens are hex). Other formats are returned unchanged. */
export function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color)
  if (m === null) return color
  const n = parseInt(m[1], 16)
  return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

export class LayerCache {
  private layers = new Map<string, Layer>()
  private glows = new Map<string, HTMLCanvasElement>()

  /**
   * The cached layer for `slot` (e.g. "static|ember"), repainted when `key` differs.
   * `paint` draws in CSS pixels (the context is pre-scaled by dpr).
   */
  layer(slot: string, key: string, cssW: number, cssH: number, dpr: number, paint: (ctx: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const have = this.layers.get(slot)
    if (have !== undefined && have.key === key) return have.canvas
    const canvas = have?.canvas ?? makeCanvas(cssW * dpr, cssH * dpr)
    canvas.width = Math.max(1, Math.round(cssW * dpr))
    canvas.height = Math.max(1, Math.round(cssH * dpr))
    const ctx = canvas.getContext('2d')
    if (ctx !== null) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, cssW, cssH)
      paint(ctx)
    }
    this.layers.set(slot, { canvas, key })
    return canvas
  }

  /** Soft round glow of the given colour; draw it scaled with `drawImage` and `globalAlpha`. */
  glow(color: string, tile: number, dpr: number): HTMLCanvasElement {
    const key = `${color}|${tile}|${dpr}`
    const have = this.glows.get(key)
    if (have !== undefined) return have
    const size = Math.ceil(tile * 1.2 * dpr)
    const canvas = makeCanvas(size, size)
    const ctx = canvas.getContext('2d')
    if (ctx !== null) {
      const r = size / 2
      const g = ctx.createRadialGradient(r, r, 0, r, r, r)
      g.addColorStop(0, withAlpha(color, 1))
      g.addColorStop(0.45, withAlpha(color, 0.45))
      g.addColorStop(1, withAlpha(color, 0))
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size, size)
    }
    this.glows.set(key, canvas)
    return canvas
  }
}

