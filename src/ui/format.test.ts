import { describe, expect, it } from 'vitest'
import { clockText } from './format.ts'

describe('clockText', () => {
  it('formats ticks as m:ss', () => {
    expect(clockText(0)).toBe('0:00')
    expect(clockText(650)).toBe('1:05')
  })
})
