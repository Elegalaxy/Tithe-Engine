// Keyboard mapping (plan Step 18), kept pure so it can be unit-tested without a DOM.
// 1-9 pick palette entries 1..9 (0 = entry 10, none yet). R rotates, X or Delete or Backspace
// removes, Esc cancels, Ctrl/Cmd+Z undoes, Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redoes, arrows
// move the tile cursor, Enter places or selects, Space places (only while the grid has focus
// and a tool is active; every other Space is "pause", see App.tsx). Arrows, Enter and Space
// only act while the grid has focus.

export type KeyInfo = { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey?: boolean }

export type HotkeyAction =
  | { type: 'tool'; index: number }
  | { type: 'rotate' }
  | { type: 'remove' }
  | { type: 'cancel' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'move'; dx: number; dy: number }
  | { type: 'confirm' }
  | { type: 'help' }

/** Palette index (0-based) for a digit key: '1'..'9' -> 0..8, '0' -> 9; null otherwise. */
export function indexForKey(key: string): number | null {
  if (key.length !== 1 || key < '0' || key > '9') return null
  return key === '0' ? 9 : Number(key) - 1
}

/** Hotkey label shown on the palette button for 0-based `index` (0..9), '' beyond that. */
export function labelForIndex(index: number): string {
  if (index < 0 || index > 9) return ''
  return index === 9 ? '0' : String(index + 1)
}

export function interpretKey(e: KeyInfo): HotkeyAction | null {
  const mod = e.ctrlKey || e.metaKey
  if (mod) {
    if (e.altKey) return null
    const k = e.key.toLowerCase()
    if (k === 'z') return e.shiftKey === true ? { type: 'redo' } : { type: 'undo' }
    if (k === 'y' && e.shiftKey !== true) return { type: 'redo' }
    return null
  }
  if (e.altKey) return null
  const digit = indexForKey(e.key)
  if (digit !== null) return { type: 'tool', index: digit }
  switch (e.key) {
    case 'r':
    case 'R':
      return { type: 'rotate' }
    case 'x':
    case 'X':
    case 'Delete':
    case 'Backspace':
      return { type: 'remove' }
    case 'Escape':
      return { type: 'cancel' }
    case 'ArrowUp':
      return { type: 'move', dx: 0, dy: -1 }
    case 'ArrowDown':
      return { type: 'move', dx: 0, dy: 1 }
    case 'ArrowLeft':
      return { type: 'move', dx: -1, dy: 0 }
    case 'ArrowRight':
      return { type: 'move', dx: 1, dy: 0 }
    case 'Enter':
      return { type: 'confirm' }
    case '?':
      return { type: 'help' }
    default:
      return null
  }
}

/**
 * Space rule (Step 17 owns Space = pause): with the grid focused and a tool active Space
 * places like Enter; in every other case it stays "pause".
 */
export function spaceAction(onGrid: boolean, toolActive: boolean): 'place' | 'pause' {
  return onGrid && toolActive ? 'place' : 'pause'
}

/** Keys listed in the help overlay (Step 22): [keys, what it does]. Keep in step with `interpretKey`. */
export const KEY_HELP: readonly { keys: string; does: string }[] = [
  { keys: '1 - 9, 0', does: 'Pick a building from the Build tab' },
  { keys: 'R', does: 'Rotate the ghost, or the selected building' },
  { keys: 'X, Delete', does: 'Remove the selected building' },
  { keys: 'Esc', does: 'Cancel a drag, leave the tool, deselect' },
  { keys: 'Ctrl+Z, Ctrl+Y', does: 'Undo, redo' },
  { keys: 'Space', does: 'Pause or resume (places while the grid has focus and a tool is active)' },
  { keys: 'Arrows', does: 'Move the tile cursor (grid focused)' },
  { keys: 'Enter', does: 'Place or select at the cursor (grid focused)' },
  { keys: '?', does: 'Open or close this help' },
]
