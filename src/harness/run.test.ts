// Tests for the harness run logic (plan Step 5): identical options give identical output,
// the seed matters for the hash, and the demo layouts build without rejected commands.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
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
    // coalLine has a harvester, so it creates items on purpose.
    for (const name of layoutNames().filter((n) => n !== 'coalLine')) {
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
  })

  it('throws on an unknown layout', () => {
    expect(() => buildLayoutState(DEFS, 'nope', 's')).toThrow('unknown layout')
  })
})
