import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { TIER3_UNLOCK } from '../content/release.ts'
import { createGame } from '../sim/game.ts'
import type { GameState } from '../sim/types.ts'
import { hintsVisible, newlyDone, oreStepHint, SIDE_STEPS, TUTORIAL_CHAPTERS, TUTORIAL_STEPS, tutorialView } from './tutorial.ts'

const harness = (id: number, x: number, y: number, creatureId: number | null, recipe: string | null = null) =>
  ({ id, kind: 'harness', x, y, dir: 1, tier: 1, creatureId, recipe, input: {}, output: [], progress: 0, rr: 0, side2: false, status: 'idle' }) as never
const creature = (id: number, species: string, rig: number | null, planet: 'ember' | 'mire' = 'ember') =>
  ({ id, species, planet, speed: 1, yield: 1, appetite: 1, feed: 1, rig, dropProgress: 0, dropIndex: 0 }) as never

/** Tile of the first deposit of `item` on a planet. */
function depositTile(s: GameState, planet: 'ember' | 'mire', item: string): { x: number; y: number } {
  const d = s.planets[planet].deposits.find((o) => o.item === item)
  if (d === undefined) throw new Error(`no ${item} deposit`)
  return { x: d.x, y: d.y }
}

describe('tutorialView', () => {
  it('lists the chapters in order, Censer and Reliquary hidden, and starts at the first step on a fresh game', () => {
    expect(TUTORIAL_CHAPTERS.map((c) => c.name)).toEqual(['First line', 'Ingots', 'Ship', 'Mire', 'Seal', 'Censer', 'Reliquary'])
    const v = tutorialView(createGame(DEFS, 'tut'))
    expect(v.current).toBe(0)
    expect(v.doneCount).toBe(0)
    expect(v.total).toBe(TUTORIAL_STEPS.length - 11)
    expect(v.steps[0]?.id).toBe('bait')
    expect(v.chapter).toMatchObject({ number: 1, count: 5, name: 'First line', step: 1, stepCount: 6 })
    expect(v.side).toBeNull()
  })

  it('follows state, not time: a loaded or armed trap or a catch completes the early steps', () => {
    const s = createGame(DEFS, 'tut')
    const trap = s.planets.ember.buildings.find((b) => b.kind === 'trap')
    if (trap?.kind === 'trap') trap.bait = 'coal'
    expect(tutorialView(s).steps.find((r) => r.id === 'bait')?.done).toBe(false)
    if (trap?.kind === 'trap') trap.buffer = 3
    expect(tutorialView(s).steps.find((r) => r.id === 'bait')?.done).toBe(true)
    if (trap?.kind === 'trap') {
      trap.buffer = 0
      trap.armed = true
    }
    expect(tutorialView(s).steps.find((r) => r.id === 'bait')?.done).toBe(true)
    expect(tutorialView(s).current).toBe(1)
    s.milestones.firstCatch = 600
    expect(tutorialView(s).current).toBe(2)
  })

  it('moves inside chapter 1 with the Intake and the first line', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones.firstCatch = 1
    const coal = depositTile(s, 'ember', 'coal')
    s.creatures.push(creature(1, 'mole', 5))
    s.planets.ember.buildings.push(harness(5, coal.x, coal.y, 1))
    let v = tutorialView(s)
    expect(v.steps[v.current ?? 0]?.id).toBe('intake')
    expect(v.chapter).toMatchObject({ number: 1, step: 5, stepCount: 6 })
    s.planets.ember.buildings.push({ id: 6, kind: 'intake', x: 9, y: 9, dir: 0, status: 'idle' } as never)
    v = tutorialView(s)
    expect(v.steps[v.current ?? 0]?.id).toBe('line')
    s.milestones.firstLine = 90
    v = tutorialView(s)
    expect(v.steps[v.current ?? 0]?.id).toBe('ore')
    expect(v.chapter).toMatchObject({ number: 2, name: 'Ingots', step: 1, stepCount: 3 })
  })

  it('keeps the ore step current until the ore harness is rigged, then moves to beetle bait', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2 }
    const coal = depositTile(s, 'ember', 'coal')
    s.creatures.push(creature(1, 'mole', 5))
    s.planets.ember.buildings.push(harness(5, coal.x, coal.y, 1), { id: 6, kind: 'intake', x: 9, y: 9, dir: 0, status: 'idle' } as never)
    expect(tutorialView(s).steps.find((r) => r.id === 'ore')?.done).toBe(false)
    const ore = depositTile(s, 'ember', 'ore')
    s.creatures.push(creature(2, 'mole', null))
    s.planets.ember.buildings.push(harness(7, ore.x, ore.y, null))
    expect(tutorialView(s).steps.find((r) => r.id === 'ore')?.done).toBe(false)
    s.creatures[1].rig = 7
    const b = s.planets.ember.buildings.find((b) => b.id === 7)
    if (b?.kind !== 'harness') throw new Error('no ore harness')
    b.creatureId = 2
    expect(tutorialView(s).steps.find((r) => r.id === 'ore')?.done).toBe(true)
    const v = tutorialView(s)
    expect(v.steps[v.current ?? 0]?.id).toBe('beetle')
  })

  it('sends Catch a beetle to a trap and keeps Smelt copy compact', () => {
    const beetle = TUTORIAL_STEPS.find((s) => s.id === 'beetle')
    expect(beetle?.action).toEqual({ type: 'selectTrap', label: 'Select trap', planet: 'ember' })
    const smelt = TUTORIAL_STEPS.find((s) => s.id === 'smelt')
    expect(smelt?.text).toContain('plain ground')
    expect(smelt?.text).toContain('Smelt uses ore')
    expect(smelt?.text).toContain('coal feeds the beetle')
    expect(smelt?.text).toContain('suggested arrangement')
    expect(smelt?.text).toContain('Intake')
  })

  it('skips ahead when later milestones are already reached and ends when all are done', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, shipRepaired: 3, firstLaunch: 4 }
    s.ship.repaired = true
    s.tribute.given = { seal: 1 }
    // harness and rig still missing
    const v = tutorialView(s)
    expect(v.steps.filter((r) => !r.done).map((r) => r.id)).toEqual(['harness', 'rig'])
    expect(v.current).toBe(v.steps.findIndex((r) => r.id === 'harness'))
    s.flags.tier1Complete = true
    s.flags.landedOnMire = true
    s.milestones.landedOnMire = 5
    s.milestones.firstCloth = 6
    s.creatures.push(creature(1, 'mole', 5))
    s.planets.ember.buildings.push(harness(5, 0, 0, 1))
    s.milestones.tier1 = 7
    s.milestones.tier2 = 8
    const done = tutorialView(s)
    expect(done.current).toBeNull()
    expect(done.doneCount).toBe(done.total)
    expect(done.chapter).toBeNull()
  })

  it('a loaded late save (launched, cloth woven) lands on the Mire home step', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, firstIngot: 3, shipRepaired: 4, firstFuel: 5, firstLaunch: 6, landedOnMire: 7, firstCloth: 8 }
    s.flags.landedOnMire = true
    s.ship.repaired = true
    s.ship.trips = 2
    s.creatures.push(creature(1, 'mole', 5), creature(2, 'grub', 8, 'mire'))
    s.planets.ember.buildings.push(harness(5, 0, 0, 1), { id: 6, kind: 'intake', x: 9, y: 9, dir: 0, status: 'idle' } as never)
    let v = tutorialView(s)
    expect(v.steps[v.current ?? 0]?.id).toBe('home')
    expect(v.chapter).toMatchObject({ number: 4, name: 'Mire', step: 4, stepCount: 4 })
    s.planets.ember.stock.cloth = 1
    v = tutorialView(s)
    expect(v.steps[v.current ?? 0]?.id).toBe('stamp')
    s.planets.ember.buildings.push(harness(9, 2, 2, 2, 'stamp'))
    s.creatures.push(creature(3, 'beetle', 9))
    v = tutorialView(s)
    expect(v.steps[v.current ?? 0]?.id).toBe('altar')
    expect(v.chapter).toMatchObject({ number: 5, name: 'Seal' })
    s.milestones.firstSeal = 9
    expect(tutorialView(s).current).toBeNull()
  })

  it('old saves without the new milestones still skip the ingot chapter', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, shipRepaired: 4 }
    s.ship.repaired = true
    const ids = tutorialView(s).steps.filter((r) => r.done).map((r) => r.id)
    expect(ids).toEqual(expect.arrayContaining(['ore', 'beetle', 'smelt', 'repair']))
  })

  it('counts the fuel step done once Ember holds a launch, or the ship has already left', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, shipRepaired: 3 }
    s.ship.repaired = true
    const fuel = () => tutorialView(s).steps.find((r) => r.id === 'fuel')?.done
    expect(fuel()).toBe(false)
    s.planets.ember.stock.fuel = DEFS.tuning.ship.fuelPerTrip - 1
    expect(fuel()).toBe(false)
    s.planets.ember.stock.fuel = DEFS.tuning.ship.fuelPerTrip
    expect(fuel()).toBe(true)
    s.planets.ember.stock.fuel = 0
    s.milestones.firstFuel = 4
    expect(fuel()).toBe(true)
    delete s.milestones.firstFuel
    s.milestones.firstLaunch = 4
    expect(fuel()).toBe(true)
  })

  it('shows the optional breeding line only beside chapters 2 to 4, after ingots, and never counts it', () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2 }
    s.creatures.push(creature(1, 'mole', 5))
    s.planets.ember.buildings.push(harness(5, 0, 0, 1), { id: 6, kind: 'intake', x: 9, y: 9, dir: 0, status: 'idle' } as never)
    expect(tutorialView(s).side).toBeNull()
    s.milestones.firstIngot = 3
    const base = tutorialView(s)
    expect(base.side?.id).toBe('retire')
    expect(base.total).toBe(TUTORIAL_STEPS.length - 11)
    s.essence = 4
    expect(tutorialView(s).side?.id).toBe('breed')
    expect(SIDE_STEPS.find((step) => step.id === 'breed')?.text).toContain('unrigged')
    expect(SIDE_STEPS.find((step) => step.id === 'breed')?.text).toContain('same species')
    expect(SIDE_STEPS.find((step) => step.id === 'breed')?.text).toContain('free pen slot')
    s.milestones.firstBreed = 5
    expect(tutorialView(s).side).toBeNull()
    // doneCount and current are the same with or without breeding
    const a = tutorialView(s)
    s.milestones.firstBreed = 5
    expect(a.doneCount).toBe(tutorialView(s).doneCount)
    // not shown in chapter 5
    const late = createGame(DEFS, 'tut')
    late.milestones = { firstCatch: 1, firstLine: 2, firstIngot: 3, shipRepaired: 4, firstLaunch: 5, landedOnMire: 6, firstCloth: 7 }
    late.planets.ember.stock.cloth = 1
    late.ship.trips = 1
    late.ship.repaired = true
    late.flags.landedOnMire = true
    late.planets.ember.buildings.push(harness(5, 0, 0, 1), { id: 6, kind: 'intake', x: 9, y: 9, dir: 0, status: 'idle' } as never)
    late.creatures.push(creature(1, 'mole', 5), creature(2, 'grub', 8, 'mire'))
    const lv = tutorialView(late)
    expect(lv.chapter?.number).toBe(5)
    expect(lv.side).toBeNull()
  })
})

