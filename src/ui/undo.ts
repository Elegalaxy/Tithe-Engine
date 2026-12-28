// Undo and redo (plan Step 18, adapted from Kitchen Line). Two stacks of up to 50 entries.
// Each entry holds the forward commands and the inverse commands of ONE player action (a
// drag of 6 belts is ONE entry):
//   place -> remove at the same tile; remove -> place the same kind and facing (plus a
//   configure when it had filter/dispenser/recipe settings); rotate -> rotate x3;
//   configure -> configure back to the previous values.
// Inverses are computed from the state BEFORE the command. A group is applied
// all-or-nothing: if any command is rejected, the original state is kept. If an inverse is
// rejected (e.g. cannot afford to re-place) the entry is dropped and the reason is returned
// for a toast.
// Undo is NOT time travel: ticks that passed in between are kept, so items that were on a
// removed belt are refunded to stock by the sim (never lost, never restored in place).
// Exactness: when nothing else was placed and no tick ran in between, undoing a place or a
// drag restores the exact stateHash (building ids are rolled back via `nextId`; the sim
// refunds the full cost). A remove of a rigged harness has no inverse (the rig would be
// lost), so it is not undoable.
// Undoing a placement across ticks is still safe for the sim: remove refunds cost and held items.

import { applyCommand } from '../sim/commands.ts'
import { buildingAt } from '../sim/grid.ts'
import type { Building, Command, Defs, GameState, PlanetId } from '../sim/types.ts'

export const UNDO_LIMIT = 50

export type UndoEntry = {
  label: string
  forward: Command[]
  inverse: Command[]
  /** state.nextId before and after the forward commands (rolled back when still current). */
  idBefore: number
  idAfter: number
}

export type History = { undo: UndoEntry[]; redo: UndoEntry[] }

export const EMPTY_HISTORY: History = { undo: [], redo: [] }

type ConfigCmd = Extract<Command, { type: 'configure' }>

export type GroupResult =
  | { ok: true; state: GameState; inverse: Command[] }
  | { ok: false; state: GameState; reason: string; index: number }

/** Only these command types are undoable (build commands). */
export function isUndoable(cmd: Command): boolean {
  return cmd.type === 'place' || cmd.type === 'remove' || cmd.type === 'rotate' || cmd.type === 'configure'
}

function findBuilding(state: GameState, cmd: { planet: PlanetId; x: number; y: number }): Building | undefined {
  const planet = state.planets[cmd.planet]
  if (planet === undefined) return undefined
  const id = buildingAt(planet, cmd.x, cmd.y)
  return id === null ? undefined : planet.buildings.find((b) => b.id === id)
}

/** The settings a configure command would change, as they are now. */
function currentConfig(b: Building): Omit<ConfigCmd, 'type' | 'planet' | 'x' | 'y'> {
  switch (b.kind) {
    case 'filter':
      return { filterItem: b.filterItem }
    case 'dispenser':
      return { item: b.item }
    case 'trap':
      return { bait: b.bait }
    case 'intake':
      return { limit: b.limit }
    case 'harness':
      return { recipe: b.recipe, side2: b.side2 }
    default:
      return {}
  }
}

function previousConfig(b: Building, cmd: ConfigCmd): Omit<ConfigCmd, 'type' | 'planet' | 'x' | 'y'> {
  const cur = currentConfig(b) as Record<string, unknown>
  const prev: Record<string, unknown> = {}
  for (const key of ['filterItem', 'item', 'bait', 'recipe', 'side2', 'limit'] as const) {
    if (cmd[key] !== undefined && key in cur) prev[key] = cur[key]
  }
  return prev
}

/** Inverse of `cmd` against `state` (the state before it runs), or null if it has none. */
export function inverseOf(state: GameState, cmd: Command): Command[] | null {
  if (cmd.type === 'place') return [{ type: 'remove', planet: cmd.planet, x: cmd.x, y: cmd.y }]
  if (cmd.type !== 'remove' && cmd.type !== 'rotate' && cmd.type !== 'configure') return null
  const b = findBuilding(state, cmd)
  if (b === undefined) return null
  if (cmd.type === 'remove') {
    if (b.kind === 'harness' && b.creatureId !== null) return null
    const out: Command[] = [{ type: 'place', planet: cmd.planet, kind: b.kind, x: b.x, y: b.y, dir: b.dir }]
    const cfg = currentConfig(b)
    const hasConfig = Object.values(cfg).some((v) => v !== null && v !== false)
    if (hasConfig) out.push({ type: 'configure', planet: cmd.planet, x: b.x, y: b.y, ...cfg })
    // Removal refunded the upgrades, so putting the harness back buys each one again.
    if (b.kind === 'harness') {
      for (let t = 1; t < b.tier; t += 1) out.push({ type: 'upgradeHarness', planet: cmd.planet, x: b.x, y: b.y })
    }
    return out
  }
  if (cmd.type === 'rotate') {
    const r: Command = { type: 'rotate', planet: cmd.planet, x: b.x, y: b.y }
    return [r, r, r]
  }
  const prev = previousConfig(b, cmd)
  if (Object.keys(prev).length === 0) return null
  return [{ type: 'configure', planet: cmd.planet, x: b.x, y: b.y, ...prev }]
}

