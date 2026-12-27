// Grid growth (tribute-tier-2 plan, T2-3): a planet takes its larger size once. New rows and columns are
// added at the bottom and right, so buildings keep their coordinates. `tiles` is row-major, so it is rebuilt
// from `buildings`; deposits the planet does not have yet are appended. A planet already that size is left alone.

import type { PlanetDef, PlanetState } from './types.ts'

/** Grow `planet` to `expansion`. Mutates `planet`. */
export function growPlanet(planet: PlanetState, expansion: NonNullable<PlanetDef['expansion']>): void {
  const { width, height } = expansion
  if (planet.size.width === width && planet.size.height === height) return
  const tiles = new Array<number | null>(width * height).fill(null)
  for (const b of planet.buildings) tiles[b.y * width + b.x] = b.id
  planet.size = { width, height }
  planet.tiles = tiles
  for (const d of expansion.deposits) {
    if (!planet.deposits.some((o) => o.x === d.x && o.y === d.y)) planet.deposits.push({ ...d })
  }
}