describe('censer chapter', () => {
  const paid = () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, firstIngot: 3, shipRepaired: 4, firstLaunch: 5, landedOnMire: 6, firstCloth: 7, firstSeal: 8, tier1: 9 }
    s.flags.landedOnMire = true
    s.flags.tier1Complete = true
    s.ship.repaired = true
    s.creatures.push(creature(1, 'mole', 5), creature(2, 'grub', 8, 'mire'))
    s.planets.ember.buildings.push(harness(5, 0, 0, 1), { id: 6, kind: 'intake', x: 9, y: 9, dir: 0, status: 'idle' } as never)
    return s
  }
  const current = (s: GameState) => {
    const v = tutorialView(s)
    return v.current === null ? null : v.steps[v.current]?.id
  }

  it('is hidden before tier 1', () => {
    const v = tutorialView(createGame(DEFS, 'tut'))
    expect(v.steps.some((r) => r.id === 'cure')).toBe(false)
    expect(v.total).toBe(TUTORIAL_STEPS.length - 11)
  })

  it('walks cure, resin home, cast and offer after tier 1', () => {
    const s = paid()
    expect(current(s)).toBe('cure')
    expect(tutorialView(s).chapter).toMatchObject({ number: 6, count: 6, name: 'Censer', step: 1, stepCount: 4 })
    s.milestones.firstResin = 10
    expect(current(s)).toBe('resinHome')
    s.planets.ember.stock.resin = 1
    expect(current(s)).toBe('cast')
    s.planets.ember.buildings.push(harness(9, 2, 2, 2, 'cast'))
    expect(current(s)).toBe('offer')
    s.tribute.given.censer = 1
    expect(current(s)).toBeNull()
  })

  it('skips done steps on an old save from a later milestone', () => {
    const s = paid()
    s.milestones.firstCenser = 10
    expect(current(s)).toBeNull()
    delete s.milestones.firstCenser
    s.milestones.tier2 = 11
    expect(current(s)).toBeNull()
  })
})

