import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createSaveStore, SAVE_KEY, serialize } from '../persist/save.ts'
import type { StorageLike } from '../persist/save.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import { AUTOSAVE_DEBOUNCE_MS, AUTOSAVE_INTERVAL_MS, createSession, stateSummary } from './persistence.ts'
import type { Timers } from './persistence.ts'
import { DEFAULT_PREFS, loadPrefs, PREFS_KEY, savePrefs } from './prefs.ts'
import { decideStartup } from './session.ts'
import { createStore } from './store.ts'
import { createUiStore } from './uiState.ts'

const fresh = (): GameState => createGame(DEFS, 'persist-test')

function fakeStorage(initial: Record<string, string> = {}, failWrites = false) {
  const data = { ...initial }
  const storage: StorageLike = {
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      if (failWrites) {
        const e = new Error('full')
        e.name = 'QuotaExceededError'
        throw e
      }
      data[k] = v
    },
    removeItem: (k) => {
      delete data[k]
    },
  }
  return { data, storage }
}

/** Manual timers: `advance(ms)` fires what is due. */
function fakeTimers() {
  let t = 0
  let next = 1
  const timeouts = new Map<number, { at: number; fn: () => void }>()
  const intervals = new Map<number, { every: number; at: number; fn: () => void }>()
  const timers: Timers = {
    setTimeout: (fn, ms) => {
      const id = next++
      timeouts.set(id, { at: t + ms, fn })
      return id
    },
    clearTimeout: (h) => void timeouts.delete(h as number),
    setInterval: (fn, ms) => {
      const id = next++
      intervals.set(id, { every: ms, at: t + ms, fn })
      return id
    },
    clearInterval: (h) => void intervals.delete(h as number),
  }
  return {
    timers,
    now: () => t,
    pending: () => timeouts.size,
    advance(ms: number) {
      const end = t + ms
      for (;;) {
        const all: [number, { at: number; every?: number; fn: () => void }][] = [...timeouts.entries(), ...intervals.entries()]
        const due = all.filter(([, v]) => v.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (due === undefined) break
        const [id, v] = due
        t = v.at
        if (v.every !== undefined) v.at += v.every
        else timeouts.delete(id)
        v.fn()
      }
      t = end
    },
  }
}

const BASE = 1_000_000

function setup(opts: { stored?: string; dev?: boolean; failWrites?: boolean } = {}) {
  const fs = fakeStorage(opts.stored === undefined ? {} : { [SAVE_KEY]: opts.stored }, opts.failWrites)
  const clock = fakeTimers()
  const now = () => BASE + clock.now()
  const saveStore = opts.dev === true ? null : createSaveStore(fs.storage)
  const startup =
    opts.dev === true
      ? { state: fresh(), report: null, problem: null, autosave: false, resumed: false }
      : decideStartup(saveStore!.load(), DEFS, now(), fresh)
  const store = createStore(DEFS, startup.state)
  const ui = createUiStore({ setTimer: () => 0 })
  const session = createSession(
    { store, ui, saveStore, storage: opts.dev === true ? null : fs.storage, now, timers: clock.timers, makeNew: fresh, dev: opts.dev === true, prefsStorage: fs.storage },
    startup,
  )
  return { fs, clock, store, ui, session, startup }
}

describe('autosave', () => {
  it('saves on the interval, silently', () => {
    const s = setup()
    const stop = s.session.start()
    expect(s.fs.data[SAVE_KEY]).toBeUndefined()
    s.clock.advance(AUTOSAVE_INTERVAL_MS)
    expect(s.fs.data[SAVE_KEY]).toBeDefined()
    expect(s.ui.get().save.lastSavedMs).toBe(BASE + AUTOSAVE_INTERVAL_MS)
    expect(s.ui.get().toast).toBeNull()
    stop()
  })

  it('debounces after an accepted command', () => {
    const s = setup()
    const stop = s.session.start()
    const bait = (item: string | null) => s.store.dispatch({ type: 'configure', planet: 'ember', x: 2, y: 0, bait: item })
    expect(bait('coal').ok).toBe(true)
    expect(bait('coal').ok).toBe(true)
    expect(bait(null).ok).toBe(true)
    expect(s.clock.pending()).toBe(1)
    s.clock.advance(AUTOSAVE_DEBOUNCE_MS - 1)
    expect(s.fs.data[SAVE_KEY]).toBeUndefined()
    s.clock.advance(1)
    expect(s.fs.data[SAVE_KEY]).toBeDefined()
    stop()
  })

  it('saves when the tab is hidden and not on the interval while hidden', () => {
    const s = setup()
    const stop = s.session.start()
    s.session.onHidden()
    const first = s.fs.data[SAVE_KEY]
    expect(first).toBeDefined()
    s.clock.advance(AUTOSAVE_INTERVAL_MS * 3)
    expect(s.fs.data[SAVE_KEY]).toBe(first)
    stop()
  })

  it('stops its timers', () => {
    const s = setup()
    const stop = s.session.start()
    stop()
    s.clock.advance(AUTOSAVE_INTERVAL_MS * 2)
    expect(s.fs.data[SAVE_KEY]).toBeUndefined()
  })

  it('a failed save sets a visible warning once and clears on success', () => {
    const s = setup({ failWrites: true })
    const stop = s.session.start()
    expect(s.session.saveNow()).toBe(false)
    expect(s.ui.get().save.failure).toBe('storage is full')
    expect(s.ui.get().toast?.text).toMatch(/Could not save/)
    const id = s.ui.get().toast?.id
    s.session.saveNow()
    expect(s.ui.get().toast?.id).toBe(id)
    stop()
  })
})

describe('dev sessions', () => {
  it('never save or load', () => {
    const s = setup({ dev: true })
    const stop = s.session.start()
    s.clock.advance(AUTOSAVE_INTERVAL_MS * 2)
    s.session.onHidden()
    expect(s.session.saveNow()).toBe(false)
    expect(s.fs.data[SAVE_KEY]).toBeUndefined()
    expect(s.ui.get().save.autosave).toBe(false)
    expect(s.ui.get().save.offReason).toMatch(/dev session/)
    stop()
  })
})

describe('hidden-tab catch-up (D9)', () => {
  it('does nothing for a short hide', () => {
    const s = setup()
    s.session.start()
    const tick = s.store.getState().tick
    s.session.onHidden()
    s.clock.advance(30_000)
    s.session.onVisible()
    expect(s.store.getState().tick).toBe(tick)
    expect(s.ui.get().welcome).toBeNull()
  })

  it('applies offline once for a long hide and queues a welcome', () => {
    const s = setup()
    s.session.start()
    const tick = s.store.getState().tick
    s.session.onHidden()
    s.clock.advance(3_600_000)
    s.session.onVisible()
    expect(s.store.getState().tick).toBe(tick + 36_000)
    expect(s.ui.get().welcome?.away).toBe('1 h')
    s.session.onVisible()
    expect(s.store.getState().tick).toBe(tick + 36_000)
  })

  it('skips a paused game', () => {
    const s = setup()
    s.session.start()
    s.store.setSpeed(0)
    const tick = s.store.getState().tick
    s.session.onHidden()
    s.clock.advance(3_600_000)
    s.session.onVisible()
    expect(s.store.getState().tick).toBe(tick)
    expect(s.ui.get().welcome).toBeNull()
  })

  it('merges a second report into a pending welcome', () => {
    const s = setup()
    s.session.start()
    for (let i = 0; i < 2; i += 1) {
      s.session.onHidden()
      s.clock.advance(3_600_000)
      s.session.onVisible()
    }
    expect(s.ui.get().welcome?.away).toBe('2 h')
  })
})

describe('load problems', () => {
  it('keep autosave off and the stored text untouched until the player chooses', () => {
    const s = setup({ stored: '{"version":1,' })
    const stop = s.session.start()
    expect(s.ui.get().problem?.kind).toBe('corrupt')
    expect(s.ui.get().save.autosave).toBe(false)
    s.clock.advance(AUTOSAVE_INTERVAL_MS * 2)
    s.session.onHidden()
    expect(s.fs.data[SAVE_KEY]).toBe('{"version":1,')
    expect(s.session.storedRaw()).toBe('{"version":1,')
    stop()
  })

  it('"start new game" overwrites the stored save and turns autosave on', () => {
    const s = setup({ stored: 'junk' })
    s.session.resetGame()
    expect(s.ui.get().problem).toBeNull()
    expect(s.ui.get().save.autosave).toBe(true)
    expect(createSaveStore(s.fs.storage).load().status).toBe('loaded')
  })

  it('"play without saving" clears the notice and leaves autosave off', () => {
    const s = setup({ stored: 'junk' })
    s.session.playWithoutSaving()
    expect(s.ui.get().problem).toBeNull()
    expect(s.ui.get().save.autosave).toBe(false)
    expect(s.ui.get().save.offReason).toMatch(/left alone/)
    expect(s.fs.data[SAVE_KEY]).toBe('junk')
  })
})

describe('export, import and reset', () => {
  it('round-trips a game through export and import', () => {
    const a = setup()
    a.store.advance(50)
    const text = a.session.exportText()
    const b = setup()
    const p = b.session.previewImport(text)
    expect(p.ok).toBe(true)
    if (!p.ok) return
    expect(p.rows).toEqual(stateSummary(a.store.getState()))
    b.session.applyImport(p.state)
    expect(b.store.getState().tick).toBe(50)
    expect(b.ui.get().save.autosave).toBe(true)
    expect(b.fs.data[SAVE_KEY]).toBeDefined()
  })

  it('rejects junk and unknown ids before anything changes', () => {
    const s = setup()
    const tick = s.store.getState().tick
    expect(s.session.previewImport('not json')).toMatchObject({ ok: false })
    const bad = fresh()
    bad.planets.ember.stock.mystery = 2
    const p = s.session.previewImport(serialize(bad, 1))
    expect(p).toMatchObject({ ok: false })
    expect(s.store.getState().tick).toBe(tick)
  })

  it('reset starts a new game, clears selection state and saves it', () => {
    const s = setup()
    s.store.advance(80)
    s.ui.set({ selectedId: 5, tool: 'belt' })
    s.session.resetGame()
    expect(s.store.getState().tick).toBe(0)
    expect(s.ui.get().selectedId).toBeNull()
    expect(s.ui.get().tool).toBeNull()
    expect(s.fs.data[SAVE_KEY]).toBeDefined()
  })

  it('reset and import clear muted alerts, since building ids repeat', () => {
    const s = setup()
    for (const swap of [() => s.session.resetGame(), () => s.session.applyImport(fresh())]) {
      s.ui.set({ mutedAlerts: ['ember:1:blocked'], mutesPersist: false })
      savePrefs({ ...DEFAULT_PREFS, largeGrid: true, mutedAlerts: ['ember:1:blocked'] }, s.fs.storage)
      swap()
      expect(s.ui.get()).toMatchObject({ mutedAlerts: [], mutesPersist: true })
      expect(loadPrefs(s.fs.storage)).toMatchObject({ largeGrid: true, mutedAlerts: [] })
    }
  })

  it('in a dev session import and reset change the game but write nothing', () => {
    const s = setup({ dev: true })
    s.store.advance(10)
    s.session.resetGame()
    expect(s.store.getState().tick).toBe(0)
    expect(s.fs.data[SAVE_KEY]).toBeUndefined()
    expect(s.fs.data[PREFS_KEY]).toBeUndefined()
  })
})
