import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { createGame } from '../sim/game.ts'
import { hintsVisible, TUTORIAL_STEPS, tutorialView } from './tutorial.ts'

describe('tutorialView', () => {
  it('starts at the first step on a fresh game', () => {
    const v = tutorialView(createGame(DEFS, 'tut'))
    expect(v.current).toBe(0)
    expect(v.doneCount).toBe(0)
    expect(v.total).toBe(TUTORIAL_STEPS.length)
    expect(v.steps[0]?.id).toBe('bait')
  })

  it('follows state, not time: a bait setting or a catch completes the early steps', () => {
    const s = createGame(DEFS, 'tut')
    const trap = s.planets.ember.traps[0]
    if (trap !== undefined) trap.bait = 'coal'
    else s.planets.ember.traps.push({ bait: 'coal', progress: 0, armed: false })
    expect(tutorialView(s).steps.find((r) => r.id === 'bait')?.done).toBe(true)
    expect(tutorialView(s).current).toBe(1)
    s.milestones.firstCatch = 600
    expect(tutorialView(s).current).toBe(2)
  })

  it('skips ahead when later milestones are already reached and ends when all are done', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, shipRepaired: 3, firstLaunch: 4 }
    s.ship.repaired = true
    s.tribute.offeredTotal = 1
    // harness and rig still missing
    const v = tutorialView(s)
    expect(v.steps.filter((r) => !r.done).map((r) => r.id)).toEqual(['harness', 'rig'])
    expect(v.current).toBe(v.steps.findIndex((r) => r.id === 'harness'))
    s.flags.tier1Complete = true
    s.creatures.push({ id: 1, species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 1, rig: 5, dropProgress: 0, dropIndex: 0 })
    s.planets.ember.buildings.push({ id: 5, kind: 'harness', x: 0, y: 0, dir: 0, tier: 1, creatureId: 1, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false } as never)
    const done = tutorialView(s)
    expect(done.current).toBeNull()
    expect(done.doneCount).toBe(done.total)
  })

  it('counts the fuel step done once Ember holds a launch, or the ship has already left', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, shipRepaired: 3 }
    s.ship.repaired = true
    s.planets.ember.buildings.push({ id: 1, kind: 'harness', x: 1, y: 1, dir: 1, tier: 1, creatureId: 1, recipe: null, input: {}, output: [], progress: 0, rr: 0, side2: false } as never)
    s.creatures.push({ id: 1, species: 'mole', planet: 'ember', speed: 1, yield: 1, appetite: 1, feed: 1, rig: 1, dropProgress: 0, dropIndex: 0 })
    const fuel = () => tutorialView(s).steps.find((r) => r.id === 'fuel')?.done
    expect(fuel()).toBe(false)
    s.planets.ember.stock.fuel = DEFS.tuning.ship.fuelPerTrip - 1
    expect(fuel()).toBe(false)
    s.planets.ember.stock.fuel = DEFS.tuning.ship.fuelPerTrip
    expect(fuel()).toBe(true)
    s.planets.ember.stock.fuel = 0
    s.milestones.firstLaunch = 4
    expect(fuel()).toBe(true)
  })
})

describe('hintsVisible', () => {
  it('hides when switched off or finished', () => {
    const v = tutorialView(createGame(DEFS, 'tut'))
    expect(hintsVisible(v, false)).toBe(true)
    expect(hintsVisible(v, true)).toBe(false)
    expect(hintsVisible({ ...v, current: null }, false)).toBe(false)
  })
})