describe('reliquary chapter', () => {
  const open = () => {
    const s = createGame(DEFS, 'tut')
    s.milestones = { firstCatch: 1, firstLine: 2, firstIngot: 3, shipRepaired: 4, firstLaunch: 5, landedOnMire: 6, firstCloth: 7, firstSeal: 8, tier1: 9, firstCenser: 10, tier2: 11 }
    s.flags.landedOnMire = true
    s.flags.tier1Complete = true
    s.ship.repaired = true
    s.tribute.tier = TIER3_UNLOCK
    s.creatures.push(creature(1, 'mole', 5), creature(2, 'grub', 8, 'mire'))
    s.planets.ember.buildings.push(harness(5, 0, 0, 1), { id: 6, kind: 'intake', x: 9, y: 9, dir: 0, status: 'idle' } as never)
    return s
  }
  const current = (s: GameState) => {
    const v = tutorialView(s)
    return v.current === null ? null : v.steps[v.current]?.id
  }

  it('is hidden at tribute tiers 1 to 3', () => {
    const s = open()
    for (const tier of [1, 2, 3]) {
      s.tribute.tier = tier
      const v = tutorialView(s)
      expect(v.steps.some((r) => r.id === 'route')).toBe(false)
      expect(v.current).toBeNull()
    }
  })

  it('walks route, landing, snail, wrap, home, enshrine and offer', () => {
    const s = open()
    expect(current(s)).toBe('route')
    expect(tutorialView(s).chapter).toMatchObject({ number: 7, count: 7, name: 'Reliquary', step: 1, stepCount: 7 })
    s.ship.route = 'long'
    expect(current(s)).toBe('rimeLand')
    s.planets.rime.unlocked = true
    expect(current(s)).toBe('snail')
    s.creatures.push({ ...(creature(3, 'snail', 20) as object), planet: 'rime' } as never)
    expect(current(s)).toBe('wrap')
    s.milestones.firstShroud = 12
    expect(current(s)).toBe('shroudHome')
    s.planets.ember.stock.shroud = 1
    expect(current(s)).toBe('enshrine')
    s.planets.ember.buildings.push(harness(9, 2, 2, 2, 'enshrine'))
    expect(current(s)).toBe('offerReliquary')
    s.tribute.given.reliquary = 1
    expect(current(s)).toBeNull()
  })

  it('counts earlier steps done from a later milestone', () => {
    const s = open()
    s.milestones.firstReliquary = 12
    expect(current(s)).toBeNull()
  })
})

