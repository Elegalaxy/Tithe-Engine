// Layout loader (plan Step 5). A layout is a list of commands applied in order to a game
// state via applyCommand, plus an optional `setup` for things no command can do: setting a
// planet's stock so a layout can feed its dispensers, and `creatures` spawned (and optionally rigged)
// after the commands, using state.nextId. A rejected command is skipped and
// reported as "<type> -> <reason>". The input state is never mutated.

import { applyCommand } from './commands.ts'
import { buildingAt } from './grid.ts'
import { PLANET_IDS } from './types.ts'
import type { Command, Defs, GameState, ItemId, PlanetId, RecipeId, SpeciesId } from './types.ts'

/** A creature spawned directly after the commands (no catch yet); `rig` puts it into the harness at that tile. */
export type LayoutCreature = {
  species: SpeciesId
  planet: PlanetId
  speed: number
  yield: number
  appetite: number
  /** Feed meter units; default full. */
  feed?: number
  rig?: { x: number; y: number }
  /** Recipe for a rigged processor (beetle). Ignored without `rig`. */
  recipe?: RecipeId
}

export type LayoutSetup = {
  creatures?: LayoutCreature[]
  /** Stock per planet after the setup; each listed item replaces the current amount. */
  stock?: Partial<Record<PlanetId, Record<ItemId, number>>>
}

export type LayoutResult = { state: GameState; rejected: string[] }

export function applyLayout(state: GameState, defs: Defs, commands: Command[], setup?: LayoutSetup): LayoutResult {
  let current = structuredClone(state)
  for (const planetId of PLANET_IDS) {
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
  for (const spec of setup?.creatures ?? []) {
    const planet = current.planets[spec.planet]
    let rigId: number | null = null
    if (spec.rig !== undefined) {
      const id = buildingAt(planet, spec.rig.x, spec.rig.y)
      const b = id === null ? undefined : planet.buildings.find((o) => o.id === id)
      if (b === undefined || b.kind !== 'harness' || b.creatureId !== null) {
        rejected.push(`creature ${spec.species} -> no free harness at ${spec.rig.x},${spec.rig.y}`)
        continue
      }
      rigId = b.id
      b.creatureId = current.nextId
      if (spec.recipe !== undefined) b.recipe = spec.recipe
    }
    current.creatures.push({
      id: current.nextId,
      species: spec.species,
      planet: spec.planet,
      speed: spec.speed,
      yield: spec.yield,
      appetite: spec.appetite,
      feed: spec.feed ?? defs.tuning.hunger.feedMaxUnits,
      rig: rigId,
      dropProgress: 0,
      dropIndex: 0,
    })
    current.nextId += 1
  }
  return { state: current, rejected }
}
