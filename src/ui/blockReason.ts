// Plain-language reasons (plan Step 18). Pure; reads state and defs only.
//   reasonText      sim reject reason (canPlace and friends) -> short player text
//   paletteReason   why a palette entry is disabled right now ("Needs 2 more ore"), or null
//   buildingWhy     the Inspector "Why" row: what is wrong with a building, or null
// The sim's own `canPlace` / `missingItem` stay the single source of truth for the rules.

import { burrowPartner, isBurrowEnd } from '../sim/burrow.ts'
import type { BurrowEnd } from '../sim/burrow.ts'
import { buildingAt, inBounds, missingItem, neighbor, placeCost } from '../sim/grid.ts'
import { activeRecipe } from '../sim/harness.ts'
import { intakeItems, riggedOn, waitingItem } from '../sim/intake.ts'
import type { Building, BuildingKind, Creature, Defs, GameState, ItemId, PlanetId, RecipeDef } from '../sim/types.ts'
import { dirName } from './format.ts'
import { trapView } from './penView.ts'

function itemName(defs: Defs, id: string): string {
  return defs.items[id]?.name.toLowerCase() ?? id
}

function planetName(defs: Defs, id: string): string {
  return defs.planets[id as PlanetId]?.name ?? id
}

function capitalize(text: string): string {
  return text.length === 0 ? text : text[0].toUpperCase() + text.slice(1)
}

function joinNeeds(parts: string[]): string {
  if (parts.length <= 1) return parts[0] ?? ''
  if (parts.length === 2) return `${parts[0]} and ${parts[1]}`
  return `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`
}

/** Dormant harness: name the diet and a feed action. Unknown species keep the generic line. */
function dormantWhy(state: GameState, defs: Defs, b: Building): string {
  const creature = riggedOn(state, b)
  const species = creature === undefined ? undefined : defs.species[creature.species]
  if (species === undefined) return 'The creature is dormant (out of food). Feed it.'
  const diet = itemName(defs, species.diet)
  return `The creature is dormant (out of ${diet}). Top up, or belt ${diet} into the harness.`
}

/**
 * The inputs an idle processor still lacks for one batch, or null when it is not waiting on inputs.
 * Buffer capacity is not the batch size. A running cycle (progress > 0) has already spent its inputs.
 */
export function missingInputs(
  defs: Defs,
  creature: Creature,
  b: Extract<Building, { kind: 'harness' }>,
): { recipe: RecipeDef; missing: { item: ItemId; need: number; have: number }[] } | null {
  if (b.progress !== 0) return null
  const species = defs.species[creature.species]
  if (species === undefined) return null
  const recipe = activeRecipe(defs, species, b)
  if (recipe === null) return null
  const missing = Object.entries(recipe.inputs).flatMap(([item, qty]) => {
    const have = b.input[item] ?? 0
    return qty > have ? [{ item, need: qty - have, have }] : []
  })
  return missing.length === 0 ? null : { recipe, missing }
}

/** Idle processor at a batch boundary: name the missing quantity for one recipe batch. */
function idleProcessorWhy(state: GameState, defs: Defs, b: Building): string | null {
  if (b.kind !== 'harness') return null
  const creature = riggedOn(state, b)
  const waiting = creature === undefined ? null : missingInputs(defs, creature, b)
  if (waiting === null) return null
  const parts = waiting.missing.map(({ item, need, have }) => `${need} ${have === 0 ? '' : 'more '}${itemName(defs, item)}`)
  return `${waiting.recipe.name} needs ${joinNeeds(parts)}.`
}

/** Short player-facing text for a sim reject reason. Unknown reasons are shown capitalised. */
export function reasonText(reason: string, defs: Defs): string {
  const afford = /^cannot afford: missing (\d+) (.+)$/.exec(reason)
  if (afford !== null) return `Needs ${afford[1]} more ${itemName(defs, afford[2])}`
  const need = /^need (\d+) (.+)$/.exec(reason)
  if (need !== null) return `Needs ${need[1]} ${itemName(defs, need[2])}`
  const only = /^(\w+) only on (.+)$/.exec(reason)
  if (only !== null) {
    const names = only[2].split(', ').map((p) => planetName(defs, p))
    return `${defs.buildings[only[1] as BuildingKind]?.name ?? capitalize(only[1])} only on ${names.join(' or ')}`
  }
  const noStock = /^no (.+) in stock$/.exec(reason)
  if (noStock !== null) return `No ${itemName(defs, noStock[1])} in stock`
  switch (reason) {
    case 'burrow too long':
      return `Too long: a Burrow hides at most ${defs.tuning.logistics.burrowMaxHidden} tiles`
    case 'burrow interrupted':
      return 'Another Burrow end facing that way is in between'
    case 'ship not repaired':
      return 'Repair the ship first'
    case 'rime not charted':
      return `${planetName(defs, 'rime')} is not charted yet`
    case 'route unchanged':
      return 'The ship is already on that route'
    case 'no bait set':
      return 'Pick a bait first'
    case 'bait full':
      return 'Bait store is full'
    case 'not a trap':
      return 'That is not a trap'
    case 'occupied':
      return 'Tile is occupied'
    case 'out of bounds':
      return 'Outside the grid'
    case 'planet locked':
      return 'Planet is locked'
    case 'deposit accepts only harness':
      return 'Deposits take only a harness'
    case 'nothing there':
      return 'Nothing there'
    case 'invalid command':
      return 'Invalid action'
    case 'no free slot':
      return 'No free pen slot'
    case 'no more slots to buy':
      return 'All slot upgrades bought'
    case 'creature is rigged':
      return 'Unrig the creature first'
    case 'meter full':
      return 'Meter is full'
    case 'harness occupied':
      return 'That harness is occupied'
    case 'harvester needs a deposit':
      return 'A harvester needs a deposit'
    case 'processor cannot work a deposit':
      return 'Processors cannot work a deposit'
    case 'species cannot run that recipe':
      return 'This creature cannot run that recipe'
    default:
      return capitalize(reason)
  }
}

