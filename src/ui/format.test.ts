import { describe, expect, it } from 'vitest'
import { clockText, compact } from './format.ts'

describe('clockText', () => {
  it('formats ticks as m:ss', () => {
    expect(clockText(0)).toBe('0:00')
    expect(clockText(650)).toBe('1:05')
  })
})

describe('compact', () => {
  it('is exact below 10,000', () => {
    expect(compact(0)).toBe('0')
    expect(compact(9999)).toBe('9999')
  })

  it('abbreviates from 10,000', () => {
    expect(compact(10_000)).toBe('10.0k')
    expect(compact(12_345)).toBe('12.3k')
    expect(compact(1_250_000)).toBe('1.2M')
  })
})
