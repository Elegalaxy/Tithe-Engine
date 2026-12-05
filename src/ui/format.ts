// Small display formatters shared by UI components.

import { TICKS_PER_SECOND } from '../sim/constants.ts'

/** Game clock as m:ss from the tick counter. */
export function clockText(tick: number): string {
  const total = Math.floor(tick / TICKS_PER_SECOND)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${String(s).padStart(2, '0')}`
}

export const DIR_ARROW = ['↑', '→', '↓', '←'] as const
const DIR_NAME = ['north', 'east', 'south', 'west'] as const

export function dirName(dir: number): string {
  return DIR_NAME[dir] ?? '?'
}
