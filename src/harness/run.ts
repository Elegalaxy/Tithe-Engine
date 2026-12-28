// Headless run logic for the harness CLI (plan Step 5). Pure functions: no console, no
// process, no clock. A run builds a named layout on a fresh game, then simulates N minutes
// and records the planet stocks after each minute plus the final stateHash.

import { LAYOUTS, LAYOUT_SETUP } from '../content/layouts.ts'
import { createGame } from '../sim/game.ts'
import { TICKS_PER_SECOND } from '../sim/constants.ts'
import { stateHash } from '../sim/hash.ts'
import { applyLayout } from '../sim/layout.ts'
import { runTicks } from '../sim/tick.ts'
import type { Defs, GameState, ItemId, PlanetId } from '../sim/types.ts'

export type RunOptions = { layout: string; seed: string; minutes: number }
export type MinuteLine = { minute: number; ember: Record<ItemId, number>; mire: Record<ItemId, number>; rime: Record<ItemId, number> }
export type RunResult = { lines: MinuteLine[]; hash: string; state: GameState }

export const TICKS_PER_MINUTE = 60 * TICKS_PER_SECOND

export function layoutNames(): string[] {
  return Object.keys(LAYOUTS)
}

/** Fresh game with the named layout applied. Throws on an unknown layout or a rejected command. */
export function buildLayoutState(defs: Defs, layout: string, seed: string): GameState {
  const commands = LAYOUTS[layout]
  if (commands === undefined) throw new Error(`unknown layout: ${layout}`)
  const out = applyLayout(createGame(defs, seed), defs, commands, LAYOUT_SETUP[layout])
  if (out.rejected.length > 0) throw new Error(`layout ${layout} rejected: ${out.rejected.join('; ')}`)
  return out.state
}

function stockOf(state: GameState, planet: PlanetId): Record<ItemId, number> {
  return { ...state.planets[planet].stock }
}

export function runMinutes(defs: Defs, opts: RunOptions): RunResult {
  let state = buildLayoutState(defs, opts.layout, opts.seed)
  const lines: MinuteLine[] = []
  for (let m = 1; m <= opts.minutes; m += 1) {
    state = runTicks(state, defs, TICKS_PER_MINUTE)
    lines.push({ minute: m, ember: stockOf(state, 'ember'), mire: stockOf(state, 'mire'), rime: stockOf(state, 'rime') })
  }
  return { lines, hash: stateHash(state), state }
}

function formatStock(stock: Record<ItemId, number>, order: ItemId[]): string {
  const ids = [...order.filter((id) => id in stock), ...Object.keys(stock).filter((id) => !order.includes(id)).sort()]
  return `{${ids.map((id) => `${id}:${stock[id]}`).join(',')}}`
}

export function formatMinute(line: MinuteLine, order: ItemId[]): string {
  const mm = String(line.minute).padStart(2, '0')
  return `[sim] t=${mm}:00 ember${formatStock(line.ember, order)} mire${formatStock(line.mire, order)} rime${formatStock(line.rime, order)}`
}

/** Output lines of a run: one per minute plus the final hash. */
export function formatRun(result: RunResult, defs: Defs): string[] {
  return [...result.lines.map((l) => formatMinute(l, defs.itemOrder)), `[sim] stateHash=${result.hash}`]
}
