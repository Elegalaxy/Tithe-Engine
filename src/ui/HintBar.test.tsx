// HintBar text: "Chapter N: <name>, step i of m", the step, and the optional breeding line.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { GameState, PlanetId } from '../sim/types.ts'
import type { Ctx } from './actions.ts'
import HintBar from './HintBar.tsx'
import type { Snapshot } from './store.ts'

const snap = (state: GameState): Snapshot => ({ state, speed: 1, undo: { canUndo: false, label: null } } as unknown as Snapshot)
const ctx = { store: { defs: DEFS } } as Ctx
// The visible text, with inline wrappers removed.
const text = (markup: string) => markup.replace(/<\/?span[^>]*>/g, '').replace(/<!-- -->/g, '')
const html = (state: GameState, hintsOff = false, planet: PlanetId = 'ember') =>
  renderToStaticMarkup(<HintBar ctx={ctx} snap={snap(state)} hintsOff={hintsOff} planet={planet} />)

describe('HintBar', () => {
  it('shows the chapter, step count and the step on a fresh game', () => {
    const out = html(createGame(DEFS, 'hb'))
    expect(text(out)).toContain('Chapter 1: First line, step 1 of 6')
    expect(out).toContain('Bait a trap.')
    expect(out).toContain('press Load bait once')
    expect(out).toContain('Hide hints')
    expect(out).not.toContain('Optional:')
  })

  it('explains a first-harness coal shortage until enough coal returns to stock', () => {
    const s = createGame(DEFS, 'hb')
    s.milestones.firstCatch = 1
    const ember = s.planets.ember
    const trap = ember.buildings.find((b) => b.kind === 'trap')!
    trap.bait = 'coal'
    trap.armed = true
    ember.trough = 5
    ember.stock.coal = 2
    const blocked = html(s)
    expect(blocked).toContain('2 / 4 coal in stock')
    expect(blocked).toContain('The pen trough takes coal from stock')
    expect(blocked).toContain('Bait to None')
    trap.armed = false
    expect(html(s)).toContain('Wait for coal relief')
    ember.stock.coal = 4
    expect(html(s)).toContain('Put a harness on a coal seam')
    expect(html(s)).not.toContain('Wait for coal relief')
  })

  it('shows the optional breeding line beside an ingot chapter step', () => {
    const s = createGame(DEFS, 'hb')
    s.milestones = { firstCatch: 1, firstLine: 2, firstIngot: 3 }
    s.creatures.push({ id: 1, species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 1, rig: 5, dropProgress: 0, dropIndex: 0 })
    s.planets.ember.buildings.push({ id: 5, kind: 'harness', x: 0, y: 0, dir: 1, tier: 1, creatureId: 1, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false, status: 'idle' } as never)
    const out = html(s)
    expect(text(out)).toContain('Chapter 3: Ship, step 1 of 3')
    expect(out).toContain('Optional: Retire a weak creature')
    s.essence = 8
    expect(html(s)).toContain('two unrigged creatures of the same species')
    expect(html(s)).toContain('free pen slot')
  })

  it('counts down to landing, then offers the Mire shortcut while still on Ember', () => {
    const s = createGame(DEFS, 'hb')
    s.milestones = { firstCatch: 1, firstLine: 2, firstIngot: 3, firstLaunch: 4 }
    s.creatures.push({ id: 1, species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 1, rig: 5, dropProgress: 0, dropIndex: 0 })
    s.planets.ember.buildings.push({ id: 5, kind: 'harness', x: 0, y: 0, dir: 1, tier: 1, creatureId: 1, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false, status: 'idle' } as never)
    s.ship.repaired = true
    s.ship.at = 'toMire'
    expect(html(s)).toMatch(/Arrival in \d+:\d\d/)
    expect(html(s)).not.toContain('Go to Mire')
    s.planets.mire.unlocked = true
    s.ship.at = 'mire'
    expect(html(s)).toContain('Go to Mire')
    expect(html(s, false, 'mire')).toContain('Rig a grub')
    expect(html(s, false, 'mire')).not.toContain('Go to Mire')
  })

  it('renders nothing when hints are off', () => {
    expect(html(createGame(DEFS, 'hb'), true)).toBe('')
  })
})
