// Game store (plan Step 17): holds the live GameState and Defs for the UI.
// - The canvas reads `getState()` every animation frame (no React involved).
// - React reads `getSnapshot()` through useSyncExternalStore. The snapshot object is only
//   replaced when subscribers are notified, which is throttled to 5 times a second for
//   tick updates; commands and speed changes publish immediately.
// - `state.events` only holds the last tick's events after `advance(n)`, so `advance` collects
//   every tick's events through `runTicks`' callback and hands them to `subscribeEvents`
//   listeners (event toasts), once per batch.

import { useSyncExternalStore } from 'react'
import { LAYOUTS, LAYOUT_SETUP } from '../content/layouts.ts'
import { TIER3_UNLOCK } from '../content/release.ts'
import { applyCommand } from '../sim/commands.ts'
import { SHIELD_UNITS_PER_POINT } from '../sim/constants.ts'
import { createGame } from '../sim/game.ts'
import { applyLayout } from '../sim/layout.ts'
import { checkTiers } from '../sim/shield.ts'
import { runTicks } from '../sim/tick.ts'
import type { Command, CommandResult, Defs, GameState, PlanetId, SimEvent } from '../sim/types.ts'
import { debugLog } from './debug.ts'
import { applyGroup, EMPTY_HISTORY, inverseOf, isUndoable, labelFor, pushUndo, redoLast, undoLast } from './undo.ts'
import type { History, StepOutcome } from './undo.ts'

export type Speed = 0 | 1 | 2 | 4
export const SPEEDS: readonly Speed[] = [0, 1, 2, 4]
export const NOTIFY_INTERVAL_MS = 200 // 5 notifications a second

/** What the Undo / Redo buttons need: the label of the next entry, or null when empty. */
export type UndoView = { undoLabel: string | null; redoLabel: string | null }
export type Snapshot = { state: GameState; speed: Speed; undo: UndoView }

export type GameStore = {
  defs: Defs
  getState(): GameState
  getSpeed(): Speed
  /** Referentially stable between notifications (for useSyncExternalStore). */
  getSnapshot(): Snapshot
  subscribe(listener: () => void): () => void
  /** Sim events of every tick run by `advance`, in order, once per batch (never for commands). */
  subscribeEvents(listener: (events: SimEvent[]) => void): () => void
  /** Called after every accepted command, group, undo and redo (the autosave debounce hooks here). */
  subscribeCommands(listener: () => void): () => void
  /** One command. Build commands (place, remove, rotate, configure) become one undo entry. */
  dispatch(cmd: Command): CommandResult
  /** Several commands as ONE action and ONE undo entry; all-or-nothing. */
  dispatchGroup(cmds: Command[], label: string): CommandResult
  undo(): StepOutcome
  redo(): StepOutcome
  setSpeed(speed: Speed): void
  /** Pause, or resume at the last non-zero speed (1x if none). */
  togglePause(): void
  /** Swap in a whole new state (load or new game). */
  replaceState(next: GameState, speed: Speed): void
  /** Run `n` ticks (called by the loop). */
  advance(n: number): void
}

export type ThrottleDeps = {
  now: () => number
  setTimer: (fn: () => void, ms: number) => unknown
}

/** Trailing-edge throttle: `fire()` runs at most once per `intervalMs`, never dropped. */
export function createThrottle(fn: () => void, intervalMs: number, deps: ThrottleDeps) {
  let last = Number.NEGATIVE_INFINITY
  let pending = false
  const run = (): void => {
    pending = false
    last = deps.now()
    fn()
  }
  return {
    fire(): void {
      if (pending) return
      const wait = last + intervalMs - deps.now()
      if (wait <= 0) run()
      else {
        pending = true
        deps.setTimer(run, wait)
      }
    },
    /** Run now and cancel the need for a pending trailing call. */
    flush(): void {
      run()
    },
  }
}

