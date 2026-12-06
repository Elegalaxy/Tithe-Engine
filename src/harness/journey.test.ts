// Tests for the journey batch, overrides, formatting and the player CLI path (plan Step 23), including --policy.
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { parsePlayerArgs } from './args.ts'
import { applyOverrides, journeySeeds, percentile, playerCommand, runJourney } from './journey.ts'

const D = { minutes: 150, seeds: 20 }

describe('percentile', () => {
  it('uses nearest rank', () => {
    const xs = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]
    expect(percentile(xs, 10)).toBe(1)
    expect(percentile(xs, 50)).toBe(5)
    expect(percentile(xs, 90)).toBe(9)
    expect(percentile(xs, 100)).toBe(10)
    expect(percentile([], 50)).toBeNaN()
  })
})

describe('parsePlayerArgs', () => {
  it('parses single and batch runs', () => {
    expect(parsePlayerArgs(['--player', '--seed', 's', '--minutes', '30'], D)).toEqual({
      ok: true,
      options: { seed: 's', policy: 'floor', seeds: null, minutes: 30, json: false, sets: [] },
    })
    expect(parsePlayerArgs(['--player', '--seeds', '5', '--json', '--set', 'a.b=1'], D)).toEqual({
      ok: true,
      options: { seed: 'journey', policy: 'floor', seeds: 5, minutes: 150, json: true, sets: ['a.b=1'] },
    })
  })
  it('rejects bad input', () => {
    const err = (...a: string[]) => {
      const r = parsePlayerArgs(a, D)
      if (r.ok) throw new Error('expected error')
      return r.error
    }
    expect(err('--player')).toContain('--seed is required')
    expect(err('--player', '--seed', 's', '--minutes', '0')).toContain('--minutes')
    expect(err('--player', '--seeds', '1000')).toContain('--seeds')
    expect(err('--player', '--seed', 's', '--layout', 'x')).toContain('unknown flag')
    expect(err('--seed', 's')).toContain('--player is required')
  })
})

describe('applyOverrides', () => {
  it('changes a number on a copy and mirrors the harness cost', () => {
    const d = applyOverrides(DEFS, ['shield.sealShieldPoints=3', 'harness.buildCost.ember.ore=9'])
    expect(d.tuning.shield.sealShieldPoints).toBe(3)
    expect(DEFS.tuning.shield.sealShieldPoints).toBe(2)
    expect(d.buildings.harness.cost.ember.ore).toBe(9)
    expect(DEFS.buildings.harness.cost.ember.ore).toBe(6)
  })
  it('rejects unknown paths and bad values', () => {
    expect(() => applyOverrides(DEFS, ['nope.x=1'])).toThrow('no tuning number')
    expect(() => applyOverrides(DEFS, ['shield.sealShieldPoints=abc'])).toThrow('expected a number')
    expect(() => applyOverrides(DEFS, ['shield'])).toThrow('path=value')
  })
})

describe('runJourney and playerCommand', { timeout: 30000 }, () => {
  it('summarizes a batch over seeds', () => {
    expect(journeySeeds('j', 2)).toEqual(['j-1', 'j-2'])
    const j = runJourney(DEFS, { seed: 'j', seeds: 3, minutes: 150 })
    expect(j.summary.completed).toBe(3)
    expect(j.summary.rejectedTotal).toBe(0)
    const tier1 = j.summary.milestones.find((m) => m.id === 'tier1')!
    expect(tier1.reached).toBe(3)
    expect(tier1.p10!).toBeLessThanOrEqual(tier1.median!)
    expect(tier1.median!).toBeLessThanOrEqual(tier1.p90!)
  })
  it('prints a timeline, JSON, and exit codes', () => {
    const ok = playerCommand(['--player', '--seed', 'a', '--minutes', '60'], DEFS)
    expect(ok.exitCode).toBe(0)
    expect(ok.lines.join('\n')).toContain('tier 1 complete')
    const json = playerCommand(['--player', '--seed', 'a', '--json'], DEFS)
    expect(JSON.parse(json.lines[0]).completed).toBe(true)
    const capped = playerCommand(['--player', '--seed', 'a', '--minutes', '5'], DEFS)
    expect(capped.exitCode).toBe(2)
    expect(capped.lines.join('\n')).toContain('STALLED in phase')
    expect(playerCommand(['--player'], DEFS).exitCode).toBe(1)
    expect(playerCommand(['--player', '--seed', 'a', '--policy', 'nope'], DEFS).exitCode).toBe(1)
    const casual = playerCommand(['--player', '--seed', 'a', '--policy', 'casual', '--minutes', '60'], DEFS)
    expect(casual.exitCode).toBe(0)
    expect(casual.lines.join('\n')).toContain('policy=casual')
    expect(ok.lines.join('\n')).toContain('policy=floor')
    expect(playerCommand(['--player', '--seed', 'a', '--set', 'zzz=1'], DEFS).exitCode).toBe(1)
  })
})
