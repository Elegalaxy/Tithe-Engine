// TipStrip text: the tip, a "Got it" button, nothing when hints are off or the tip was seen.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import type { Ctx } from './actions.ts'
import type { Snapshot } from './store.ts'
import TipStrip from './TipStrip.tsx'

const snap = (state: GameState): Snapshot => ({ state, speed: 1, undo: { canUndo: false, label: null } } as unknown as Snapshot)
const ctx = { store: { defs: DEFS } } as unknown as Ctx
const html = (state: GameState, hintsOff = false, seen: string[] = []) =>
  renderToStaticMarkup(<TipStrip ctx={ctx} snap={snap(state)} hintsOff={hintsOff} tipsSeen={seen} />)

function dormant(): GameState {
  const s = createGame(DEFS, 'tip')
  s.creatures.push({ id: 1, species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 0, rig: 5, dropProgress: 0, dropIndex: 0 })
  return s
}

describe('TipStrip', () => {
  it('shows the tip with a Got it button inside a polite status region', () => {
    const out = html(dormant())
    expect(out).toContain('role="status"')
    expect(out).toContain('aria-live="polite"')
    expect(out).toContain('Top up')
    expect(out).toContain('Got it')
  })

  it('keeps an empty live region when nothing holds, hints are off, or the tip was seen', () => {
    for (const out of [html(createGame(DEFS, 'tip')), html(dormant(), true), html(dormant(), false, ['dormant'])]) {
      expect(out).toContain('role="status"')
      expect(out).not.toContain('Got it')
    }
  })
})
