import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import type { Building, Creature, GameState, Trap } from '../sim/types.ts'
import { ALERT_CLEAR_TICKS, ALERT_SHOW_TICKS, NO_ALERTS, alertDetail, muteKey, parseMuteKey, problemsNow, pruneMutes, unmuted, shownAlerts, trackAlerts } from './alerts.ts'
import type { AlertState, Problem } from './alerts.ts'

type Harness = Extract<Building, { kind: 'harness' }>

/** An Ember game whose only buildings are the ones given, placed on the grid. */
function game(...buildings: Building[]): GameState {
  const state = createGame(DEFS, 'alerts')
  const p = state.planets.ember
  p.tiles.fill(null)
  p.buildings = buildings
  for (const b of buildings) p.tiles[b.y * p.size.width + b.x] = b.id
  return state
}

function harness(over: Partial<Harness> = {}): Harness {
  return { kind: 'harness', id: 1, x: 2, y: 2, dir: 1, tier: 1, creatureId: 7, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false, status: 'idle', ...over }
}

const species = (role: string): string => Object.values(DEFS.species).find((s) => s.role === role && (role !== 'processor' || s.recipes.length === 1))!.id

function rig(state: GameState, speciesId: string): GameState {
  const creature: Creature = { id: 7, species: speciesId, planet: 'ember', speed: 2, yield: 0, appetite: 5, feed: DEFS.tuning.hunger.feedMaxUnits, rig: null, dropProgress: 0, dropIndex: 0 }
  state.creatures.push(creature)
  return state
}

const kinds = (state: GameState) => problemsNow(state, DEFS).map((p) => p.kind)

describe('problemsNow', () => {
  it('reports a starved processor with the inputs it lacks, and nothing while it works', () => {
    const state = rig(game(harness()), species('processor'))
    const [problem] = problemsNow(state, DEFS)
    expect(problem).toMatchObject({ planet: 'ember', id: 1, kind: 'starved' })
    expect(problem.missing.length).toBeGreaterThan(0)
    expect(kinds(rig(game(harness({ status: 'ok', progress: 5 })), species('processor')))).toEqual([])
  })

  it('reports dormant, no recipe and blocked harnesses, and ignores an empty one', () => {
    for (const status of ['dormant', 'noRecipe', 'blocked'] as const) {
      expect(kinds(rig(game(harness({ status })), species('processor')))).toEqual([status])
    }
    expect(kinds(game(harness({ creatureId: null, status: 'empty' })))).toEqual([])
  })

  it('does not report a harness held by an Intake stock limit, even behind a belt', () => {
    const coal = { id: 90, type: 'coal' }
    const blocked = harness({ status: 'blocked', output: [coal] })
    const belt: Building = { kind: 'belt', id: 2, x: 3, y: 2, dir: 1, status: 'idle', slots: [coal, coal], stalled: true }
    const intake: Building = { kind: 'intake', id: 3, x: 4, y: 2, dir: 1, status: 'blocked', limit: 40 }
    const state = rig(game(blocked, belt, intake), species('harvester'))
    state.planets.ember.stock.coal = 40
    expect(kinds(state)).toEqual([])
    state.planets.ember.stock.coal = 39
    expect(kinds(state)).toEqual(['blocked'])
    // A limit does not excuse a dead end.
    const dead = rig(game(blocked, belt), species('harvester'))
    dead.planets.ember.stock.coal = 40
    expect(kinds(dead)).toEqual(['blocked'])
  })

  it('reports a trap out of bait or with the pen full, not one with no bait chosen', () => {
    const trap = (over: Partial<Trap>): Trap => ({ kind: 'trap', id: 4, x: 5, y: 5, dir: 0, status: 'empty', bait: 'coal', buffer: 0, progress: 0, armed: false, ...over })
    expect(kinds(game(trap({})))).toEqual(['needsBait'])
    expect(kinds(game(trap({ bait: null, status: 'idle' })))).toEqual([])
    expect(kinds(game(trap({ buffer: DEFS.tuning.trap.baitCost })))).toEqual([])
    const full = game(trap({ armed: true, progress: DEFS.tuning.trap.catchTicks }))
    full.planets.ember.slots = 0
    expect(kinds(full)).toEqual(['penFull'])
  })

  it('skips locked planets', () => {
    const state = rig(game(harness()), species('processor'))
    state.planets.ember.unlocked = false
    expect(kinds(state)).toEqual([])
  })
})

describe('trackAlerts', () => {
  const problem: Problem = { planet: 'ember', id: 1, kind: 'starved', missing: ['ore'] }
  const state = game(harness())
  const at = (prev: AlertState, tick: number, bad: boolean, s = state) => trackAlerts(prev, { ...s, tick }, bad ? [problem] : [])

  it('shows a problem only after it has lasted, without a break', () => {
    let a = at(NO_ALERTS, 0, true)
    a = at(a, ALERT_SHOW_TICKS - 1, true)
    expect(shownAlerts(a)).toEqual([])
    a = at(a, ALERT_SHOW_TICKS, true)
    expect(shownAlerts(a)).toHaveLength(1)
    let b = at(at(NO_ALERTS, 0, true), 50, false)
    b = at(at(b, 60, true), ALERT_SHOW_TICKS, true)
    expect(shownAlerts(b)).toEqual([])
  })

  it('drops a shown problem after it stays clear, or at once when the building is gone', () => {
    const shown = at(at(NO_ALERTS, 0, true), ALERT_SHOW_TICKS, true)
    const clearing = at(shown, ALERT_SHOW_TICKS + ALERT_CLEAR_TICKS - 1, false)
    expect(shownAlerts(clearing)).toHaveLength(1)
    expect(shownAlerts(at(clearing, ALERT_SHOW_TICKS + ALERT_CLEAR_TICKS, false))).toEqual([])
    expect(shownAlerts(at(shown, ALERT_SHOW_TICKS + 1, false, game()))).toEqual([])
  })

  it('starts over when the tick goes backwards (a load)', () => {
    const shown = at(at(NO_ALERTS, 0, true), ALERT_SHOW_TICKS, true)
    expect(shownAlerts(at(shown, 5, true))).toEqual([])
  })
})

describe('alertDetail', () => {
  it('drops the kind word only where the why-text already names the problem', () => {
    expect(alertDetail('unpaired', 'Not paired', 'No exit: place one.')).toBe('No exit: place one.')
    expect(alertDetail('unpaired', 'Not paired', null)).toBe('Not paired')
    expect(alertDetail('blocked', 'Blocked', 'The Intake is full.')).toBe('Blocked: The Intake is full.')
  })
})

describe('muted alerts', () => {
  const blocked: Problem = { planet: 'ember', id: 1, kind: 'blocked', missing: [] }

  it('hides only that building and that problem kind, and keeps the mute while it is clear', () => {
    const muted = [muteKey(blocked)]
    expect(parseMuteKey(muted[0])).toEqual({ planet: 'ember', id: 1, kind: 'blocked' })
    expect(unmuted([blocked], muted)).toEqual([])
    const others: Problem[] = [{ ...blocked, kind: 'starved' }, { ...blocked, id: 2 }, { ...blocked, planet: 'mire' }]
    expect(unmuted(others, muted)).toEqual(others)
    // The building is still there with no problem at all: the mute stays.
    expect(pruneMutes(muted, game(harness()))).toBe(muted)
  })

  it('drops mutes whose building is gone', () => {
    expect(pruneMutes(['ember:1:blocked', 'ember:9:blocked', 'mire:1:blocked', 'junk'], game(harness()))).toEqual(['ember:1:blocked'])
  })
})
