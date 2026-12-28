// Plain-language reasons (plan Step 18). Pure; reads state and defs only.
//   reasonText      sim reject reason (canPlace and friends) -> short player text
//   paletteReason   why a palette entry is disabled right now ("Needs 2 more ore"), or null
//   buildingWhy     the Inspector "Why" row: what is wrong with a building, or null
//   intakeItems     the items that can reach an Intake, for its stock-limit readout
// The sim's own `canPlace` / `missingItem` stay the single source of truth for the rules.

import { buildingAt, depositAt, inBounds, missingItem, neighbor, placeCost } from '../sim/grid.ts'
import { activeRecipe, side2Dir } from '../sim/harness.ts'
import { leftOf, rightOf } from '../sim/logistics.ts'
import type { Building, BuildingKind, Defs, Dir, GameState, ItemId, PlanetId } from '../sim/types.ts'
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

function riggedOn(state: GameState, b: Building) {
  if (b.kind !== 'harness' || b.creatureId === null) return undefined
  return state.creatures.find((c) => c.id === b.creatureId)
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
 * Idle processor at a batch boundary: name the missing quantity for one recipe batch.
 * Buffer capacity is not the batch size. A running cycle (progress > 0) has already spent its inputs.
 */
function idleProcessorWhy(state: GameState, defs: Defs, b: Building): string | null {
  if (b.kind !== 'harness' || b.progress !== 0) return null
  const creature = riggedOn(state, b)
  if (creature === undefined) return null
  const species = defs.species[creature.species]
  if (species === undefined) return null
  const recipe = activeRecipe(defs, species, b)
  if (recipe === null) return null
  const missing: string[] = []
  for (const [item, qty] of Object.entries(recipe.inputs)) {
    const have = b.input[item] ?? 0
    const need = qty - have
    if (need <= 0) continue
    const name = itemName(defs, item)
    missing.push(have === 0 ? `${need} ${name}` : `${need} more ${name}`)
  }
  if (missing.length === 0) return null
  return `${recipe.name} needs ${joinNeeds(missing)}.`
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

/** The directions a building can push items in. */
function outputDirs(b: Building): Dir[] {
  switch (b.kind) {
    case 'belt':
    case 'merger':
    case 'dispenser':
      return [b.dir]
    case 'splitter':
      return [leftOf(b.dir), rightOf(b.dir)]
    case 'filter':
      return b.filterItem === null ? [b.dir] : [b.dir, leftOf(b.dir)]
    case 'harness':
      return b.tier === 2 && b.side2 ? [b.dir, side2Dir(b.dir)] : [b.dir]
    default:
      return []
  }
}

/** The item a building is trying to hand on right now, or null. */
function waitingItem(b: Building): ItemId | null {
  switch (b.kind) {
    case 'belt':
      return b.slots[b.slots.length - 1]?.type ?? null
    case 'splitter':
    case 'merger':
    case 'filter':
      return b.buf?.type ?? null
    case 'harness':
      return b.output[0]?.type ?? null
    case 'dispenser':
      return b.item
    default:
      return null
  }
}

/**
 * The items that can reach the Intake `b`: everything held on, or made by, the chain of buildings
 * that push towards it. Walks upstream, so the answer does not flicker while a belt is between items.
 */
export function intakeItems(state: GameState, defs: Defs, planet: PlanetId, b: Building): ItemId[] {
  const p = state.planets[planet]
  const found = new Set<ItemId>()
  const seen = new Set<string>()
  // `pass` narrows what the path down to the Intake lets through (filters).
  const walk = (to: Building, pass: (item: ItemId) => boolean): void => {
    const add = (item: ItemId | null): void => {
      if (item !== null && pass(item)) found.add(item)
    }
    for (const dir of [0, 1, 2, 3] as const) {
      const n = neighbor(to.x, to.y, dir)
      const id = buildingAt(p, n.x, n.y)
      const s = id === null ? undefined : p.buildings.find((o) => o.id === id)
      if (s === undefined) continue
      const out = outputDirs(s).find((d) => {
        const t = neighbor(s.x, s.y, d)
        return t.x === to.x && t.y === to.y
      })
      if (out === undefined) continue
      let through = pass
      if (s.kind === 'filter' && s.filterItem !== null) {
        const filtered = s.filterItem
        const left = out !== s.dir
        through = (item) => (item === filtered) === left && pass(item)
      }
      const key = `${s.id}>${to.id}`
      if (seen.has(key) || seen.size > p.buildings.length * 4) continue
      seen.add(key)
      if (s.kind === 'belt') for (const slot of s.slots) add(slot?.type ?? null)
      else if (s.kind === 'dispenser') {
        if (s.item !== null && through(s.item)) found.add(s.item)
      } else if (s.kind === 'harness') {
        for (const item of s.output) add(item.type)
        const creature = riggedOn(state, s)
        const species = creature === undefined ? undefined : defs.species[creature.species]
        if (species !== undefined) {
          add(species.role === 'harvester' ? depositAt(p, s.x, s.y) : (activeRecipe(defs, species, s)?.output ?? null))
        }
        continue
      } else if (s.kind !== 'trap') add(waitingItem(s))
      walk(s, through)
    }
  }
  walk(b, () => true)
  return defs.itemOrder.filter((id) => found.has(id))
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
