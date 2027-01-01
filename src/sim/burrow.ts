// The Burrow: an underground belt pair (QoL plan B1). A mouth (`burrow`) and an exit (`burrowExit`) are each
// two belt slots; items cross from the mouth's front slot to the exit's back slot in one belt step, at any
// length, and nothing is held in between.
//   - Pairing is derived from the grid, never stored: a mouth looks ahead in its facing, at most
//     `burrowMaxHidden` hidden tiles between the ends, and the nearest end with the same facing decides: an
//     exit pairs, another mouth means none. An exit looks back the same way. Anything else, including ends
//     with another facing, is passed over, so tunnels can cross.
//   - A mouth takes items from its back only; an exit takes nothing from the surface (transfer.ts).
//   - An unpaired mouth keeps what it holds and stalls.

import { buildingAt, inBounds, neighbor } from './grid.ts'
import type { Building, PlanetState } from './types.ts'

export type BurrowEnd = Extract<Building, { kind: 'burrow' | 'burrowExit' }>

export function isBurrowEnd(b: Building): b is BurrowEnd {
  return b.kind === 'burrow' || b.kind === 'burrowExit'
}

/** The other end of `b`'s tunnel, or null. `byId` saves a scan per tile for callers that already have it. */
export function burrowPartner(
  planet: PlanetState,
  b: Pick<BurrowEnd, 'kind' | 'x' | 'y' | 'dir'>,
  maxHidden: number,
  byId?: ReadonlyMap<number, Building>,
): BurrowEnd | null {
  const other = b.kind === 'burrow' ? 'burrowExit' : 'burrow'
  // A mouth looks forward, an exit looks back.
  const look = b.kind === 'burrow' ? b.dir : (((b.dir + 2) % 4) as typeof b.dir)
  let at = { x: b.x, y: b.y }
  for (let d = 1; d <= maxHidden + 1; d += 1) {
    at = neighbor(at.x, at.y, look)
    if (!inBounds(planet, at.x, at.y)) return null
    const id = buildingAt(planet, at.x, at.y)
    if (id === null) continue
    const t = byId !== undefined ? byId.get(id) : planet.buildings.find((o) => o.id === id)
    if (t === undefined || !isBurrowEnd(t) || t.dir !== b.dir) continue
    return t.kind === other ? t : null
  }
  return null
}

/**
 * What the Burrow tool places at (x, y) facing `dir`: the exit when the nearest same-facing end behind it is a
 * mouth still looking for one, else a mouth.
 */
export function burrowKindFor(planet: PlanetState, x: number, y: number, dir: BurrowEnd['dir'], maxHidden: number): BurrowEnd['kind'] {
  const mouth = burrowPartner(planet, { kind: 'burrowExit', x, y, dir }, maxHidden)
  return mouth !== null && burrowPartner(planet, mouth, maxHidden) === null ? 'burrowExit' : 'burrow'
}