export function createStore(defs: Defs, initial: GameState, deps?: Partial<ThrottleDeps>): GameStore {
  let state = initial
  let speed: Speed = 1
  let resumeSpeed: Speed = 1
  let history: History = EMPTY_HISTORY
  const undoView = (): UndoView => ({
    undoLabel: history.undo[history.undo.length - 1]?.label ?? null,
    redoLabel: history.redo[history.redo.length - 1]?.label ?? null,
  })
  let snapshot: Snapshot = { state, speed, undo: undoView() }
  const listeners = new Set<() => void>()
  const eventListeners = new Set<(events: SimEvent[]) => void>()
  const commandListeners = new Set<() => void>()
  const commandDone = (): void => {
    for (const l of [...commandListeners]) l()
  }
  const publish = (): void => {
    snapshot = { state, speed, undo: undoView() }
    for (const l of [...listeners]) l()
  }
  const throttle = createThrottle(publish, NOTIFY_INTERVAL_MS, {
    now: deps?.now ?? (() => performance.now()),
    setTimer: deps?.setTimer ?? ((fn, ms) => setTimeout(fn, ms)),
  })

  const store: GameStore = {
    defs,
    getState: () => state,
    getSpeed: () => speed,
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    subscribeEvents(listener) {
      eventListeners.add(listener)
      return () => eventListeners.delete(listener)
    },
    subscribeCommands(listener) {
      commandListeners.add(listener)
      return () => commandListeners.delete(listener)
    },
    dispatch(cmd) {
      const inverse = isUndoable(cmd) ? inverseOf(state, cmd) : null
      const label = inverse === null ? '' : labelFor(state, defs, cmd)
      const idBefore = state.nextId
      const { state: next, result } = applyCommand(state, defs, cmd)
      if (result.ok) {
        state = next
        if (inverse !== null) {
          history = pushUndo(history, { label, forward: [cmd], inverse, idBefore, idAfter: next.nextId })
        }
        debugLog('[store]', `dispatch ${cmd.type} -> ok`)
        throttle.flush()
        commandDone()
      } else {
        debugLog('[store]', `dispatch ${cmd.type} -> rejected ${result.reason}`)
      }
      return result
    },
    dispatchGroup(cmds, label) {
      const idBefore = state.nextId
      const out = applyGroup(state, defs, cmds)
      if (!out.ok) {
        debugLog('[store]', `group '${label}' rejected at ${out.index}: ${out.reason}`)
        const event = { type: 'commandRejected' as const, tick: state.tick, command: 'group', reason: out.reason }
        return { ok: false, reason: out.reason, event }
      }
      state = out.state
      history = pushUndo(history, { label, forward: cmds, inverse: out.inverse, idBefore, idAfter: state.nextId })
      debugLog('[store]', `group '${label}' ok (${cmds.length} commands)`)
      throttle.flush()
      commandDone()
      return { ok: true }
    },
    undo() {
      const out = undoLast(state, defs, history)
      state = out.state
      history = out.history
      debugLog('[store]', `undo ${out.ok ? 'ok' : out.reason}`)
      throttle.flush()
      if (out.ok) commandDone()
      return out
    },
    redo() {
      const out = redoLast(state, defs, history)
      state = out.state
      history = out.history
      debugLog('[store]', `redo ${out.ok ? 'ok' : out.reason}`)
      throttle.flush()
      if (out.ok) commandDone()
      return out
    },
    setSpeed(next) {
      if (next === speed) return
      speed = next
      if (next !== 0) resumeSpeed = next
      debugLog('[store]', `speed ${next}x`)
      throttle.flush()
    },
    togglePause() {
      store.setSpeed(speed === 0 ? resumeSpeed : 0)
    },
    replaceState(next, nextSpeed) {
      state = next
      history = EMPTY_HISTORY
      speed = nextSpeed
      if (nextSpeed !== 0) resumeSpeed = nextSpeed
      debugLog('[store]', `state replaced (tick ${next.tick}), speed ${nextSpeed}x`)
      throttle.flush()
    },
    advance(n) {
      if (n <= 0) return
      const batch: SimEvent[] = []
      state = runTicks(state, defs, n, (events) => batch.push(...events))
      throttle.fire()
      if (batch.length > 0) for (const l of [...eventListeners]) l(batch)
    },
  }
  return store
}

