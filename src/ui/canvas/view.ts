// Pure helpers for moving around the grid with a finger (phone zoom plan). Touch and pen taps
// act on release, so a swipe that scrolls the view never places or selects anything. No DOM
// and no React in here.

/** A touch or pen press that moves this far (CSS px) is no longer a tap. */
export const TAP_SLOP_PX = 10

export type Spot = { x: number; y: number }

/** Whether the pointer has moved too far from where it went down to count as a tap. */
export function pastSlop(from: Spot, to: Spot): boolean {
  return Math.hypot(to.x - from.x, to.y - from.y) >= TAP_SLOP_PX
}

/**
 * CSS `touch-action` of the grid canvas. In the large view one finger moves the view, except
 * with the Belt or Burrow tool, where it drags them out. It has to be in place before a touch begins.
 */
export function gridTouchAction(large: boolean, belt: boolean): 'pan-x pan-y' | 'none' {
  return large && !belt ? 'pan-x pan-y' : 'none'
}

/** How close to the frame's edge (CSS px) a belt-dragging finger starts to scroll the view. */
export const EDGE_PX = 44
/** Scroll speed (CSS px per second) with the finger at the very edge or past it. */
export const EDGE_SPEED = 400

/**
 * Scroll speed along one axis for a finger at `at`, with the visible part of the frame running
 * from `start` to `end`: zero in the middle, rising towards each edge, negative towards `start`.
 */
export function edgeSpeed(at: number, start: number, end: number): number {
  const edge = Math.min(EDGE_PX, (end - start) / 2)
  if (!(edge > 0)) return 0
  if (at < start + edge) return -EDGE_SPEED * Math.min(1, (start + edge - at) / edge)
  if (at > end - edge) return EDGE_SPEED * Math.min(1, (at - (end - edge)) / edge)
  return 0
}

/** The point between all the fingers on the grid; `points` must not be empty. */
export function midpoint(points: readonly Spot[]): Spot {
  let x = 0
  let y = 0
  for (const p of points) {
    x += p.x
    y += p.y
  }
  return { x: x / points.length, y: y / points.length }
}

// Scrolling to a target, one axis at a time. `offset` is where the canvas starts in the frame's
// visible area (negative once scrolled), `view` the size of that area, both in CSS pixels. Each
// result is added to the frame's scroll position; the browser clamps it at the ends.

/** The least scroll that shows the whole of tile number `index`; 0 when it already shows. */
export function revealDelta(offset: number, index: number, tile: number, view: number): number {
  const start = offset + index * tile
  if (tile >= view) return start + (tile - view) / 2
  if (start < 0) return start
  return Math.max(0, start + tile - view)
}

/** The grid position (in tiles) in the middle of the view. */
export function middleTile(offset: number, tile: number, view: number): number {
  return (view / 2 - offset) / tile
}

/** The scroll that puts grid position `at` (in tiles) in the middle of the view. */
export function centerDelta(offset: number, at: number, tile: number, view: number): number {
  return offset + at * tile - view / 2
}