describe('newlyDone', () => {
  it('reports completed steps and chapters between two views', () => {
    const s = createGame(DEFS, 'tut')
    const before = tutorialView(s)
    s.milestones = { firstCatch: 1, firstLine: 2, shipRepaired: 4 }
    s.creatures.push(creature(1, 'mole', 5))
    s.planets.ember.buildings.push(harness(5, 0, 0, 1))
    const after = tutorialView(s)
    const d = newlyDone(before, after)
    expect(d.steps).toContain('line')
    expect(d.chapters).toEqual(expect.arrayContaining(['First line', 'Ingots']))
    expect(newlyDone(after, after)).toEqual({ steps: [], chapters: [] })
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

describe('oreStepHint', () => {
  const cost = DEFS.buildings.harness!.cost.ember

  it('asks for a coal-baited mole even with build stock if no Ember mole is penned', () => {
    const s = createGame(DEFS, 'tut')
    s.planets.ember.stock = { ...cost }
    s.creatures.push(creature(11, 'mole', 5), creature(12, 'beetle', null), creature(13, 'mole', null, 'mire'))
    const bait = oreStepHint(s)
    expect(bait).toMatchObject({ phase: 'bait', action: { type: 'selectMoleTrap' } })
    expect(bait.text).toContain('Coal')
    expect(bait.text).toContain('Keep the mole in the Pen')

    const trap = s.planets.ember.buildings.find((b) => b.kind === 'trap')!
    trap.bait = 'coal'
    trap.buffer = DEFS.tuning.trap.baitCost - 1
    expect(oreStepHint(s).phase).toBe('bait')
    trap.buffer += 1
    expect(oreStepHint(s)).toMatchObject({ phase: 'catch', action: null })
    trap.buffer = 0
    trap.armed = true
    expect(oreStepHint(s).phase).toBe('catch')
  })

  it('opens the Pen while either harness material is short, then offers to build at exact cost', () => {
    const s = createGame(DEFS, 'tut')
    s.creatures.push(creature(11, 'mole', null))
    s.planets.ember.stock = { ...cost, ore: cost.ore - 1 }
    expect(oreStepHint(s)).toMatchObject({ phase: 'save', action: { type: 'openPen' }, text: expect.stringContaining('1 more ore') })
    s.planets.ember.stock.ore = cost.ore
    s.planets.ember.stock.coal = cost.coal - 1
    expect(oreStepHint(s)).toMatchObject({ phase: 'save', action: { type: 'openPen' }, text: expect.stringContaining('1 more coal') })
    s.planets.ember.stock.coal = cost.coal
    expect(oreStepHint(s)).toMatchObject({ phase: 'build', action: { type: 'pickHarness', label: 'Pick harness' } })
  })

  it('offers to rig an empty ore harness without requiring enough stock to replace it', () => {
    const s = createGame(DEFS, 'tut')
    s.planets.ember.stock = {}
    const ore = depositTile(s, 'ember', 'ore')
    const coal = depositTile(s, 'ember', 'coal')
    s.planets.ember.buildings.push(harness(5, coal.x, coal.y, null))
    s.creatures.push(creature(11, 'mole', null))
    expect(oreStepHint(s).phase).toBe('save')
    s.planets.ember.buildings.push(harness(6, ore.x, ore.y, null))
    expect(oreStepHint(s)).toMatchObject({ phase: 'rig', action: { type: 'openOreRig', label: 'Open Pen' } })
    s.creatures.length = 0
    expect(oreStepHint(s).phase).toBe('bait')
  })

  it('offers Build when there is no trap to select', () => {
    const s = createGame(DEFS, 'tut')
    s.planets.ember.buildings = []
    expect(oreStepHint(s)).toMatchObject({ phase: 'bait', action: { type: 'openBuild' } })
  })
})
