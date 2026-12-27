import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createSaveStore, CORRUPT_KEY, SAVE_KEY, serialize } from '../persist/save.ts'
import type { StorageLike } from '../persist/save.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import { catchUpThresholdTicks, decideStartup, elapsedTicksSince, hiddenCatchUpTicks, isDevSession, unknownIds } from './session.ts'

function fakeStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial }
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v
    },
    removeItem: (k) => {
      delete data[k]
    },
  }
}

const fresh = (): GameState => createGame(DEFS, 'session-test')
const THRESHOLD = catchUpThresholdTicks(DEFS)

describe('isDevSession', () => {
  it('is true for any dev loader parameter', () => {
    for (const q of ['?layout=emberStarter', '?shield=40', '?planet=mire', '?lockdown=1', '?tier=2', '?a=1&layout=x']) expect(isDevSession(q)).toBe(true)
  })
  it('is false otherwise', () => {
    expect(isDevSession('')).toBe(false)
    expect(isDevSession('?foo=bar')).toBe(false)
  })
})

describe('elapsed time', () => {
  it('counts 100 ms ticks and never goes negative', () => {
    expect(elapsedTicksSince(1000, 2000)).toBe(10)
    expect(elapsedTicksSince(1000, 1099)).toBe(0)
    expect(elapsedTicksSince(5000, 1000)).toBe(0)
    expect(elapsedTicksSince(Number.NaN, 1000)).toBe(0)
  })
  it('hidden catch-up needs the threshold and a running game', () => {
    const t = THRESHOLD * 100
    expect(THRESHOLD).toBe(600)
    expect(hiddenCatchUpTicks(0, t - 100, DEFS, 1)).toBeNull()
    expect(hiddenCatchUpTicks(0, t, DEFS, 1)).toBe(THRESHOLD)
    expect(hiddenCatchUpTicks(0, t * 10, DEFS, 4)).toBe(THRESHOLD * 10)
    expect(hiddenCatchUpTicks(0, t * 10, DEFS, 0)).toBeNull()
    expect(hiddenCatchUpTicks(null, t * 10, DEFS, 1)).toBeNull()
  })
})

describe('unknownIds', () => {
  it('accepts a fresh game', () => {
    expect(unknownIds(fresh(), DEFS)).toBeNull()
  })
  it('flags unknown stock, species, recipe and cargo ids', () => {
    const a = fresh()
    a.planets.ember.stock.mystery = 3
    expect(unknownIds(a, DEFS)).toMatch(/mystery/)
    const b = fresh()
    b.creatures.push({
      id: b.nextId, species: 'ghost', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 0, rig: null, dropProgress: 0, dropIndex: 0,
    } as GameState['creatures'][number])
    expect(unknownIds(b, DEFS)).toMatch(/ghost/)
    const c = fresh()
    c.ship.cargo.nothing = 1
    expect(unknownIds(c, DEFS)).toMatch(/nothing/)
    const d = fresh()
    d.planets.mire.eggs.push({ id: d.nextId, species: 'zzz', traits: { speed: 1, yield: 1, appetite: 1 }, hatchTick: 99 })
    expect(unknownIds(d, DEFS)).toMatch(/zzz/)
  })
})

