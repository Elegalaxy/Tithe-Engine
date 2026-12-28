import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import type { FlowSample } from '../sim/types.ts'
import { accountView, netPerMinute, netText, stockRows } from './stockView.ts'

const sample = (tick: number, coal: number): FlowSample => ({ tick, stock: { coal }, offered: {}, made: {}, used: {} })

describe('netPerMinute', () => {
  it('is null without a window', () => {
    expect(netPerMinute([], 'coal')).toBeNull()
    expect(netPerMinute([sample(0, 1)], 'coal')).toBeNull()
    expect(netPerMinute([sample(5, 1), sample(5, 9)], 'coal')).toBeNull()
  })

  it('scales the change to a minute (600 ticks)', () => {
    expect(netPerMinute([sample(0, 10), sample(1200, 16)], 'coal')).toBe(3)
    expect(netPerMinute([sample(0, 10), sample(600, 4)], 'coal')).toBe(-6)
    expect(netPerMinute([sample(0, 10), sample(600, 10)], 'ore')).toBe(0)
  })
})

describe('netText', () => {
  it('shows the sign with an arrow, a plain zero, or a dash', () => {
    expect(netText(1.54)).toBe('▲ +1.5')
    expect(netText(-0.44)).toBe('▼ -0.4')
    expect(netText(0.02)).toBe('0')
    expect(netText(null)).toBe('—')
  })
})

describe('stockRows', () => {
  it('has a row per unlocked item in order, empty ones included', () => {
    const s = createGame(DEFS, 'stock')
    s.planets.ember.stock = { ore: 7 }
    const rows = stockRows(s, DEFS, 'ember')
    expect(rows.map((r) => r.item)).toEqual(DEFS.itemOrder.filter((id) => !['salt', 'resin', 'shroud', 'censer', 'reliquary'].includes(id)))
    expect(rows.find((r) => r.item === 'ore')).toMatchObject({ qty: 7, net: null, name: 'Ore' })
    expect(rows.find((r) => r.item === 'coal')?.qty).toBe(0)
  })
})

describe('accountView', () => {
  it('gives no levy countdown above the cut line', () => {
    const s = createGame(DEFS, 'acct')
    s.flags.landedOnMire = true
    const v = accountView(s, DEFS)
    expect(v).toMatchObject({ stage: 'standing', points: 100, drain: 1, offered: 0, needed: 25, nextLevy: null, lockdown: false })
  })

  it('counts down below the cut line and reports lockdown', () => {
    const s = createGame(DEFS, 'acct')
    s.flags.landedOnMire = true
    s.shield.units = 10 * SHIELD_UNITS_PER_POINT
    s.shield.cutTimer = DEFS.tuning.shield.cutIntervalTicks - 1850
    s.shield.lockdown = true
    const v = accountView(s, DEFS)
    expect(v.nextLevy).toBe('3:05')
    expect(v.lockdown).toBe(true)
    expect(v.stage).toBe('lockdown')
  })
})
