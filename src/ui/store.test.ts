// Tests for the store: notification throttle, dispatch handling, speed and pause, layouts.

import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { TIER3_UNLOCK } from '../content/release.ts'
import { applyDevPlanet, applyDevTier, createStore, createThrottle, newGameState } from './store.ts'

function manualClock() {
  let t = 0
  const timers: { at: number; fn: () => void }[] = []
  return {
    now: () => t,
    setTimer: (fn: () => void, ms: number) => {
      timers.push({ at: t + ms, fn })
    },
    advance(ms: number) {
      t += ms
      for (const x of timers.filter((q) => q.at <= t)) {
        timers.splice(timers.indexOf(x), 1)
        x.fn()
      }
    },
  }
}

describe('createThrottle', () => {
  it('fires at once, then at most once per interval with a trailing call', () => {
    const clock = manualClock()
    let calls = 0
    const th = createThrottle(() => (calls += 1), 200, clock)
    th.fire()
    expect(calls).toBe(1)
    clock.advance(50)
    th.fire()
    th.fire()
    expect(calls).toBe(1)
    clock.advance(149)
    expect(calls).toBe(1)
    clock.advance(1)
    expect(calls).toBe(2)
    clock.advance(1000)
    th.fire()
    expect(calls).toBe(3)
  })
})

describe('store', () => {
  const make = () => {
    const clock = manualClock()
    return { clock, store: createStore(DEFS, newGameState(DEFS, 'beltDemo'), clock) }
  }

  it('applies a named layout (dispenser, 6 belts, intake) and ignores unknown ones', () => {
    const { store } = make()
    expect(store.getState().planets.ember.buildings).toHaveLength(10) // 2 starter traps + 8 layout tiles
    expect(newGameState(DEFS, 'nope').planets.ember.buildings).toHaveLength(2)
  })

  it('notifies subscribers at most 5 times a second while ticking', () => {
    const { store, clock } = make()
    let notified = 0
    store.subscribe(() => (notified += 1))
    for (let i = 0; i < 20; i += 1) {
      store.advance(1)
      clock.advance(10) // 200 ms in total
    }
    expect(store.getState().tick).toBe(20)
    expect(notified).toBeLessThanOrEqual(2)
    expect(notified).toBeGreaterThanOrEqual(1)
  })

  it('keeps the snapshot stable until a notification', () => {
    const { store, clock } = make()
    store.advance(1)
    const snap = store.getSnapshot()
    clock.advance(10)
    store.advance(1)
    expect(store.getSnapshot()).toBe(snap)
  })

  it('returns a rejection and leaves the state alone', () => {
    const { store } = make()
    const before = store.getState()
    const res = store.dispatch({ type: 'remove', planet: 'ember', x: 0, y: 0 })
    expect(res.ok).toBe(false)
    expect(store.getState()).toBe(before)
  })

  it('publishes accepted commands and speed changes immediately', () => {
    const { store } = make()
    const snap = store.getSnapshot()
    expect(store.dispatch({ type: 'place', planet: 'ember', kind: 'belt', x: 0, y: 0, dir: 1 }).ok).toBe(true)
    expect(store.getSnapshot()).not.toBe(snap)
    expect(store.getSnapshot().state.planets.ember.buildings).toHaveLength(11)
    store.setSpeed(4)
    expect(store.getSnapshot().speed).toBe(4)
  })

  it('toggles pause and resumes at the previous speed', () => {
    const { store } = make()
    store.setSpeed(2)
    store.togglePause()
    expect(store.getSpeed()).toBe(0)
    store.togglePause()
    expect(store.getSpeed()).toBe(2)
  })
})

describe('subscribeEvents', () => {
  it('delivers the events of every tick in a batch, once per advance', () => {
    const s = newGameState(DEFS, null)
    s.ship.repaired = true
    s.planets.ember.stock.fuel = 10
    s.ship.timer = DEFS.tuning.ship.dockWaitTicks - 1
    const store = createStore(DEFS, s)
    const batches: string[][] = []
    const stop = store.subscribeEvents((events) => batches.push(events.map((e) => e.type)))
    store.advance(DEFS.tuning.ship.dockWaitTicks + 5)
    expect(batches.length).toBe(1)
    expect(batches[0]).toContain('shipLaunched')
    stop()
    store.advance(5)
    expect(batches.length).toBe(1)
  })
})

describe('subscribeCommands (Step 21)', () => {
  it('fires after accepted commands only, never for ticks or rejected commands', () => {
    const store = createStore(DEFS, newGameState(DEFS, null, 'cmd-hook'))
    let n = 0
    const stop = store.subscribeCommands(() => (n += 1))
    store.advance(5)
    expect(n).toBe(0)
    expect(store.dispatch({ type: 'configure', planet: 'ember', x: 11, y: 7, bait: null }).ok).toBe(false)
    expect(n).toBe(0)
    expect(store.dispatch({ type: 'configure', planet: 'ember', x: 2, y: 0, bait: 'coal' }).ok).toBe(true)
    expect(n).toBe(1)
    stop()
    store.dispatch({ type: 'configure', planet: 'ember', x: 2, y: 0, bait: null })
    expect(n).toBe(1)
  })
})

describe('applyDevTier', () => {
  const fresh = () => newGameState(DEFS, null)

  it('pays the earlier tiers, reaches Mire and leaves the input untouched', () => {
    const before = fresh()
    const two = applyDevTier(before, DEFS, '?tier=2')
    expect(two.tribute.tier).toBe(2)
    expect(two.flags).toMatchObject({ landedOnMire: true, tier1Complete: true })
    expect(two.planets.mire.unlocked).toBe(true)
    const three = applyDevTier(before, DEFS, '?tier=3')
    expect(three.tribute.tier).toBe(3)
    expect(three.planets.rime.unlocked).toBe(false)
    const four = applyDevTier(before, DEFS, '?tier=4')
    expect(four.tribute.tier).toBe(4)
    expect(four.planets.rime.unlocked).toBe(true)
    expect(before).toEqual(fresh())
  })

  it('ignores a missing or unknown value', () => {
    const before = fresh()
    for (const q of ['', '?tier=1', '?tier=5', '?tier=x']) expect(applyDevTier(before, DEFS, q)).toBe(before)
  })
})

describe('applyDevPlanet', () => {
  const fresh = () => newGameState(DEFS, null)

  it('charts and unlocks Rime, with no receipt left to show', () => {
    const rime = applyDevPlanet(fresh(), '?planet=rime')
    expect(rime.planets.mire.unlocked).toBe(true)
    expect(rime.planets.rime.unlocked).toBe(true)
    expect(rime.tribute.tier).toBe(TIER3_UNLOCK)
    expect(rime.flags.receiptSeen).toBe(TIER3_UNLOCK - 1)
  })

  it('leaves Rime and the tribute tier alone for Mire', () => {
    const mire = applyDevPlanet(fresh(), '?planet=mire')
    expect(mire.planets.mire.unlocked).toBe(true)
    expect(mire.planets.rime.unlocked).toBe(false)
    expect(mire.tribute.tier).toBe(1)
  })
})