/** Fresh game, with the named dev layout's commands applied; unknown names are ignored. */
export function newGameState(defs: Defs, layout: string | null, seed = 'tithe-engine'): GameState {
  const state = createGame(defs, seed)
  if (layout === null) return state
  const commands = LAYOUTS[layout]
  if (commands === undefined) {
    debugLog('[store]', `unknown layout ${layout}`)
    return state
  }
  const out = applyLayout(state, defs, commands, LAYOUT_SETUP[layout])
  for (const why of out.rejected) debugLog('[store]', `layout ${layout}: ${why}`)
  return out.state
}

export function useSnapshot(store: GameStore): Snapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot)
}

/**
 * Dev loader: `?shield=<points>&lockdown=1` forces the shield (and marks Mire as reached, so
 * the ledger leaves its grace stage) to test the ledger stages. UI layer only; never saved.
 * Without a valid `shield` value the state is returned unchanged.
 */
export function applyDevShield(state: GameState, search: string): GameState {
  const params = new URLSearchParams(search)
  const raw = params.get('shield')
  if (raw === null) return state
  const points = Number(raw)
  if (!Number.isFinite(points) || points < 0) return state
  return {
    ...state,
    shield: { ...state.shield, units: Math.round(points * SHIELD_UNITS_PER_POINT), lockdown: params.get('lockdown') === '1' },
    flags: { ...state.flags, landedOnMire: true },
  }
}

/**
 * Dev loader: `?planet=mire` unlocks Mire (as if the ship had landed) so its palette and the real tab
 * switch can be checked. `?planet=rime` unlocks Mire and Rime and raises `tribute.tier` to at least
 * `TIER3_UNLOCK` (receipts below it count as read). `devPlanetFromUrl` names the tab to open. UI layer
 * only; never saved.
 */
export function devPlanetFromUrl(search: string): PlanetId | null {
  const raw = new URLSearchParams(search).get('planet')
  return raw === 'mire' || raw === 'rime' ? raw : null
}

export function applyDevPlanet(state: GameState, search: string): GameState {
  const planet = devPlanetFromUrl(search)
  if (planet === null) return state
  const planets = { ...state.planets, mire: { ...state.planets.mire, unlocked: true } }
  if (planet === 'mire') return { ...state, planets }
  const tier = Math.max(state.tribute.tier, TIER3_UNLOCK)
  return {
    ...state,
    planets: { ...planets, rime: { ...planets.rime, unlocked: true } },
    tribute: { ...state.tribute, tier },
    flags: { ...state.flags, receiptSeen: tier - 1 },
  }
}

/**
 * Dev loader: `?tier=2|3|4` starts as if the earlier tiers were paid: their quotas are given, Mire is
 * reached and unlocked (4 also unlocks Rime), and the sim's `checkTiers` applies the rewards. UI layer
 * only; never saved.
 */
export function applyDevTier(state: GameState, defs: Defs, search: string): GameState {
  const raw = new URLSearchParams(search).get('tier')
  if (raw !== '2' && raw !== '3' && raw !== '4') return state
  const next = structuredClone(state)
  for (const tier of defs.tuning.tiers.slice(0, Number(raw) - 1)) next.tribute.given[tier.good] = tier.needed
  next.flags.landedOnMire = true
  next.milestones.landedOnMire = next.tick
  next.planets.mire.unlocked = true
  if (raw === '4') {
    next.milestones.landedOnRime = next.tick
    next.planets.rime.unlocked = true
  }
  checkTiers(next, defs)
  next.events = []
  return next
}
