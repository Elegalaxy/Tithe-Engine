import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import type { SimEvent } from '../sim/types.ts'
import { eventToast, pickToast } from './toasts.ts'

describe('eventToast', () => {
  it('uses the ledger voice for the shield warnings, first then final', () => {
    const a = eventToast({ type: 'shieldWarning', tick: 1, atPoints: 50 }, DEFS)
    const b = eventToast({ type: 'shieldWarning', tick: 1, atPoints: 25 }, DEFS)
    expect(a).toMatchObject({ voice: 'ledger' })
    expect(a?.text).toMatch(/^NOTICE OF ARREARS/)
    expect(b?.text).toMatch(/^FINAL NOTICE/)
  })

  it('names the item, quantity and next levy for the cut', () => {
    const t = eventToast({ type: 'cut', tick: 1, item: 'ore', qty: 7 }, DEFS)
    expect(t?.text).toBe('LEVY TAKEN. 7 ore removed from the stores of Ember. Next levy in 5:00.')
    expect(t?.voice).toBe('ledger')
  })

  it('has lockdown on and lifted texts', () => {
    expect(eventToast({ type: 'lockdown', tick: 1, active: true }, DEFS)?.text).toMatch(/^LOCKDOWN\. Shield exhausted/)
    expect(eventToast({ type: 'lockdown', tick: 1, active: false }, DEFS)?.text).toBe('LOCKDOWN LIFTED. Account at 10. Output restored.')
  })

  it('reports tier 1 complete with the table numbers', () => {
    const t = eventToast({ type: 'tierComplete', tick: 1, tier: 1 }, DEFS)
    expect(t?.text).toBe('FIRST TITHE RECEIVED IN FULL. 25 seals remitted. Harness tier 2 is permitted. Two pen slots granted per world.')
  })

  it('reports tier 2 complete with its own rewards', () => {
    const t = eventToast({ type: 'tierComplete', tick: 1, tier: 2 }, DEFS)
    expect(t?.text).toBe('SECOND TITHE RECEIVED IN FULL. 30 censers remitted. The hold is extended to 60. Further ground is granted on both worlds.')
  })

  it('uses the game voice for the ship', () => {
    const landed = eventToast({ type: 'shipLanded', tick: 1, at: 'mire' }, DEFS)
    expect(landed).toMatchObject({ voice: 'game', text: 'The ship has reached Mire. Spore beds are open for harnesses.' })
    expect(eventToast({ type: 'shipLanded', tick: 1, at: 'ember' }, DEFS)?.text).toContain('back on Ember')
    expect(eventToast({ type: 'shipLaunched', tick: 1, from: 'ember', to: 'mire' }, DEFS)?.text).toBe('The ship has left Ember for Mire.')
  })

  it('names the planet of a loop leg', () => {
    expect(eventToast({ type: 'shipLanded', tick: 1, at: 'rime' }, DEFS)?.text).toBe('The ship has reached Rime. Salt pans are open for harnesses.')
    expect(eventToast({ type: 'shipLaunched', tick: 1, from: 'mire', to: 'rime' }, DEFS)?.text).toBe('The ship has left Mire for Rime.')
  })

  it('has no toast for events nobody needs to see', () => {
    expect(eventToast({ type: 'milestone', tick: 1, id: 'tier1' }, DEFS)).toBeNull()
    expect(eventToast({ type: 'offered', tick: 1, item: 'seal' }, DEFS)).toBeNull()
  })
})

describe('pickToast', () => {
  const launched: SimEvent = { type: 'shipLaunched', tick: 1, from: 'ember', to: 'mire' }
  const cut: SimEvent = { type: 'cut', tick: 2, item: 'coal', qty: 3 }

  it('returns null for a batch without toasts', () => {
    expect(pickToast([{ type: 'milestone', tick: 1, id: 'x' }], DEFS)).toBeNull()
    expect(pickToast([], DEFS)).toBeNull()
  })

  it('lets the Assessors outrank the ship whatever the order', () => {
    expect(pickToast([cut, launched], DEFS)?.voice).toBe('ledger')
    expect(pickToast([launched, cut], DEFS)?.voice).toBe('ledger')
  })

  it('takes the latest of equal priority', () => {
    const t = pickToast([{ type: 'cut', tick: 1, item: 'coal', qty: 1 }, cut], DEFS)
    expect(t?.text).toContain('3 coal')
    expect(t?.text).not.toContain('1 coal')
  })

  it('lists every stack taken by one levy', () => {
    const t = pickToast([cut, { type: 'cut', tick: 2, item: 'cloth', qty: 1 }], DEFS)
    expect(t?.text).toBe('LEVY TAKEN. 3 coal, 1 cloth removed from the stores of Ember. Next levy in 5:00.')
  })
})
