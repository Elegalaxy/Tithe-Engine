// Breeding and eggs (GAME_DESIGN 7, 15 D12; plan Step 11).
// `breedTraits` rolls each trait on the 'breed' stream in the fixed order speed, yield, appetite:
// draw 1 picks a parent (0 = a, 1 = b), draw 2 is the mutation roll (< mutationPct of 100 mutates),
// and only on a mutation a third draw picks the sign. The result is clamped to the trait range.
// Eggs are rolled when breeding starts (parents are not locked, D12), hold one pen slot, and hatch
// once the clock reaches `hatchTick` into a penned creature with a full meter (the egg id becomes the
// creature id). `stepEggs` is the per-planet tick hook; hatching never needs a free slot.

import { nextInt } from './rng.ts'
import type { Creature, Defs, GameState, PlanetState, RngStream, Traits } from './types.ts'

const TRAIT_KEYS = ['speed', 'yield', 'appetite'] as const

function clampTrait(value: number, defs: Defs): number {
  return Math.min(defs.tuning.traits.max, Math.max(defs.tuning.traits.min, value))
}

/** Roll an egg's traits from two parents on the given stream (the 'breed' stream). */
export function breedTraits(
  stream: RngStream,
  a: Pick<Creature, 'speed' | 'yield' | 'appetite'>,
  b: Pick<Creature, 'speed' | 'yield' | 'appetite'>,
  defs: Defs,
): Traits {
  const cfg = defs.tuning.breeding
  const out: Traits = { speed: 0, yield: 0, appetite: 0 }
  for (const key of TRAIT_KEYS) {
    let value = nextInt(stream, 0, 1) === 0 ? a[key] : b[key]
    if (nextInt(stream, 0, 99) < cfg.mutationPct) {
      value += nextInt(stream, 0, 1) === 0 ? -cfg.mutationStep : cfg.mutationStep
    }
    out[key] = clampTrait(value, defs)
  }
  return out
}

/** Hatch every due egg of the planet into a penned creature. Mutates `state`. */
export function stepEggs(state: GameState, defs: Defs, planet: PlanetState): void {
  if (planet.eggs.length === 0) return
  const due = planet.eggs.filter((e) => state.tick + 1 >= e.hatchTick)
  if (due.length === 0) return
  planet.eggs = planet.eggs.filter((e) => state.tick + 1 < e.hatchTick)
  for (const egg of due) {
    state.creatures.push({
      id: egg.id,
      species: egg.species,
      planet: planet.id,
      speed: egg.traits.speed,
      yield: egg.traits.yield,
      appetite: egg.traits.appetite,
      feed: defs.tuning.hunger.feedMaxUnits,
      rig: null,
      dropProgress: 0,
      dropIndex: 0,
    })
    state.events.push({
      type: 'hatched',
      tick: state.tick,
      planet: planet.id,
      creatureId: egg.id,
      species: egg.species,
    })
  }
}
