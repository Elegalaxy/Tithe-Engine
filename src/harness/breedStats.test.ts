// Breeding measurement tests (plan Step 24d): deterministic, honest numbers, aim met with the shipped odds.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { breedStatsCommand, measureBreeding } from './breedStats.ts'

describe('measureBreeding', () => {
  it('is deterministic for the same seeds', () => {
    expect(measureBreeding(DEFS, 2)).toEqual(measureBreeding(DEFS, 2))
  })

  it('mutated traits per breed matches three rolls at the tuned chance', () => {
    const st = measureBreeding(DEFS, 5)
    expect(st.meanMutatedTraits).toBeGreaterThan((3 * DEFS.tuning.breeding.mutationPct) / 100 - 0.06)
    expect(st.meanMutatedTraits).toBeLessThan((3 * DEFS.tuning.breeding.mutationPct) / 100 + 0.06)
    expect(Math.abs(st.meanNetChange)).toBeLessThan(0.3)
  })

  it('meets the aim: a child beats its better parent on some trait every 3 to 4 breeds', () => {
    const st = measureBreeding(DEFS, 10)
    expect(st.breedsPerBeat).toBeGreaterThan(2.9)
    expect(st.breedsPerBeat).toBeLessThan(4.1)
    expect(st.lineageUnfinished).toBe(0)
  })
})

describe('breedStatsCommand', () => {
  it('prints the report and rejects bad arguments', () => {
    const ok = breedStatsCommand(['--breed-stats', '--seeds', '1'], DEFS)
    expect(ok.exitCode).toBe(0)
    expect(ok.lines.join('\n')).toContain('breeds per +1')
    expect(breedStatsCommand(['--breed-stats', '--seeds', '0'], DEFS).exitCode).toBe(1)
    expect(breedStatsCommand(['--breed-stats', '--nope'], DEFS).exitCode).toBe(1)
  })
})
