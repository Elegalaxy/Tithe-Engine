import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFS, loadPrefs, parsePrefs, PREFS_KEY, savePrefs } from './prefs.ts'

function memory(initial: string | null = null) {
  const data = new Map<string, string>()
  if (initial !== null) data.set(PREFS_KEY, initial)
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  }
}

describe('prefs', () => {
  it('defaults when nothing or garbage is stored', () => {
    expect(parsePrefs(null)).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('not json')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('{"hintsOff":"yes"}')).toEqual(DEFAULT_PREFS)
    expect(parsePrefs('42')).toEqual(DEFAULT_PREFS)
  })

  it('loads old prefs without tipsSeen and drops junk entries', () => {
    expect(parsePrefs('{"hintsOff":true}')).toEqual({ hintsOff: true, tipsSeen: [], largeGrid: false, itemMarks: true })
    expect(parsePrefs('{"hintsOff":false,"tipsSeen":"x"}')).toEqual({ hintsOff: false, tipsSeen: [], largeGrid: false, itemMarks: true })
    expect(parsePrefs('{"hintsOff":false,"tipsSeen":["penFull",3,null]}')).toEqual({ hintsOff: false, tipsSeen: ['penFull'], largeGrid: false, itemMarks: true })
  })

  it('keeps the Fit grid unless large tiles were stored as true', () => {
    expect(parsePrefs('{"hintsOff":false}').largeGrid).toBe(false)
    expect(parsePrefs('{"hintsOff":false,"largeGrid":"yes"}').largeGrid).toBe(false)
    expect(parsePrefs('{"hintsOff":false,"largeGrid":true}').largeGrid).toBe(true)
  })

  it('keeps the legacy trapBait key so a renamed tip stays dismissed', () => {
    expect(parsePrefs('{"hintsOff":false,"tipsSeen":["trapBait"]}')).toEqual({ hintsOff: false, tipsSeen: ['trapBait'], largeGrid: false, itemMarks: true })
  })

  it('round-trips through storage under its own key', () => {
    const s = memory()
    expect(savePrefs({ hintsOff: true, tipsSeen: ['dormant'], largeGrid: true, itemMarks: true }, s)).toBe(true)
    expect([...s.data.keys()]).toEqual(['tithe-engine.ui.v1'])
    expect(loadPrefs(s)).toEqual({ hintsOff: true, tipsSeen: ['dormant'], largeGrid: true, itemMarks: true })
  })

  it('survives blocked storage', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
    }
    expect(loadPrefs(broken)).toEqual(DEFAULT_PREFS)
    expect(savePrefs({ hintsOff: true, tipsSeen: [], largeGrid: false, itemMarks: true }, broken)).toBe(false)
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS)
    expect(savePrefs({ hintsOff: true, tipsSeen: [], largeGrid: false, itemMarks: true }, null)).toBe(false)
  })
})

describe('item marks pref', () => {
  it('is on for old prefs and off only when stored as false', () => {
    expect(parsePrefs('{"hintsOff":false}').itemMarks).toBe(true)
    expect(parsePrefs('{"hintsOff":false,"itemMarks":false}').itemMarks).toBe(false)
  })
})
