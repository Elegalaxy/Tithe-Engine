// Layout loader (plan Step 5). A layout is a list of commands applied in order to a game
// state via applyCommand, plus an optional `setup` for things no command can do: setting a
// planet's stock so a layout can feed its dispensers. A rejected command is skipped and
// reported as "<type> -> <reason>". The input state is never mutated.

import { applyCommand } from './commands.ts'
import type { Command, Defs, GameState, ItemId, PlanetId } from './types.ts'

export type LayoutSetup = {
  /** Stock per planet after the setup; each listed item replaces the current amount. */
  stock?: Partial<Record<PlanetId, Record<ItemId, number>>>
}

export type LayoutResult = { state: GameState; rejected: string[] }

export function applyLayout(state: GameState, defs: Defs, commands: Command[], setup?: LayoutSetup): LayoutResult {
  let current = structuredClone(state)
  for (const planetId of ['ember', 'mire'] as const) {
    const stock = setup?.stock?.[planetId]
    if (stock === undefined) continue
    for (const [item, qty] of Object.entries(stock)) current.planets[planetId].stock[item] = qty
  }
  const rejected: string[] = []
  for (const cmd of commands) {
    const out = applyCommand(current, defs, cmd)
    if (out.result.ok) current = out.state
    else rejected.push(`${cmd.type} -> ${out.result.reason}`)
  }
  return { state: current, rejected }
}
