import { describe, expect, it } from 'vitest'
import { indexForKey, interpretKey, labelForIndex, spaceAction } from './hotkeys.ts'

const key = (k: string, extra: Partial<{ ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean }> = {}) =>
  interpretKey({ key: k, ctrlKey: false, metaKey: false, altKey: false, ...extra })

describe('hotkeys', () => {
  it('maps digits to palette indexes', () => {
    expect(indexForKey('1')).toBe(0)
    expect(indexForKey('8')).toBe(7)
    expect(indexForKey('0')).toBe(9)
    expect(indexForKey('a')).toBeNull()
    expect(labelForIndex(0)).toBe('1')
    expect(labelForIndex(9)).toBe('0')
    expect(labelForIndex(10)).toBe('')
    expect(key('3')).toEqual({ type: 'tool', index: 2 })
  })

  it('maps R, X, Delete, Escape and arrows', () => {
    expect(key('r')).toEqual({ type: 'rotate' })
    expect(key('R')).toEqual({ type: 'rotate' })
    expect(key('x')).toEqual({ type: 'remove' })
    expect(key('Delete')).toEqual({ type: 'remove' })
    expect(key('Backspace')).toEqual({ type: 'remove' })
    expect(key('Escape')).toEqual({ type: 'cancel' })
    expect(key('ArrowUp')).toEqual({ type: 'move', dx: 0, dy: -1 })
    expect(key('ArrowLeft')).toEqual({ type: 'move', dx: -1, dy: 0 })
    expect(key('Enter')).toEqual({ type: 'confirm' })
    expect(key('?', { shiftKey: true })).toEqual({ type: 'help' })
    expect(key('q')).toEqual({ type: 'pick' })
    expect(key('Q', { shiftKey: true })).toEqual({ type: 'pick' })
    expect(key('q', { ctrlKey: true })).toBeNull()
    expect(key('q', { metaKey: true })).toBeNull()
    expect(key('q', { altKey: true })).toBeNull()
    expect(key('m')).toEqual({ type: 'marks' })
    expect(key('M', { shiftKey: true })).toEqual({ type: 'marks' })
    expect(key('m', { ctrlKey: true })).toBeNull()
  })

  it('maps undo and redo with Ctrl or Cmd', () => {
    expect(key('z', { ctrlKey: true })).toEqual({ type: 'undo' })
    expect(key('Z', { metaKey: true })).toEqual({ type: 'undo' })
    expect(key('z', { ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' })
    expect(key('Z', { ctrlKey: true, shiftKey: true })).toEqual({ type: 'redo' })
    expect(key('y', { ctrlKey: true })).toEqual({ type: 'redo' })
    expect(key('y', { ctrlKey: true, shiftKey: true })).toBeNull()
  })

  it('ignores other modifier combinations (no tool or rotate while Ctrl or Alt is held)', () => {
    expect(key('r', { ctrlKey: true })).toBeNull()
    expect(key('1', { ctrlKey: true })).toBeNull()
    expect(key('x', { altKey: true })).toBeNull()
  })

  it('Space activates a focused button, places on the focused grid with a tool, or pauses', () => {
    expect(spaceAction(false, false, true)).toBe('native')
    expect(spaceAction(false, true, true)).toBe('native')
    expect(spaceAction(true, true, false)).toBe('place')
    expect(spaceAction(true, false, false)).toBe('pause')
    expect(spaceAction(false, true, false)).toBe('pause')
    expect(spaceAction(false, false, false)).toBe('pause')
  })
})
