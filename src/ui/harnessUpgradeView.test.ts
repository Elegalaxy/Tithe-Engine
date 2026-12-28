import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { applyCommand } from '../sim/commands.ts'
import { createGame } from '../sim/game.ts'
import { upgradeView } from './harnessUpgradeView.ts'
import { tierRewards } from './ledger.ts'
import { applyGroup, inverseOf } from './undo.ts'

const rich = () => {
  const s = createGame(DEFS, 'upgrade')
  s.flags.tier1Complete = true
  s.essence = 20
  s.planets.ember.stock = { coal: 20, ore: 20, ingot: 20, cloth: 20 }
  return applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind: 'harness', x: 5, y: 5, dir: 1 }).state
}

describe('upgradeView', () => {
  it('is hidden before tier 1 and names what is missing after', () => {
    const s = createGame(DEFS, 'upgrade')
    expect(upgradeView(s, DEFS, 'ember')).toBeNull()
    s.flags.tier1Complete = true
    expect(upgradeView(s, DEFS, 'ember')?.reason).toMatch(/more ingot/)
    s.planets.ember.stock = { ingot: 8, cloth: 4 }
    expect(upgradeView(s, DEFS, 'ember')?.reason).toMatch(/5 more essence/)
    expect(upgradeView(rich(), DEFS, 'ember')?.reason).toBeNull()
  })

  it('removal refunds the upgrade and undo buys it back', () => {
    const at = { planet: 'ember' as const, x: 5, y: 5 }
    const up = applyCommand(rich(), DEFS, { type: 'upgradeHarness', ...at }).state
    const inverse = inverseOf(up, { type: 'remove', ...at })
    const gone = applyCommand(up, DEFS, { type: 'remove', ...at }).state
    expect([gone.essence, gone.planets.ember.stock.ingot, gone.planets.ember.stock.cloth]).toEqual([20, 20, 20])
    const back = applyGroup(gone, DEFS, inverse ?? [])
    expect(back.ok).toBe(true)
    expect([back.state.essence, back.state.planets.ember.stock]).toEqual([up.essence, up.planets.ember.stock])
    expect(back.state.planets.ember.buildings.find((b) => b.x === 5 && b.y === 5)).toMatchObject({ kind: 'harness', tier: 2 })
  })
})

describe('tier 3', () => {
  it('offers the next upgrade only once its tribute tier is complete', () => {
    const s = rich()
    s.tribute.tier = 3
    expect(upgradeView(s, DEFS, 'ember', 2)).toBeNull()
    expect(upgradeView(s, DEFS, 'ember', 3)).toBeNull()
    s.tribute.tier = 4
    s.planets.ember.stock.censer = 4
    expect(upgradeView(s, DEFS, 'ember', 2)).toEqual({ to: 3, cost: expect.stringContaining('10 essence'), reason: null })
  })

  it('reads the permitted harness tier from the tier table', () => {
    expect([1, 2].map((t) => tierRewards(DEFS, t).harnessTier)).toEqual([2, undefined])
  })
})
