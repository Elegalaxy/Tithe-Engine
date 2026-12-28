// Tests for the scripted player (plan Step 23, casual policy Step 24c): it reaches tier 1 on several seeds without a
// refused command, is deterministic, reports the phase it is stuck in, and stays free of
// Date and Math.random. The casual policy is deterministic, reaches tier 1 and is slower than the floor bot.
// The slow policy (Step 24e) is deterministic, never has a command refused, and lets the shield fall lower than casual.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { applyOverrides } from './journey.ts'
import { MILESTONE_IDS, TIER2_MILESTONE_IDS, runPlayer } from './player.ts'

const SEEDS = ['a', 'b', 'c']

describe('runPlayer', { timeout: 30000 }, () => {
  it('reaches tier 1 within 150 minutes on several seeds with no rejected command', () => {
    for (const seed of SEEDS) {
      const r = runPlayer(DEFS, { seed, minutes: 150 })
      expect(r.rejected, seed).toEqual([])
      expect(r.completed, seed).toBe(true)
      expect(r.stalled).toBeNull()
      expect(r.seals).toBeGreaterThanOrEqual(25)
      expect(r.shield.min, seed).toBeGreaterThan(0)
      expect(r.lockdownMinutes).toBe(0)
      for (const id of MILESTONE_IDS) expect(r.timeline[id], `${seed} ${id}`).not.toBeNull()
      // Milestones happen in a sensible order.
      const order = ['firstCatch', 'firstIngot', 'shipRepaired', 'firstLaunch', 'landedOnMire', 'firstWoven', 'clothHome', 'firstSeal', 'tier1'] as const
      for (let i = 1; i < order.length; i += 1) expect(r.timeline[order[i]]!).toBeGreaterThanOrEqual(r.timeline[order[i - 1]]!)
    }
  })

  it('is deterministic: same seed gives the same timeline and hash, another seed a different hash', () => {
    const a = runPlayer(DEFS, { seed: 'x', minutes: 60 })
    const b = runPlayer(DEFS, { seed: 'x', minutes: 60 })
    expect(b).toEqual(a)
    expect(runPlayer(DEFS, { seed: 'y', minutes: 60 }).hash).not.toBe(a.hash)
  })

  it('stops at the minutes cap and names the phase it was in', () => {
    const r = runPlayer(DEFS, { seed: 'a', minutes: 8 })
    expect(r.completed).toBe(false)
    expect(r.stalled?.reason).toBe('minutesCap')
    expect(r.stalled?.phase).toBe('shipyard')
  })

  it('fails loudly in the phase it is stuck in when the design makes it impossible', () => {
    const defs = applyOverrides(DEFS, ['ship.repairCost.ingot=100000'])
    const r = runPlayer(defs, { seed: 'a', minutes: 150 })
    expect(r.completed).toBe(false)
    expect(r.stalled?.reason).toBe('phaseBudget')
    expect(r.stalled?.phase).toBe('shipyard')
    expect(r.stalled?.waitingFor.join(' ')).toContain('ingot')
    expect(r.rejected).toEqual([])
  })

  it('one 75-minute run is fast', () => {
    const start = performance.now()
    runPlayer(DEFS, { seed: 'perf', minutes: 75 })
    expect(performance.now() - start).toBeLessThan(8000)
  })

  it('uses no Date or Math.random (comments ignored)', () => {
    for (const file of ['player.ts', 'journey.ts', 'overproduction.ts']) {
      const code = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      expect(code, file).not.toMatch(/\bDate\b/)
      expect(code, file).not.toMatch(/Math\s*\.\s*random/)
      expect(code, file).not.toMatch(/performance\s*\.\s*now/)
    }
  })
})

describe('casual policy', { timeout: 20000 }, () => {
  it('is deterministic: same seed twice gives the same result, another seed differs', () => {
    const a = runPlayer(DEFS, { seed: 'x', minutes: 40, policy: 'casual' })
    const b = runPlayer(DEFS, { seed: 'x', minutes: 40, policy: 'casual' })
    expect(b).toEqual(a)
    expect(a.policy).toBe('casual')
    expect(runPlayer(DEFS, { seed: 'y', minutes: 40, policy: 'casual' }).hash).not.toBe(a.hash)
  })

  it('reaches tier 1 within 150 minutes with no rejected command, slower than the floor bot', () => {
    const casual = runPlayer(DEFS, { seed: 'b', minutes: 150, policy: 'casual' })
    const floor = runPlayer(DEFS, { seed: 'b', minutes: 150 })
    expect(floor.policy).toBe('floor')
    expect(floor.casual).toBeNull()
    expect(casual.rejected).toEqual([])
    expect(casual.completed).toBe(true)
    expect(casual.casual?.slotsBought).toBeGreaterThan(0)
    expect(casual.timeline.tier1!).toBeGreaterThan(floor.timeline.tier1! * 1.2)
    expect(casual.timeline.firstLaunch!).toBeGreaterThan(floor.timeline.firstLaunch!)
  })
})

describe('slow policy', { timeout: 20000 }, () => {
  it('is deterministic: same seed twice gives the same hash, another seed differs', () => {
    const a = runPlayer(DEFS, { seed: 'x', minutes: 60, policy: 'slow' })
    const b = runPlayer(DEFS, { seed: 'x', minutes: 60, policy: 'slow' })
    expect(b).toEqual(a)
    expect(a.hash).toBe(b.hash)
    expect(a.policy).toBe('slow')
    expect(a.rejected).toEqual([])
    expect(runPlayer(DEFS, { seed: 'y', minutes: 60, policy: 'slow' }).hash).not.toBe(a.hash)
  })

  it('lets the shield fall strictly lower than the casual policy on the same seed, with no refused command', () => {
    const casual = runPlayer(DEFS, { seed: 'journey-5', minutes: 150, policy: 'casual' })
    const slow = runPlayer(DEFS, { seed: 'journey-5', minutes: 150, policy: 'slow' })
    expect(slow.rejected).toEqual([])
    expect(slow.shield.min).toBeLessThan(casual.shield.min)
    expect(slow.pressure.minutesBelow50).toBeGreaterThan(casual.pressure.minutesBelow50)
    expect(slow.timeline.tier1 === null || slow.timeline.tier1 > casual.timeline.tier1!).toBe(true)
  })
})

describe('target tier2', { timeout: 30000 }, () => {
  it('floor and casual play on to tier 2 with no rejected command, leaving tier 1 as it was', () => {
    for (const policy of ['floor', 'casual'] as const) {
      const one = runPlayer(DEFS, { seed: 'a', minutes: 150, policy })
      const two = runPlayer(DEFS, { seed: 'a', minutes: 150, policy, until: 'tier2' })
      expect(two.rejected, policy).toEqual([])
      expect(two.completed, policy).toBe(true)
      expect(two.censers, policy).toBeGreaterThanOrEqual(30)
      // Weave is stopped once cloth is sufficient, so it does not pile up against the spores Cure needs.
      expect(two.stock.mire.cloth ?? 0, policy).toBeLessThan(55)
      for (const id of MILESTONE_IDS) expect(two.timeline[id], `${policy} ${id}`).toBe(one.timeline[id])
      const order = ['tier1', ...TIER2_MILESTONE_IDS] as const
      for (let i = 1; i < order.length; i += 1) expect(two.timeline[order[i]]!).toBeGreaterThan(two.timeline[order[i - 1]]!)
      for (const id of TIER2_MILESTONE_IDS) expect(id in one.timeline).toBe(false)
    }
  })
})
