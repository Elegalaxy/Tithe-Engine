import { describe, expect, it } from 'vitest'
import { gridTouchAction, pastSlop, TAP_SLOP_PX } from './view.ts'

describe('pastSlop', () => {
  const from = { x: 100, y: 200 }

  it('keeps a still or barely moved press a tap', () => {
    expect(pastSlop(from, from)).toBe(false)
    expect(pastSlop(from, { x: 100 + TAP_SLOP_PX - 0.5, y: 200 })).toBe(false)
    expect(pastSlop(from, { x: 93, y: 207 })).toBe(false)
  })

  it('drops the tap at the slop distance in any direction', () => {
    expect(pastSlop(from, { x: 100 + TAP_SLOP_PX, y: 200 })).toBe(true)
    expect(pastSlop(from, { x: 100, y: 200 - TAP_SLOP_PX })).toBe(true)
    expect(pastSlop(from, { x: 92, y: 208 })).toBe(true)
  })
})

describe('gridTouchAction', () => {
  it('lets one finger move the view only in the large view without the Belt tool', () => {
    expect(gridTouchAction(true, false)).toBe('pan-x pan-y')
    expect(gridTouchAction(true, true)).toBe('none')
    expect(gridTouchAction(false, false)).toBe('none')
    expect(gridTouchAction(false, true)).toBe('none')
  })
})