/** "Stock limit reached: 40 cloth." when the limit of `intake` holds back `item`, else null. */
function limitWhy(state: GameState, defs: Defs, planet: PlanetId, intake: Building, item: ItemId | null): string | null {
  if (intake.kind !== 'intake' || intake.limit === null || item === null) return null
  if ((state.planets[planet].stock[item] ?? 0) < intake.limit) return null
  return `Stock limit reached: ${intake.limit} ${itemName(defs, item)}.`
}

/** Why `kind` cannot be chosen on `planet` right now (tile-independent), or null. */
export function paletteReason(state: GameState, defs: Defs, planet: PlanetId, kind: BuildingKind): string | null {
  const def = defs.buildings[kind]
  if (def === undefined) return 'Unknown building'
  const p = state.planets[planet]
  if (!p.unlocked) return 'Planet is locked'
  if (def.planets !== undefined && !def.planets.includes(planet)) {
    return `${def.name} only on ${def.planets.map((id) => planetName(defs, id)).join(' or ')}`
  }
  const missing = missingItem(p.stock, placeCost(state, defs, planet, kind), defs.itemOrder)
  if (missing !== null) return `Needs ${missing.amount} more ${itemName(defs, missing.item)}`
  return null
}

/** What is wrong with a Burrow end: no other end, or (a mouth) an exit with no room. */
function burrowWhy(state: GameState, defs: Defs, planet: PlanetId, b: BurrowEnd): string | null {
  const max = defs.tuning.logistics.burrowMaxHidden
  const other = burrowPartner(state.planets[planet], b, max)
  if (other === null) {
    const facing = `facing ${dirName(b.dir)}, with at most ${max} tiles between`
    return b.kind === 'burrow' ? `No exit: place a Burrow ahead of it, ${facing}.` : `No mouth: place a Burrow behind it, ${facing}.`
  }
  if (b.kind === 'burrow' && b.status === 'blocked') return `The exit at ${other.x}, ${other.y} is full: clear what is ahead of it.`
  return null
}

/** The Inspector "Why" row for a building, or null when there is nothing to explain. */
export function buildingWhy(state: GameState, defs: Defs, planet: PlanetId, b: Building): string | null {
  if (b.kind === 'trap') {
    const v = trapView(state, defs, planet, b, 0)
    return v.status === 'armed' ? null : v.note
  }
  if (b.kind === 'intake') {
    for (const item of intakeItems(state, defs, planet, b)) {
      const why = limitWhy(state, defs, planet, b, item)
      if (why !== null) return why
    }
    return null
  }
  if (isBurrowEnd(b)) {
    const why = burrowWhy(state, defs, planet, b)
    // A blocked exit is explained like a belt, by what it faces.
    if (why !== null || b.kind === 'burrow' || b.status !== 'blocked') return why
  }
  switch (b.status) {
    case 'noRecipe':
      return 'No recipe selected.'
    case 'empty':
      return b.kind === 'harness' ? 'No creature is rigged here.' : null
    case 'dormant':
      return dormantWhy(state, defs, b)
    case 'blocked':
      break
    case 'idle':
      if (b.kind === 'harness') {
        const idle = idleProcessorWhy(state, defs, b)
        if (idle !== null) return idle
      }
      if (b.kind === 'dispenser' && b.item === null) return 'No item chosen: pick what to dispense.'
      return null
    default:
      if (b.kind === 'dispenser' && b.item === null) return 'No item chosen: pick what to dispense.'
      return null
  }
  const p = state.planets[planet]
  if (b.kind === 'splitter') return 'Neither side exit can take the held item (a splitter never pushes forward).'
  const n = neighbor(b.x, b.y, b.dir)
  if (!inBounds(p, n.x, n.y)) return 'It faces the edge of the grid.'
  const id = buildingAt(p, n.x, n.y)
  const target = id === null ? undefined : p.buildings.find((o) => o.id === id)
  if (target === undefined) return `Nothing is on the tile it faces (${dirName(b.dir)}). Put a belt or a depot there.`
  const limited = limitWhy(state, defs, planet, target, waitingItem(b))
  if (limited !== null) return limited
  const name = defs.buildings[target.kind]?.name ?? target.kind
  return `The ${name} ahead cannot take it right now: it is full, faces back, or does not accept this item.`
}
