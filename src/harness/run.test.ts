// Tests for the harness run logic (plan Step 5): identical options give identical output,
// the seed matters for the hash, and the demo layouts build without rejected commands.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { cycleTicks } from '../sim/creatures.ts'
import { buildLayoutState, formatRun, layoutNames, runMinutes } from './run.ts'

describe('runMinutes', () => {
  it('same options give identical output and hash', () => {
    const opts = { layout: 'routingDemo', seed: '1', minutes: 3 }
    const a = formatRun(runMinutes(DEFS, opts), DEFS)
    const b = formatRun(runMinutes(DEFS, opts), DEFS)
    expect(a).toEqual(b)
    expect(a).toHaveLength(4)
    expect(a[0]).toMatch(/^\[sim\] t=01:00 ember\{.*\} mire\{.*\}$/)
    expect(a[3]).toMatch(/^\[sim\] stateHash=[0-9a-f]{16}$/)
  })

  it('a different seed changes the hash', () => {
    const a = runMinutes(DEFS, { layout: 'beltDemo', seed: '1', minutes: 1 })
    const b = runMinutes(DEFS, { layout: 'beltDemo', seed: '2', minutes: 1 })
    expect(a.hash).not.toBe(b.hash)
  })

  it('every layout builds without rejected commands and conserves items', () => {
    // These layouts have harvesters or processors, so they create and convert items on purpose.
    const producing = ['coalLine', 'ingotLine', 'fuelLine', 'emberStarter']
    for (const name of layoutNames().filter((n) => !producing.includes(n))) {
      const start = buildLayoutState(DEFS, name, 's')
      const total = (s: typeof start) =>
        Object.values(s.planets.ember.stock).reduce((n, v) => n + v, 0) +
        s.planets.ember.buildings.reduce((n, b) => {
          if (b.kind === 'belt') return n + b.slots.filter((x) => x !== null).length
          if (b.kind === 'splitter' || b.kind === 'merger' || b.kind === 'filter') return n + (b.buf === null ? 0 : 1)
          return n
        }, 0)
      const end = runMinutes(DEFS, { layout: name, seed: 's', minutes: 2 }).state
      expect(total(end)).toBe(total(start))
    }
  })

  it('coalLine: the rigged mole harvests and the firstLine milestone is set', () => {
    const s = runMinutes(DEFS, { layout: 'coalLine', seed: '1', minutes: 2 }).state
    expect(s.milestones.firstLine).toBeGreaterThan(0)
    expect(s.creatures[0].feed).toBeGreaterThan(0)
    expect(s.planets.ember.stock.ore).toBe(24)
    // Whole-item feeding: the mole stays above the well-fed line (60000) and the belt coal is not wasted,
    // so stock grows. Start 30 - 4 (harness) = 26; 1200 ticks at 55 / 1.2 per cycle = 26 coal harvested.
    expect(s.creatures[0].feed).toBeGreaterThan(60000)
    expect(s.planets.ember.stock.coal).toBeGreaterThan(26 + 26 - 8)
  })

  it('emberStarter: the ship is repaired and brings Mire cloth to Ember on its first round trip', () => {
    const s = runMinutes(DEFS, { layout: 'emberStarter', seed: '1', minutes: 6 }).state
    expect(s.ship.repaired).toBe(true)
    expect(s.ship.trips).toBe(1)
    expect(s.flags.landedOnMire).toBe(true)
    expect(s.planets.ember.stock.cloth).toBe(40)
    // Step 24b: the ship leaves once the manifest is met, so by minute 6 the second trip has left (-4 fuel).
    expect(s.planets.ember.stock.fuel).toBe(4)
  })

  it('ingotLine: the mole feeds the smelt beetle; 31 ingots in 3000 ticks', () => {
    const h = DEFS.harvestTicks
    const mole = cycleTicks(h, 2, DEFS) // 55 base ticks at speed 2
    const smelt = cycleTicks(DEFS.recipes.smelt.baseTicks, 2, DEFS) // 73
    // Well-fed (x1.2): ore k completes at tick ceil(k x mole / 1.2); an ingot needs 2 ore plus one smelt.
    const oreTick = (k: number) => Math.ceil((k * mole * 10) / 12)
    const smeltTicks = Math.ceil((smelt * 10) / 12)
    let upper = 0
    while (oreTick(2 * (upper + 1)) + smeltTicks <= 3000) upper += 1
    expect(upper).toBe(32)
    const s = runMinutes(DEFS, { layout: 'ingotLine', seed: '1', minutes: 5 }).state
    // The 32nd ingot is ready at tick 2995 but still on the belt to the intake at 3000.
    expect(s.planets.ember.stock.ingot).toBe(31)
    expect(s.milestones.firstLine).toBeGreaterThan(0)
  })

  it('fuelLine: a render beetle makes fuel at the cycle rate', () => {
    const render = cycleTicks(DEFS.recipes.render.baseTicks, 2, DEFS) // 91
    const perCycle = Math.ceil((render * 10) / 12) // 76 ticks well-fed
    const s = runMinutes(DEFS, { layout: 'fuelLine', seed: '1', minutes: 5 }).state
    const fuel = s.planets.ember.stock.fuel ?? 0
    expect(fuel).toBeLessThanOrEqual(Math.floor(3000 / perCycle))
    expect(fuel).toBeGreaterThanOrEqual(Math.floor(3000 / perCycle) - 2)
  })

  it('throws on an unknown layout', () => {
    expect(() => buildLayoutState(DEFS, 'nope', 's')).toThrow('unknown layout')
  })
})
