// Tests for the journey batch, overrides, formatting and the player CLI path (plan Step 23), including --policy
// (floor, casual, slow) and the end-stock (overproduction) report shape (Step 24e).
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { parsePlayerArgs } from './args.ts'
import { applyOverrides, journeySeeds, percentile, playerCommand, runJourney } from './journey.ts'
import { OVERSTOCK_FACTOR, overproductionReport, tierNeeds } from './overproduction.ts'
import { runPlayer } from './player.ts'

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
      options: { seed: 's', policy: 'floor', seeds: null, minutes: 30, json: false, sets: [], until: 'tier1' },
    })
    expect(parsePlayerArgs(['--player', '--seeds', '5', '--json', '--set', 'a.b=1'], D)).toEqual({
      ok: true,
      options: { seed: 'journey', policy: 'floor', seeds: 5, minutes: 150, json: true, sets: ['a.b=1'], until: 'tier1' },
    })
  })
  it('accepts --policy slow and defaults its minutes cap to 240, unless --minutes is given', () => {
    expect(parsePlayerArgs(['--player', '--seed', 's', '--policy', 'slow'], D)).toEqual({
      ok: true,
      options: { seed: 's', policy: 'slow', seeds: null, minutes: 240, json: false, sets: [], until: 'tier1' },
    })
    const given = parsePlayerArgs(['--player', '--seed', 's', '--minutes', '90', '--policy', 'slow'], D)
    expect(given.ok && given.options.minutes).toBe(90)
    const casual = parsePlayerArgs(['--player', '--seed', 's', '--policy', 'casual'], D)
    expect(casual.ok && casual.options.minutes).toBe(150)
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

describe('end-stock (overproduction) report', { timeout: 20000 }, () => {
  it('derives the tier 1 needs from content', () => {
    const t = DEFS.tuning
    const needs = tierNeeds(DEFS, 1)
    expect(needs.seal).toBeUndefined()
    // ingots: repair + the stamp recipe's ingots per seal + the Mire harnesses (3 stations); ore: two per ingot + the Ember harnesses (8)
    expect(needs.ingot).toBe((t.ship.repairCost.ingot ?? 0) + t.tiers[0].needed * (DEFS.recipes.stamp.inputs.ingot ?? 0) + t.harness.buildCost.mire.ingot * 3)
    expect(needs.ore).toBe(needs.ingot * 2 + t.harness.buildCost.ember.ore * 8)
    expect(needs.cloth).toBe(t.tiers[0].needed)
  })
  it('has a row per planet and item with consistent fields, in text and JSON', () => {
    const r = runPlayer(DEFS, { seed: 'a', minutes: 60 })
    const rep = overproductionReport(r, DEFS)
    expect(rep.reachedTier1).toBe(true)
    expect(rep.threshold).toBe(OVERSTOCK_FACTOR)
    const coal = rep.rows.find((x) => x.planet === 'ember' && x.item === 'coal')!
    expect(coal.end).toBe(r.stock.ember.coal)
    expect(coal.intake).toBeGreaterThan(0)
    expect(coal.flagged).toBe(coal.end > OVERSTOCK_FACTOR * coal.needed)
    for (const row of rep.rows) expect(Object.keys(row).sort()).toEqual(['dispensed', 'end', 'flagged', 'intake', 'item', 'needed', 'otherNet', 'planet', 'ratio'])
    const out = playerCommand(['--player', '--seed', 'a', '--minutes', '60'], DEFS)
    expect(out.lines.join('\n')).toContain('[overstock] ember  coal')
    const json = JSON.parse(playerCommand(['--player', '--seed', 'a', '--minutes', '60', '--json'], DEFS).lines[0])
    expect(json.overproduction.rows.length).toBe(rep.rows.length)
    expect(json.pressure.cuts).toBe(0)
  })
  it('summarizes end stock over a batch as ordered percentiles with flags', () => {
    const j = runJourney(DEFS, { seed: 'o', seeds: 3, minutes: 60 })
    const o = j.summary.overproduction
    expect(o.seeds).toBe(3)
    for (const row of o.rows) {
      expect(row.p10).toBeLessThanOrEqual(row.median)
      expect(row.median).toBeLessThanOrEqual(row.p90)
      expect(row.flagged).toBe(row.needed > 0 && row.median > OVERSTOCK_FACTOR * row.needed)
    }
    expect(o.rows.find((r) => r.planet === 'ember' && r.item === 'coal')).toBeDefined()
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

describe('target tier2 report', { timeout: 30000 }, () => {
  it('adds the tier 2 milestones and the tier 1 to 2 time, and only then', () => {
    const two = playerCommand(['--player', '--seeds', '1', '--seed', 'j', '--until', 'tier2'], DEFS)
    expect(two.exitCode).toBe(0)
    const text = two.lines.join('\n')
    expect(text).toContain('reached tier 2 in 1/1')
    expect(text).toContain('tier 2 complete')
    expect(text).toContain('tier 1 -> tier 2 minutes')
    const one = playerCommand(['--player', '--seeds', '1', '--seed', 'j'], DEFS).lines.join('\n')
    expect(one).not.toContain('tier 2')
  })
  it('counts both tiers in the needs', () => {
    const needs = tierNeeds(DEFS, 2)
    expect(needs.seal).toBeUndefined()
    expect(needs.censer).toBeUndefined()
    expect(needs.resin).toBe(DEFS.tuning.tiers[1].needed)
  })
})
