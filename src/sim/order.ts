// Update order for one planet's buildings (plan Step 4): downstream first, so an item never
// moves twice and a full belt frees its slot before the belt behind it tries to push.
// Non-belt buildings come first (by id), then belts by distance to the end of their chain
// (belt steps until a non-belt tile or the grid edge), smallest first, ties by id. Belts on
// a cycle have no end; they go last, ordered by id. Burrow ends count as belts: a mouth's
// chain goes on at its exit. Recomputed every tick.

import { burrowPartner, isBurrowEnd } from './burrow.ts'
import { buildingAt, neighbor } from './grid.ts'
import type { Building, PlanetState } from './types.ts'

/** The belt or burrow end that `b` pushes into, or null where its chain ends. */
function nextInChain(planet: PlanetState, b: Building, byId: ReadonlyMap<number, Building>, maxHidden: number): number | null {
  if (b.kind === 'burrow') return burrowPartner(planet, b, maxHidden, byId)?.id ?? null
  const n = neighbor(b.x, b.y, b.dir)
  const next = buildingAt(planet, n.x, n.y)
  const nb = next === null ? undefined : byId.get(next)
  if (nb === undefined) return null
  // An exit takes nothing from the surface, and a mouth only from behind.
  return nb.kind === 'belt' || (nb.kind === 'burrow' && nb.dir === b.dir) ? nb.id : null
}

export function updateOrder(planet: PlanetState, maxHidden: number): number[] {
  const byId = new Map<number, Building>()
  const nonBelts: number[] = []
  const belts: number[] = []
  for (const b of planet.buildings) {
    byId.set(b.id, b)
    if (b.kind === 'belt' || isBurrowEnd(b)) belts.push(b.id)
    else nonBelts.push(b.id)
  }
  nonBelts.sort((a, b) => a - b)

  const dist = new Map<number, number>()
  const CYCLE = Number.POSITIVE_INFINITY
  for (const start of belts) {
    if (dist.has(start)) continue
    // Walk the chain, then assign distances back from the end.
    const path: number[] = []
    const onPath = new Set<number>()
    let cur: number | null = start
    let base = 0
    while (cur !== null) {
      const known = dist.get(cur)
      if (known !== undefined) {
        base = known
        break
      }
      if (onPath.has(cur)) {
        base = CYCLE
        break
      }
      const b = byId.get(cur)
      if (b === undefined) break
      path.push(cur)
      onPath.add(cur)
      cur = nextInChain(planet, b, byId, maxHidden)
      if (cur === null) base = 0
    }
    for (let i = path.length - 1; i >= 0; i -= 1) {
      const id = path[i]
      if (id === undefined) continue
      base = base === CYCLE ? CYCLE : base + 1
      dist.set(id, base)
    }
  }
  belts.sort((a, b) => {
    const da = dist.get(a) ?? CYCLE
    const db = dist.get(b) ?? CYCLE
    if (da !== db) return da < db ? -1 : 1
    return a - b
  })
  return [...nonBelts, ...belts]
}