/**
 * Apply commands in order, all-or-nothing. On success `inverse` undoes the whole group
 * (inverses of each command, in reverse order). On failure the original state is returned.
 */
export function applyGroup(state: GameState, defs: Defs, cmds: Command[]): GroupResult {
  let current = state
  const parts: Command[][] = []
  for (let index = 0; index < cmds.length; index += 1) {
    const cmd = cmds[index]
    const inv = isUndoable(cmd) ? inverseOf(current, cmd) : null
    const out = applyCommand(current, defs, cmd)
    if (!out.result.ok) return { ok: false, state, reason: out.result.reason, index }
    current = out.state
    if (inv !== null) parts.push(inv)
  }
  return { ok: true, state: current, inverse: parts.reverse().flat() }
}

/** New history after a fresh player action: `entry` on top, redo cleared, oldest dropped. */
export function pushUndo(history: History, entry: UndoEntry): History {
  const next = [...history.undo, entry]
  return { undo: next.length > UNDO_LIMIT ? next.slice(next.length - UNDO_LIMIT) : next, redo: [] }
}

export type StepOutcome =
  | { ok: true; state: GameState; history: History; label: string }
  | { ok: false; state: GameState; history: History; reason: string; label: string }

function createsIds(entry: UndoEntry): boolean {
  return entry.forward.every((c) => c.type === 'place')
}

/** Pop the top undo entry and apply its inverse. A rejected inverse drops the entry. */
export function undoLast(state: GameState, defs: Defs, history: History): StepOutcome {
  const entry = history.undo[history.undo.length - 1]
  if (entry === undefined) return { ok: false, state, history, reason: 'empty', label: '' }
  const rest = history.undo.slice(0, -1)
  const out = applyGroup(state, defs, entry.inverse)
  if (!out.ok) return { ok: false, state, history: { undo: rest, redo: history.redo }, reason: out.reason, label: entry.label }
  const restoreIds = createsIds(entry) && state.nextId === entry.idAfter
  const next = restoreIds ? { ...out.state, nextId: entry.idBefore } : out.state
  return { ok: true, state: next, history: { undo: rest, redo: [...history.redo, entry] }, label: entry.label }
}

/** Pop the top redo entry and re-apply its forward commands. */
export function redoLast(state: GameState, defs: Defs, history: History): StepOutcome {
  const entry = history.redo[history.redo.length - 1]
  if (entry === undefined) return { ok: false, state, history, reason: 'empty', label: '' }
  const rest = history.redo.slice(0, -1)
  const out = applyGroup(state, defs, entry.forward)
  if (!out.ok) return { ok: false, state, history: { undo: history.undo, redo: rest }, reason: out.reason, label: entry.label }
  const fresh: UndoEntry = { ...entry, inverse: out.inverse, idBefore: state.nextId, idAfter: out.state.nextId }
  return { ok: true, state: out.state, history: { undo: [...history.undo, fresh], redo: rest }, label: entry.label }
}

/** Short label for the Undo button, e.g. "Place Belt". Computed against the state before `cmd`. */
export function labelFor(state: GameState, defs: Defs, cmd: Command): string {
  if (cmd.type === 'place') return `Place ${defs.buildings[cmd.kind]?.name ?? cmd.kind}`
  if (cmd.type !== 'remove' && cmd.type !== 'rotate' && cmd.type !== 'configure') return cmd.type
  const b = findBuilding(state, cmd)
  const name = b === undefined ? '' : (defs.buildings[b.kind]?.name ?? '')
  const verb = cmd.type === 'remove' ? 'Remove' : cmd.type === 'rotate' ? 'Rotate' : 'Configure'
  return `${verb} ${name}`.trim()
}
