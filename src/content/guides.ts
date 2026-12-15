// Guide layouts for the tutorial's guided opening (plan T3, GAME_DESIGN 14b). Pure data plus one
// helper: the recommended Ember coal line (a harness on a coal seam facing east, belts east, an
// Intake at the end) and `missingGuideTiles`, which says which of those tiles the player still has
// to place. Suggestions only: nothing here ever places anything. The guide is dropped entirely
// (empty list) when it would be impossible: a tile it needs is taken by another building, sits on a
// deposit (belts and Intake never go on one) or falls off the grid. Types only from sim.

import type { Dir, PlanetState } from '../sim/types.ts'

export type GuideKind = 'harness' | 'belt' | 'intake'
export type GuideTile = { kind: GuideKind; x: number; y: number; dir: Dir }

/** Facing east (Dir 1). */
const EAST: Dir = 1

/** The recommended Ember coal line: harness on the middle coal seam, 3 belts, then the Intake. */
export const EMBER_COAL_GUIDE: readonly GuideTile[] = [
  { kind: 'harness', x: 1, y: 2, dir: EAST },
  { kind: 'belt', x: 2, y: 2, dir: EAST },
  { kind: 'belt', x: 3, y: 2, dir: EAST },
  { kind: 'belt', x: 4, y: 2, dir: EAST },
  { kind: 'intake', x: 5, y: 2, dir: EAST },
]

/** Belts laid before the Intake when the harness is the player's own (matches the default guide). */
const GUIDE_BELTS = 3

const DX = [0, 1, 0, -1]
const DY = [-1, 0, 1, 0]

const inGrid = (p: PlanetState, x: number, y: number): boolean => x >= 0 && y >= 0 && x < p.size.width && y < p.size.height
const depositOf = (p: PlanetState, x: number, y: number): string | null => p.deposits.find((d) => d.x === x && d.y === y)?.item ?? null
const buildingOf = (p: PlanetState, x: number, y: number) => {
  const id = p.tiles[y * p.size.width + x] ?? null
  return id === null ? undefined : p.buildings.find((b) => b.id === id)
}

/** Default line from scratch: every tile must be free, harness on coal, the rest on open ground. */
function freshGuide(p: PlanetState): GuideTile[] {
  const out: GuideTile[] = []
  for (const t of EMBER_COAL_GUIDE) {
    if (!inGrid(p, t.x, t.y) || buildingOf(p, t.x, t.y) !== undefined) return []
    const dep = depositOf(p, t.x, t.y)
    if (t.kind === 'harness' ? dep !== 'coal' : dep !== null) return []
    out.push({ ...t })
  }
  return out
}

/** Line from the player's own harness: straight along its facing, from its front tile. */
function lineFrom(p: PlanetState, hx: number, hy: number, dir: Dir): GuideTile[] {
  const out: GuideTile[] = []
  for (let k = 1; k <= p.size.width + p.size.height; k += 1) {
    const x = hx + DX[dir] * k
    const y = hy + DY[dir] * k
    if (!inGrid(p, x, y)) return []
    const b = buildingOf(p, x, y)
    if (b !== undefined) {
      if (b.kind === 'intake') return out
      if (b.kind === 'belt') continue
      return []
    }
    if (depositOf(p, x, y) !== null) return []
    if (k <= GUIDE_BELTS) out.push({ kind: 'belt', x, y, dir })
    else {
      out.push({ kind: 'intake', x, y, dir })
      return out
    }
  }
  return []
}

/**
 * Guide tiles the player still has to place on `planet` (only Ember has a guide), in build order.
 * No harness yet: the default line, or nothing when any of its tiles is blocked. A harness on a coal
 * seam already exists: belts and the Intake along its facing, from its front. Harnesses only on other
 * deposits, or a blocked path: nothing.
 */
export function missingGuideTiles(planet: PlanetState): GuideTile[] {
  if (planet.id !== 'ember') return []
  const harnesses = planet.buildings.filter((b) => b.kind === 'harness')
  if (harnesses.length === 0) return freshGuide(planet)
  const own = harnesses.find((b) => depositOf(planet, b.x, b.y) === 'coal')
  return own === undefined ? [] : lineFrom(planet, own.x, own.y, own.dir)
}
