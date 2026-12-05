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

/** Compact number for tight spots: exact below 10,000, then "12.3k" / "1.2M". */
export function compact(n: number): string {
  const abs = Math.abs(n)
  if (abs < 10_000) return String(Math.round(n))
  if (abs < 1_000_000) return `${(Math.floor(n / 100) / 10).toFixed(1)}k`
  return `${(Math.floor(n / 100_000) / 10).toFixed(1)}M`
}
