// Tier 3 edges (rime-tier-3 plan): build commands and undo on Rime, before and after the landing, and what an old
// (v3) save shows in the UI once migrated.

import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { linesReceived } from '../src/content/assessors.ts'
import { DEFS } from '../src/content/index.ts'
import { parseSave } from '../src/persist/save.ts'
import { applyCommand } from '../src/sim/commands.ts'
import { createGame } from '../src/sim/game.ts'
import { stateHash } from '../src/sim/hash.ts'
import type { Command, GameState } from '../src/sim/types.ts'
import { endView } from '../src/ui/endView.ts'
import { TUTORIAL_STEPS, tutorialView } from '../src/ui/tutorial.ts'
import { applyGroup, EMPTY_HISTORY, pushUndo, undoLast } from '../src/ui/undo.ts'

const DIR = join(dirname(resolve(fileURLToPath(import.meta.url))), 'fixtures')

/** Apply a player action through the undo module, then undo it. */
function doAndUndo(start: GameState, cmd: Command): { done: GameState; undone: GameState } {
  const out = applyGroup(start, DEFS, [cmd])
  if (!out.ok) throw new Error(out.reason)
  const history = pushUndo(EMPTY_HISTORY, {
    label: cmd.type,
    forward: [cmd],
    inverse: out.inverse,
    idBefore: start.nextId,
    idAfter: out.state.nextId,
  })
  const back = undoLast(out.state, DEFS, history)
  if (!back.ok) throw new Error(back.reason)
  return { done: out.state, undone: back.state }
}

function landed(): GameState {
  const s = createGame(DEFS, 'rime-edges')
  s.tribute.tier = 3
  s.planets.rime.unlocked = true
  s.planets.rime.stock = { cloth: 20 }
  return s
}

describe('build commands on Rime', () => {
  it('are refused while Rime is locked, even once it is charted', () => {
    const s = createGame(DEFS, 'locked')
    s.tribute.tier = 3
    const cmds: Command[] = [
      { type: 'place', planet: 'rime', kind: 'belt', x: 4, y: 4, dir: 1 },
      { type: 'remove', planet: 'rime', x: 2, y: 0 },
      { type: 'rotate', planet: 'rime', x: 2, y: 0 },
      { type: 'configure', planet: 'rime', x: 2, y: 0, bait: 'spores' },
      { type: 'buySlots', planet: 'rime' },
    ]
    for (const cmd of cmds) {
      const out = applyCommand(s, DEFS, cmd)
      expect(out.result).toMatchObject({ ok: false, reason: 'planet locked' })
      expect(out.state).toBe(s)
    }
  })

  it('a harness costs cloth, and undoing the placement restores the exact state', () => {
    const s = landed()
    const { done, undone } = doAndUndo(s, { type: 'place', planet: 'rime', kind: 'harness', x: 1, y: 1, dir: 1 })
    expect(done.planets.rime.stock.cloth).toBe(14)
    expect(stateHash(undone)).toBe(stateHash(s))
  })

  it('removing the free trap refunds nothing and undo puts it back with its bait choice', () => {
    let s = landed()
    const set = applyCommand(s, DEFS, { type: 'configure', planet: 'rime', x: 2, y: 0, bait: 'spores' })
    s = set.state
    const { done, undone } = doAndUndo(s, { type: 'remove', planet: 'rime', x: 2, y: 0 })
    expect(done.planets.rime.stock).toEqual({ cloth: 20 })
    expect(undone.planets.rime.stock).toEqual({ cloth: 20 })
    const trap = undone.planets.rime.buildings[0]
    expect(trap.kind === 'trap' && trap.bait).toBe('spores')
  })
})

describe('a migrated save that finished tier 2', () => {
  function load(): GameState {
    const r = parseSave(readFileSync(join(DIR, 'tier2-done.v3.json'), 'utf8'))
    if (!r.ok) throw new Error(r.reason)
    return r.state
  }

  it('shows the Reliquary chapter at its first step', () => {
    const view = tutorialView(load())
    expect(view.current === null ? null : TUTORIAL_STEPS[view.current].id).toBe('route')
    expect(view.chapter).toMatchObject({ name: 'Reliquary', number: 7, count: 7, step: 1 })
  })

  it('has the third account line, and tier 3 gets a receipt once paid', () => {
    const s = load()
    expect(linesReceived(s).at(-1)?.id).toBe('third')
    s.tribute.tier = 4
    s.tribute.given.reliquary = 30
    s.flags.receiptSeen = 2
    const receipt = endView(s, DEFS)
    expect(receipt.title).toBe('Third tithe received')
    expect(receipt.goods).toBe('Reliquaries')
    expect(receipt.rewards).toEqual([{ label: 'Harness tier permitted', value: '3' }])
    expect(linesReceived(s).at(-1)?.id).toBe('kept')
  })
})
