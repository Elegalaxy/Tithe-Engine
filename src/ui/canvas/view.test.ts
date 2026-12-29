import { describe, expect, it } from 'vitest'
import {
  centerDelta,
  EDGE_PX,
  EDGE_SPEED,
  edgeSpeed,
  gridTouchAction,
  middleTile,
  midpoint,
  pastSlop,
  revealDelta,
  TAP_SLOP_PX,
} from './view.ts'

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

describe('edgeSpeed', () => {
  it('is still in the middle of the frame and on the inner side of each edge band', () => {
    expect(edgeSpeed(200, 0, 400)).toBe(0)
    expect(edgeSpeed(EDGE_PX, 0, 400)).toBe(0)
    expect(edgeSpeed(400 - EDGE_PX, 0, 400)).toBe(0)
  })

  it('rises towards each edge and stops growing past it', () => {
    expect(edgeSpeed(100 + EDGE_PX / 2, 100, 500)).toBe(-EDGE_SPEED / 2)
    expect(edgeSpeed(500 - EDGE_PX / 2, 100, 500)).toBe(EDGE_SPEED / 2)
    expect(edgeSpeed(40, 100, 500)).toBe(-EDGE_SPEED)
    expect(edgeSpeed(900, 100, 500)).toBe(EDGE_SPEED)
  })

  it('narrows the bands on a tiny frame and ignores an empty one', () => {
    expect(edgeSpeed(20, 0, 40)).toBe(0)
    expect(edgeSpeed(5, 0, 0)).toBe(0)
    expect(edgeSpeed(5, 10, 0)).toBe(0)
  })
})

describe('midpoint', () => {
  it('is the point between the fingers', () => {
    expect(midpoint([{ x: 10, y: 20 }])).toEqual({ x: 10, y: 20 })
    expect(midpoint([{ x: 10, y: 20 }, { x: 30, y: 60 }])).toEqual({ x: 20, y: 40 })
  })
})

describe('revealDelta', () => {
  it('does not move for a tile that already shows', () => {
    expect(revealDelta(0, 0, 44, 351)).toBe(0)
    expect(revealDelta(-44, 1, 44, 351)).toBe(0)
  })

  it('scrolls back or forward just far enough', () => {
    expect(revealDelta(-100, 1, 44, 351)).toBe(-56)
    expect(revealDelta(0, 11, 44, 351)).toBe(12 * 44 - 351)
  })

  it('centres a tile that is wider than the view', () => {
    expect(revealDelta(0, 1, 44, 40)).toBe(46)
  })
})

describe('middleTile and centerDelta', () => {
  it('keeps the middle of the view across a change of tile size', () => {
    const at = middleTile(3, 29, 351)
    expect(at).toBeCloseTo(172.5 / 29)
    const delta = centerDelta(0, at, 44, 351)
    expect(middleTile(-delta, 44, 351)).toBeCloseTo(at)
  })

  it('brings a chosen tile to the middle', () => {
    expect(centerDelta(0, 8.5, 44, 351)).toBe(8.5 * 44 - 175.5)
  })
})
