import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import { ledgerStage, shieldPoints, stampText, tributeProgress } from './ledger.ts'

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
    const p = tributeProgress({ ...s, tribute: { ...s.tribute, offered: 12 } }, DEFS)
    expect(p).toEqual({ offered: 12, needed: DEFS.tuning.tiers[0]?.needed })
  })
})

describe('stampText', () => {
  it('names the lockdown end from tuning', () => {
    expect(stampText('lockdown', DEFS)).toContain(String(DEFS.tuning.shield.lockdownEndsAtPoints))
  })
})
