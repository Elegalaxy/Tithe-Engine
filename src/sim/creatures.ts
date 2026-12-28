// Creature model helpers (GAME_DESIGN 5.1 and 5.2, plan section 4). Pure and integer-only.
// Traits are 1..10; wild rolls come from the 'catch' stream. Feed is a meter in units
// (4 diet items = feedMaxUnits). Hunger: well-fed above wellFedAboveUnits, hungry 1..that, dormant 0.
// Work per tick is the integer product hungerPct x harnessPct x lockdownPct; a cycle completes
// when accumulated work reaches cycleTicks x WORK_PER_CYCLE_TICK (PERCENT^3 = 1_000_000).

import { PERCENT } from './constants.ts'
import { nextInt } from './rng.ts'
import type { Creature, Defs, HarnessTier, RngStream, SpeciesId, Traits } from './types.ts'

export type HungerState = 'wellFed' | 'hungry' | 'dormant'

/** Work units that equal one tick of base-rate work (100 x 100 x 100). */
export const WORK_PER_CYCLE_TICK = PERCENT * PERCENT * PERCENT

export type WildRoll = Traits & { species: SpeciesId; feed: number }

/** Roll a wild creature's traits on the given stream (the 'catch' stream) with the meter full. */
export function rollWild(stream: RngStream, species: SpeciesId, defs: Defs): WildRoll {
  const t = defs.tuning.traits
  const speed = nextInt(stream, t.wildSpeed[0], t.wildSpeed[1])
  const yieldTrait = nextInt(stream, t.wildYield[0], t.wildYield[1])
  const appetite = nextInt(stream, t.wildAppetite[0], t.wildAppetite[1])
  return { species, speed, yield: yieldTrait, appetite, feed: defs.tuning.hunger.feedMaxUnits }
}

/** Ticks of base-rate work in one cycle: round(baseTicks x 10 / (cycleSpeedBase + speed)). */
export function cycleTicks(baseTicks: number, speed: number, defs: Defs): number {
  const scale = defs.tuning.hunger.cycleSpeedBase + speed
  // Integer round-half-up of baseTicks x 10 / scale.
  return Math.floor((baseTicks * 10 * 2 + scale) / (scale * 2))
}

export function hungerState(feed: number, defs: Defs): HungerState {
  if (feed <= 0) return 'dormant'
  return feed > defs.tuning.hunger.wellFedAboveUnits ? 'wellFed' : 'hungry'
}

/** Integer product-percent of work per tick: hungerPct x harnessPct x lockdownPct. */
export function workPct(creature: Pick<Creature, 'feed'>, harnessTier: HarnessTier, lockdown: boolean, defs: Defs): number {
  const state = hungerState(creature.feed, defs)
  const hunger = defs.tuning.hunger
  const hungerPct = state === 'wellFed' ? hunger.wellFedPct : state === 'hungry' ? hunger.hungryPct : 0
  const harnessPct = defs.tuning.harness.outputPct[harnessTier - 1]
  const lockdownPct = lockdown ? defs.tuning.shield.lockdownWorkPct : PERCENT
  return hungerPct * harnessPct * lockdownPct
}

/** Drain one tick of feed (feedBaseTenths x appetite), clamped at 0. Mutates and returns the new feed. */
export function drainFeed(creature: Creature, defs: Defs): number {
  const drain = defs.species[creature.species].feedBaseTenths * creature.appetite
  creature.feed = Math.max(0, creature.feed - drain)
  return creature.feed
}

/** GAME_DESIGN 5.1: essence value = speed + yield + (11 - appetite). */
export function essenceOf(c: Pick<Creature, 'speed' | 'yield' | 'appetite'>, defs: Defs): number {
  return c.speed + c.yield + (defs.tuning.traits.max + 1 - c.appetite)
}
