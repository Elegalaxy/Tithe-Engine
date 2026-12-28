import { describe, expect, it } from 'vitest'
import {
  finalNotice,
  levyTaken,
  lockdownLifted,
  lockdownOn,
  noticeOfArrears,
  sealOffered,
  shipLanded,
  tierComplete,
} from './copy.ts'

describe('copy builders reproduce the UI_DESIGN section 5 examples', () => {
  it('game voice', () => {
    expect(sealOffered(12, 25)).toBe('Seal offered. 12 of 25 toward the first tithe.')
    expect(shipLanded('mire', 'Mire')).toBe('The ship has reached Mire. Spore beds are open for harnesses.')
  })

  it('ledger voice', () => {
    expect(noticeOfArrears('Ember', 50)).toBe('NOTICE OF ARREARS. The shield over Ember stands at 50. Remittance is expected.')
    expect(finalNotice('Ember', 25)).toBe('FINAL NOTICE. At 25, a levy will be taken from the stores of Ember.')
    expect(levyTaken([{ qty: 7, name: 'Ore' }], 'Ember', '5:00')).toBe('LEVY TAKEN. 7 ore removed from the stores of Ember. Next levy in 5:00.')
    expect(lockdownOn(10)).toBe(
      'LOCKDOWN. Shield exhausted. All output of the holding is halved until the account reaches 10.',
    )
    expect(lockdownLifted(10)).toBe('LOCKDOWN LIFTED. Account at 10. Output restored.')
    expect(tierComplete(1, 25, { harnessTier: 2, penSlots: 2 })).toBe(
      'FIRST TITHE RECEIVED IN FULL. 25 seals remitted. Harness tier 2 is permitted. Two pen slots granted per world.',
    )
    expect(tierComplete(2, 30, { penSlots: 0, shipCapacity: 60, expandGrid: true }, 'censers')).toBe(
      'SECOND TITHE RECEIVED IN FULL. 30 censers remitted. The hold is extended to 60. Further ground is granted on both worlds.',
    )
  })
})
