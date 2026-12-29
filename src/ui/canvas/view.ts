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
 * with the Belt tool, where it lays belts. It has to be in place before a touch begins.
 */
export function gridTouchAction(large: boolean, belt: boolean): 'pan-x pan-y' | 'none' {
  return large && !belt ? 'pan-x pan-y' : 'none'
}
