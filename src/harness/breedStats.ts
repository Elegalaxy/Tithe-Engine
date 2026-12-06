// Breeding measurement (plan Step 24d; GAME_DESIGN 7). Pure: no console, no clock, no process.
// `npm run sim -- --breed-stats [--seeds n] [--set path=value]` rolls `BREEDS_PER_SEED` breeds per seed
// through the real `rollTraits` on a seeded 'breed' stream and reports against the aim (+1 in some
// trait every 3 to 4 breeds). Two experiments:
//   - Independent pairs: each breed uses two fresh wild parents (the first generation a player sees).
//     Reports mutated traits per breed, net trait change vs the parents' average, and how often the
//     child beats its better parent on any trait (so breeds per such event = 1 / rate).
//   - Selection lineage: per trait, start from two wild parents and keep breeding the two best on that
//     trait (the child replaces the worse parent only when strictly better); counts breeds until the
//     pool's best value of that trait is one higher (capped at LINEAGE_CAP).
// May import src/sim and src/content only.

import { createRng } from '../sim/rng.ts'
import { rollTraits } from '../sim/breeding.ts'
import { rollWild } from '../sim/creatures.ts'
import type { Defs, RngStream, Traits } from '../sim/types.ts'
import { applyOverrides } from './journey.ts'
import type { CommandOutput } from './journey.ts'

export const BREEDS_PER_SEED = 1000
export const LINEAGE_CAP = 400
const KEYS = ['speed', 'yield', 'appetite'] as const

export type BreedStats = {
  breeds: number
  meanMutatedTraits: number
  meanNetChange: number
  anyBeatsBestParentRate: number
  breedsPerBeat: number
  lineageRuns: number
  lineageMeanBreedsPerPlusOne: number
  lineageUnfinished: number
}

function wildParent(stream: RngStream, defs: Defs): Traits {
  const w = rollWild(stream, 'mole', defs)
  return { speed: w.speed, yield: w.yield, appetite: w.appetite }
}

/** Measure `seeds` seeds of `BREEDS_PER_SEED` breeds (and as many lineage runs per trait). */
export function measureBreeding(defs: Defs, seeds: number, baseSeed = 'breed-stats'): BreedStats {
  let breeds = 0
  let mutated = 0
  let net = 0
  let beats = 0
  let lineageRuns = 0
  let lineageBreeds = 0
  let lineageUnfinished = 0
  for (let s = 1; s <= seeds; s += 1) {
    const rng = createRng(`${baseSeed}-${s}`)
    const stream = rng.breed
    for (let i = 0; i < BREEDS_PER_SEED; i += 1) {
      const a = wildParent(rng.catch, defs)
      const b = wildParent(rng.catch, defs)
      const r = rollTraits(stream, a, b, defs)
      breeds += 1
      mutated += r.mutated
      let anyBeat = false
      for (const k of KEYS) {
        net += r.traits[k] - (a[k] + b[k]) / 2
        if (r.traits[k] > Math.max(a[k], b[k])) anyBeat = true
      }
      if (anyBeat) beats += 1
    }
    for (const focus of KEYS) {
      for (let i = 0; i < BREEDS_PER_SEED / 10; i += 1) {
        let hi = wildParent(rng.catch, defs)
        let lo = wildParent(rng.catch, defs)
        if (lo[focus] > hi[focus]) [hi, lo] = [lo, hi]
        const target = hi[focus] + 1
        let n = 0
        let done = false
        while (n < LINEAGE_CAP) {
          n += 1
          const child = rollTraits(stream, hi, lo, defs).traits
          if (child[focus] > lo[focus]) {
            lo = child
            if (lo[focus] > hi[focus]) [hi, lo] = [lo, hi]
          }
          if (hi[focus] >= target) {
            done = true
            break
          }
        }
        lineageRuns += 1
        lineageBreeds += n
        if (!done) lineageUnfinished += 1
      }
    }
  }
  const rate = beats / breeds
  return {
    breeds,
    meanMutatedTraits: mutated / breeds,
    meanNetChange: net / breeds,
    anyBeatsBestParentRate: rate,
    breedsPerBeat: rate > 0 ? 1 / rate : Infinity,
    lineageRuns,
    lineageMeanBreedsPerPlusOne: lineageBreeds / lineageRuns,
    lineageUnfinished,
  }
}

export function formatBreedStats(st: BreedStats, defs: Defs): string[] {
  const f = (n: number, d = 2) => n.toFixed(d)
  const b = defs.tuning.breeding
  return [
    `[breed] mutationPct=${b.mutationPct} step=${b.mutationStep}; aim: +1 in some trait every 3 to 4 breeds`,
    `[breed] independent wild pairs, ${st.breeds} breeds`,
    `[breed]   mean mutated traits per breed      ${f(st.meanMutatedTraits)}`,
    `[breed]   mean net trait change per breed     ${f(st.meanNetChange, 3)} (sum over traits, vs parents' average)`,
    `[breed]   child beats best parent on a trait  ${f(st.anyBeatsBestParentRate * 100, 1)}% of breeds = 1 per ${f(st.breedsPerBeat)} breeds`,
    `[breed] selection lineage (keep the two best on one trait), ${st.lineageRuns} runs`,
    `[breed]   breeds per +1 of the best trait     ${f(st.lineageMeanBreedsPerPlusOne)} (${st.lineageUnfinished} runs hit the cap of ${LINEAGE_CAP})`,
  ]
}

/** `--breed-stats` mode. `argv` is process.argv.slice(2). */
export function breedStatsCommand(argv: readonly string[], defs: Defs): CommandOutput {
  let seeds = 10
  const sets: string[] = []
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--breed-stats') continue
    const value = argv[i + 1]
    if ((arg !== '--seeds' && arg !== '--set') || value === undefined || value.startsWith('--')) {
      return { lines: [`error: bad argument ${JSON.stringify(arg)} in --breed-stats mode (use --seeds <1-1000> and --set path=value)`], exitCode: 1 }
    }
    i += 1
    if (arg === '--seeds') {
      if (!/^[1-9][0-9]*$/.test(value) || Number(value) > 1000) return { lines: [`error: --seeds must be an integer from 1 to 1000, received ${JSON.stringify(value)}`], exitCode: 1 }
      seeds = Number(value)
    } else sets.push(value)
  }
  let effective: Defs
  try {
    effective = applyOverrides(defs, sets)
  } catch (e) {
    return { lines: [`error: ${e instanceof Error ? e.message : String(e)}`], exitCode: 1 }
  }
  return { lines: formatBreedStats(measureBreeding(effective, seeds), effective), exitCode: 0 }
}

