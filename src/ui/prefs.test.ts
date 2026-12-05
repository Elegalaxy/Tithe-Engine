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

  it('round-trips through storage under its own key', () => {
    const s = memory()
    expect(savePrefs({ hintsOff: true }, s)).toBe(true)
    expect([...s.data.keys()]).toEqual(['tithe-engine.ui.v1'])
    expect(loadPrefs(s)).toEqual({ hintsOff: true })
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
    expect(savePrefs({ hintsOff: true }, broken)).toBe(false)
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFS)
    expect(savePrefs({ hintsOff: true }, null)).toBe(false)
  })
})
