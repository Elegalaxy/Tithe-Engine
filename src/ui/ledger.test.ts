import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import { drainPerMinute, drainText, ledgerStage, nextLevyTicks, shieldPoints, stampText, tributeProgress } from './ledger.ts'

function at(points: number, patch: { landed?: boolean; lockdown?: boolean } = {}): GameState {
  const s = createGame(DEFS, 'ledger')
  return {
    ...s,
    shield: { ...s.shield, units: points * SHIELD_UNITS_PER_POINT, lockdown: patch.lockdown ?? false },
    flags: { ...s.flags, landedOnMire: patch.landed ?? true },
  }
}

describe('ledgerStage', () => {
  const warn = Math.max(...DEFS.tuning.shield.warnAtPoints)
  const cut = DEFS.tuning.shield.cutBelowPoints

  it('is grace until the ship has landed, at any shield', () => {
    expect(ledgerStage(at(100, { landed: false }), DEFS)).toBe('grace')
    expect(ledgerStage(at(5, { landed: false }), DEFS)).toBe('grace')
  })

  it('is standing at the warning threshold and notice just below it', () => {
    expect(ledgerStage(at(warn), DEFS)).toBe('standing')
    expect(ledgerStage(at(warn - 1), DEFS)).toBe('notice')
    expect(ledgerStage(at(warn - 0.01), DEFS)).toBe('notice')
  })

  it('is notice at the cut line and levy just below it', () => {
    expect(ledgerStage(at(cut), DEFS)).toBe('notice')
    expect(ledgerStage(at(cut - 1), DEFS)).toBe('levy')
    expect(ledgerStage(at(0), DEFS)).toBe('levy')
  })

  it('takes lockdown from the flag, not from the points (hysteresis)', () => {
    const ends = DEFS.tuning.shield.lockdownEndsAtPoints
    expect(ledgerStage(at(ends - 5, { lockdown: true }), DEFS)).toBe('lockdown')
    expect(ledgerStage(at(ends + 5, { lockdown: true }), DEFS)).toBe('lockdown')
    expect(ledgerStage(at(ends + 5), DEFS)).toBe('levy')
  })
})

describe('shieldPoints and tributeProgress', () => {
  it('converts units to points', () => {
    expect(shieldPoints(at(37.5))).toBe(37.5)
  })

  it('reads the quota of the current tier', () => {
    const s = createGame(DEFS, 'ledger')
    const p = tributeProgress({ ...s, tribute: { ...s.tribute, given: { seal: 12 } } }, DEFS)
    expect(p).toEqual({ offered: 12, needed: DEFS.tuning.tiers[0]?.needed, goods: 'seals' })
  })
})

describe('stampText', () => {
  it('names the lockdown end from tuning', () => {
    expect(stampText('lockdown', DEFS)).toContain(String(DEFS.tuning.shield.lockdownEndsAtPoints))
  })
})

describe('drain and next levy (Step 20)', () => {
  it('drains 1 point a minute at tier 1 once Mire is reached, none in grace', () => {
    expect(drainPerMinute(at(80), DEFS)).toBe(1)
    expect(drainPerMinute(at(80, { landed: false }), DEFS)).toBe(0)
  })

  it('counts down to the next cut only below the cut line', () => {
    const cfg = DEFS.tuning.shield
    const s = at(cfg.cutBelowPoints - 1)
    s.shield.cutTimer = 100
    expect(nextLevyTicks(s, DEFS)).toBe(cfg.cutIntervalTicks - 100)
    expect(nextLevyTicks(at(cfg.cutBelowPoints), DEFS)).toBeNull()
    expect(nextLevyTicks(at(5, { landed: false }), DEFS)).toBeNull()
  })

  it('adds the countdown to the levy stamp only', () => {
    expect(stampText('levy', DEFS, '3:41')).toBe('LEVY IN FORCE - NEXT IN 3:41')
    expect(stampText('levy', DEFS)).toBe('LEVY IN FORCE')
    expect(stampText('notice', DEFS, '3:41')).toBe('NOTICE OF ARREARS')
  })

  it('writes the drain as text', () => {
    expect(drainText(1)).toBe('-1/min')
    expect(drainText(1.5)).toBe('-1.5/min')
    expect(drainText(0)).toBe('no drain')
  })
})