describe('decideStartup', () => {
  const makeNew = fresh
  const NOW = 10_000_000

  it('starts a new game when nothing is stored', () => {
    const s = decideStartup({ status: 'none' }, DEFS, NOW, makeNew)
    expect(s.resumed).toBe(false)
    expect(s.problem).toBeNull()
    expect(s.report).toBeNull()
    expect(s.autosave).toBe(true)
  })

  it('resumes a short absence from the saved tick with no catch-up', () => {
    const saved = fresh()
    const s = decideStartup({ status: 'loaded', state: saved, savedAtMs: NOW - 30_000 }, DEFS, NOW, makeNew)
    expect(s.state).toBe(saved)
    expect(s.report).toBeNull()
    expect(s.resumed).toBe(true)
    expect(s.autosave).toBe(true)
  })

  it('applies offline once for a long absence and reports it', () => {
    const saved = fresh()
    const s = decideStartup({ status: 'loaded', state: saved, savedAtMs: NOW - 3_600_000 }, DEFS, NOW, makeNew)
    expect(s.report).not.toBeNull()
    expect(s.report?.appliedTicks).toBe(36_000)
    // Time moves by exactly the applied ticks: nothing is counted twice.
    expect(s.state.tick).toBe(saved.tick + 36_000)
    expect(s.state).not.toBe(saved)
  })

  it('caps the absence at the offline cap', () => {
    const saved = fresh()
    const s = decideStartup({ status: 'loaded', state: saved, savedAtMs: NOW - 100 * 3_600_000 }, DEFS, 200 * 3_600_000, makeNew)
    expect(s.report?.capped).toBe(true)
    expect(s.state.tick - saved.tick).toBe(DEFS.tuning.offline.capTicks)
  })

  it('treats a save dated in the future as no time passed', () => {
    const s = decideStartup({ status: 'loaded', state: fresh(), savedAtMs: NOW + 5_000_000 }, DEFS, NOW, makeNew)
    expect(s.report).toBeNull()
    expect(s.resumed).toBe(true)
  })

  it('treats unknown ids as corrupt and asks the caller to keep a copy', () => {
    const bad = fresh()
    bad.planets.ember.stock.mystery = 1
    let kept = 0
    const s = decideStartup({ status: 'loaded', state: bad, savedAtMs: NOW }, DEFS, NOW, makeNew, () => {
      kept += 1
      return true
    })
    expect(kept).toBe(1)
    expect(s.problem).toMatchObject({ kind: 'corrupt', kept: true })
    expect(s.problem?.reason).toMatch(/mystery/)
    expect(s.autosave).toBe(false)
    expect(s.resumed).toBe(false)
  })

  it('maps corrupt, future-version and storage errors to problems with autosave off', () => {
    const corrupt = decideStartup({ status: 'corrupt', reason: 'bad json', kept: true }, DEFS, NOW, makeNew)
    expect(corrupt.problem).toEqual({ kind: 'corrupt', reason: 'bad json', kept: true })
    const future = decideStartup(
      { status: 'corrupt', reason: 'the save is from a newer version of the game (v9); this build reads up to v1', kept: true },
      DEFS,
      NOW,
      makeNew,
    )
    expect(future.problem?.kind).toBe('future')
    const err = decideStartup({ status: 'error', reason: 'storage is not available' }, DEFS, NOW, makeNew)
    expect(err.problem).toMatchObject({ kind: 'error', kept: false })
    for (const s of [corrupt, future, err]) {
      expect(s.autosave).toBe(false)
      expect(s.report).toBeNull()
    }
  })

  it('works end to end through a fake storage, and a failed load leaves the stored text alone', () => {
    const good = fakeStorage({ [SAVE_KEY]: serialize(fresh(), NOW - 1000) })
    const loaded = decideStartup(createSaveStore(good).load(), DEFS, NOW, makeNew)
    expect(loaded.resumed).toBe(true)

    const junk = fakeStorage({ [SAVE_KEY]: '{"version":1,' })
    const bad = decideStartup(createSaveStore(junk).load(), DEFS, NOW, makeNew)
    expect(bad.problem?.kind).toBe('corrupt')
    expect(junk.data[SAVE_KEY]).toBe('{"version":1,')
    expect(junk.data[CORRUPT_KEY]).toBe('{"version":1,')

    const future = fakeStorage({ [SAVE_KEY]: JSON.stringify({ version: 99, savedAt: 1, state: {} }) })
    expect(decideStartup(createSaveStore(future).load(), DEFS, NOW, makeNew).problem?.kind).toBe('future')
  })
})
