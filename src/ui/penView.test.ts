import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { applyCommand } from '../sim/commands.ts'
import { createGame } from '../sim/game.ts'
import type { Building, Command, Creature, GameState, Trap } from '../sim/types.ts'
import { reasonText } from './blockReason.ts'
import {
  penDropRates,
  breedReason,
  eggView,
  hungerView,
  bufferPips,
  pipRow,
  recipeChoices,
  retireEssence,
  rigCandidates,
  rigReason,
  secondsText,
  slotsView,
  lostBatch,
  speciesIcon,
  topUpItems,
  topUpReason,
  trapView,
  nextCatchText,
  baitOptions,
  troughView,
} from './penView.ts'

const MAX = DEFS.tuning.hunger.feedMaxUnits

function creature(id: number, over: Partial<Creature> = {}): Creature {
  return { id, species: 'mole', planet: 'ember', speed: 3, yield: 2, appetite: 5, feed: MAX, rig: null, dropProgress: 0, dropIndex: 0, ...over }
}

function game(creatures: Creature[] = []): GameState {
  const s = createGame(DEFS, 'pen-view')
  s.creatures = creatures
  s.nextId = 100
  return s
}

function harnessAt(s: GameState, x: number, y: number): Building {
  const out = applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind: 'harness', x, y, dir: 1 })
  expect(out.result.ok).toBe(true)
  const b = out.state.planets.ember.buildings.find((o) => o.x === x && o.y === y)
  if (b === undefined) throw new Error('no harness')
  Object.assign(s, out.state)
  return b
}

describe('hungerView', () => {
  it('maps the meter to state, segments, word and icon', () => {
    expect(hungerView(MAX, DEFS)).toMatchObject({ state: 'wellFed', segments: 4, word: 'Well-fed', icon: 'wellFed', tone: 'good' })
    expect(hungerView(MAX / 4, DEFS)).toMatchObject({ state: 'hungry', segments: 1, word: 'Hungry', icon: 'hungry', tone: 'warn' })
    expect(hungerView(0, DEFS)).toMatchObject({ state: 'dormant', segments: 0, word: 'Dormant', icon: 'dormant', tone: 'warn' })
  })
})

describe('topUp', () => {
  it('counts whole items for the gap and explains a block like the sim', () => {
    expect(topUpItems(MAX, DEFS)).toBe(0)
    expect(topUpItems(0, DEFS)).toBe(4)
    const c = creature(1, { feed: 0 })
    const s = game([c])
    s.planets.ember.stock.coal = 0
    expect(topUpReason(s, DEFS, c)).toBe('No coal in stock')
    s.planets.ember.stock.coal = 5
    expect(topUpReason(s, DEFS, c)).toBeNull()
    expect(topUpReason(s, DEFS, creature(2))).toBe('Meter is full')
  })
})

describe('bufferPips', () => {
  const lit = (have: number, max: number) => bufferPips(have, max).filter(Boolean).length

  it('draws one segment per item up to 12', () => {
    expect(bufferPips(2, 6)).toHaveLength(6)
    expect(lit(2, 6)).toBe(2)
    expect(lit(12, 12)).toBe(12)
  })

  it('caps at 12 segments and fills them proportionally', () => {
    expect(bufferPips(12, 24)).toHaveLength(12)
    expect(lit(12, 24)).toBe(6)
    expect(lit(0, 24)).toBe(0)
    expect(lit(1, 24)).toBe(1)
    expect(lit(23, 24)).toBe(11)
    expect(lit(30, 24)).toBe(12)
  })
})

describe('pipRow and icons', () => {
  it('lights the first n of max pips', () => {
    expect(pipRow(3, 5)).toEqual([true, true, true, false, false])
    expect(pipRow(0, 2)).toEqual([false, false])
  })
  it('uses the species glyph or the harness fallback', () => {
    expect(speciesIcon('moth')).toBe('moth')
    expect(speciesIcon('dragon')).toBe('harness')
  })
})

describe('slots and trough', () => {
  it('separates creatures in the pen from slots used, on the selected planet only', () => {
    const s = game([creature(1), creature(2, { rig: 5 }), creature(3, { planet: 'mire', species: 'grub' })])
    s.planets.ember.eggs.push({ id: 9, species: 'mole', traits: { speed: 1, yield: 1, appetite: 5 }, hatchTick: 900 })
    const v = slotsView(s, DEFS, 'ember')
    expect(v).toMatchObject({ penned: 1, used: 3, total: s.planets.ember.slots, free: s.planets.ember.slots - 3 })
    expect(slotsView(s, DEFS, 'mire')).toMatchObject({ penned: 1, used: 1, total: s.planets.mire.slots })
    s.creatures[0].rig = 6
    expect(slotsView(s, DEFS, 'ember')).toMatchObject({ penned: 0, used: 3 })
  })

  it('reports the next cost, the shortfall, and the end of the upgrades', () => {
    const s = game()
    const cost = DEFS.tuning.pen.slotBuyCosts[0]
    s.planets.ember.stock.ingot = cost - 3
    expect(slotsView(s, DEFS, 'ember').reason).toBe('Needs 3 more ingot')
    s.planets.ember.stock.ingot = cost
    const ok = slotsView(s, DEFS, 'ember')
    expect(ok.reason).toBeNull()
    expect(ok.next).toEqual({ amount: DEFS.tuning.pen.slotBuyAmount, cost, item: 'ingot' })
    expect(applyCommand(s, DEFS, { type: 'buySlots', planet: 'ember' }).result.ok).toBe(true)
    s.planets.ember.slotBuys = DEFS.tuning.pen.slotBuyCosts.length
    expect(slotsView(s, DEFS, 'ember')).toMatchObject({ next: null, reason: 'All slot upgrades bought' })
  })

  it('shows the trough with its planet diet item', () => {
    const s = game()
    s.planets.ember.trough = 7
    expect(troughView(s, DEFS, 'ember')).toEqual({ have: 7, cap: DEFS.tuning.pen.troughCap, item: 'coal' })
    expect(troughView(s, DEFS, 'mire').item).toBe('spores')
  })
})

describe('trapView', () => {
  const catchTicks = DEFS.tuning.trap.catchTicks
  it('walks idle, waiting for bait, armed and pen full', () => {
    const s = game()
    const trap = s.planets.ember.buildings[0] as Trap
    expect(trapView(s, DEFS, 'ember', trap, 0)).toMatchObject({ status: 'idle', word: 'No bait', secondsLeft: null })
    trap.bait = 'coal'
    s.planets.ember.stock.coal = 1
    trap.buffer = 1
    const waiting = trapView(s, DEFS, 'ember', trap, 0)
    expect(waiting).toMatchObject({ status: 'waitingBait', word: 'Needs bait', catches: 'Cinder mole' })
    expect(waiting.note).toBe(`Needs ${DEFS.tuning.trap.baitCost - trap.buffer} more coal loaded.`)
    const short = trap.buffer
    trap.buffer = DEFS.tuning.trap.baitCost
    const ready = trapView(s, DEFS, 'ember', trap, 0)
    expect([ready.word, nextCatchText(ready)]).toEqual(['Ready', 'Starts when running'])
    trap.buffer = short
    trap.armed = true
    trap.progress = catchTicks / 2
    const armed = trapView(s, DEFS, 'ember', trap, 0)
    expect(armed).toMatchObject({ status: 'armed', progress: 0.5, secondsLeft: Math.ceil(catchTicks / 2 / 10) })
    trap.progress = catchTicks
    s.creatures = Array.from({ length: s.planets.ember.slots }, (_, i) => creature(i + 1))
    expect(trapView(s, DEFS, 'ember', trap, 0)).toMatchObject({ status: 'penFull', word: 'Pen full', progress: 1 })
  })
})

describe('eggView', () => {
  it('derives progress and seconds from the hatch tick', () => {
    const s = game()
    const total = DEFS.tuning.breeding.incubationTicks
    s.tick = 100
    const egg = { id: 5, species: 'mole', traits: { speed: 1, yield: 1, appetite: 5 }, hatchTick: 100 + total / 2 }
    expect(eggView(s, DEFS, egg)).toMatchObject({ progress: 0.5, secondsLeft: total / 2 / 10, species: 'Cinder mole' })
    s.tick = egg.hatchTick + 5
    expect(eggView(s, DEFS, egg)).toMatchObject({ progress: 1, secondsLeft: 0 })
    expect(secondsText(75)).toBe('1:15')
    expect(secondsText(-3)).toBe('0:00')
  })
})

describe('breedReason matches the sim', () => {
  it('names each blocker and is null exactly when the sim accepts', () => {
    const a = creature(1)
    const b = creature(2)
    const s = game([a, b])
    expect(breedReason(s, DEFS, undefined, b)).toBe('Pick two creatures')
    expect(breedReason(s, DEFS, a, a)).toBe('Pick two different creatures')
    s.creatures.push(creature(3, { species: 'beetle' }))
    expect(breedReason(s, DEFS, a, s.creatures[2])).toBe('Different species')
    expect(breedReason(s, DEFS, a, b)).toBe(`Needs ${DEFS.tuning.breeding.essenceCost} more essence`)
    s.essence = DEFS.tuning.breeding.essenceCost
    expect(breedReason(s, DEFS, a, b)).toBeNull()
    const cmd: Command = { type: 'breed', a: 1, b: 2 }
    expect(applyCommand(s, DEFS, cmd).result.ok).toBe(true)
    a.rig = 55
    expect(breedReason(s, DEFS, a, b)).toBe('Unrig the creature first')
    expect(applyCommand(s, DEFS, cmd).result).toMatchObject({ ok: false, reason: 'creature is rigged' })
    a.rig = null
    s.planets.ember.slots = 3
    expect(breedReason(s, DEFS, a, b)).toBe('No free pen slot')
    const sim = applyCommand(s, DEFS, cmd).result
    expect(sim.ok ? '' : reasonText(sim.reason, DEFS)).toBe('No free pen slot')
  })
})

describe('rigReason matches the sim', () => {
  it('needs a harness, a deposit for harvesters and a plain tile for processors', () => {
    const mole = creature(1)
    const beetle = creature(2, { species: 'beetle' })
    const s = game([mole, beetle])
    s.planets.ember.stock.ore = 100
    s.planets.ember.stock.coal = 100
    const dep = s.planets.ember.deposits.find((d) => d.item === 'coal')
    if (dep === undefined) throw new Error('no coal deposit')
    const onDeposit = harnessAt(s, dep.x, dep.y)
    let plainX = 0
    let plainY = 0
    search: for (let y = 0; y < s.planets.ember.size.height; y += 1) {
      for (let x = 0; x < s.planets.ember.size.width; x += 1) {
        if (s.planets.ember.tiles[y * s.planets.ember.size.width + x] === null && !s.planets.ember.deposits.some((d) => d.x === x && d.y === y)) {
          plainX = x
          plainY = y
          break search
        }
      }
    }
    const plain = harnessAt(s, plainX, plainY)
    expect(rigReason(s, DEFS, mole, undefined)).toBe('Select an empty harness on the grid')
    expect(rigReason(s, DEFS, mole, onDeposit)).toBeNull()
    expect(rigReason(s, DEFS, mole, plain)).toBe('A harvester needs a deposit')
    expect(rigReason(s, DEFS, beetle, onDeposit)).toBe('Processors cannot work a deposit')
    expect(rigReason(s, DEFS, beetle, plain)).toBeNull()
    expect(rigCandidates(s, DEFS, 'ember', plain).map((c) => c.id)).toEqual([2])
    expect(rigCandidates(s, DEFS, 'ember', onDeposit).map((c) => c.id)).toEqual([1])
    // The sim agrees on the accepted pairs.
    expect(applyCommand(s, DEFS, { type: 'rig', creatureId: 1, x: onDeposit.x, y: onDeposit.y }).result.ok).toBe(true)
    expect(applyCommand(s, DEFS, { type: 'rig', creatureId: 2, x: plain.x, y: plain.y }).result.ok).toBe(true)
  })
})

describe('retire and recipes', () => {
  it('shows the essence the sim would pay', () => {
    const c = creature(1, { speed: 6, yield: 4, appetite: 3 })
    expect(retireEssence(c, DEFS)).toBe(6 + 4 + (11 - 3))
  })
  it('lists the recipes of a species', () => {
    const s = createGame(DEFS, 'recipes')
    expect(recipeChoices(s, DEFS, creature(1, { species: 'beetle' }))).toEqual(['smelt', 'render', 'stamp'])
    expect(recipeChoices(s, DEFS, creature(1))).toEqual([])
  })
})

describe('lostBatch', () => {
  const beetle = creature(1, { species: 'beetle' })
  const harness = (recipe: string | null, progress: number) =>
    ({ kind: 'harness', id: 1, x: 0, y: 0, dir: 1, status: 'ok', tier: 1, creatureId: 1, recipe, input: {}, output: [], progress, rr: 0, side2: false }) as const
  it('names what a running cycle has taken', () => {
    expect(lostBatch(DEFS, beetle, harness('cast', 5) as never)).toBe('1 seal, 1 resin and 30 coal')
  })
  it('is null between cycles and without a recipe', () => {
    expect(lostBatch(DEFS, beetle, harness('cast', 0) as never)).toBeNull()
    expect(lostBatch(DEFS, beetle, harness(null, 5) as never)).toBeNull()
  })
})

describe('penDropRates', () => {
  it('adds up what idle harvesters drop, and nothing for rigged ones or processors', () => {
    const s = createGame(DEFS, 'drops')
    const mole: Creature = { id: 900, species: 'mole', planet: 'ember', speed: 2, yield: 2, appetite: 5, feed: 0, rig: null, dropProgress: 0, dropIndex: 0 }
    s.creatures = [mole, { ...mole, id: 901 }, { ...mole, id: 902, rig: 5 }, { ...mole, id: 903, species: 'beetle' }]
    expect(penDropRates(s, DEFS, 'ember')).toEqual([
      { item: 'coal', perMinute: 3 },
      { item: 'ore', perMinute: 3 },
    ])
    expect(penDropRates(s, DEFS, 'mire')).toEqual([])
  })
})

describe('trap Inspector and summary text', () => {
  it('nextCatchText follows the status', () => {
    const s = game()
    const trap = s.planets.ember.buildings[0] as Trap
    expect(nextCatchText(trapView(s, DEFS, 'ember', trap, 0))).toBe('No bait set')
    trap.bait = 'coal'
    expect(nextCatchText(trapView(s, DEFS, 'ember', trap, 0))).toBe('Waiting for bait')
    trap.armed = true
    trap.progress = 0
    expect(nextCatchText(trapView(s, DEFS, 'ember', trap, 0))).toBe(secondsText(DEFS.tuning.trap.catchTicks / 10))
  })

  it('baitOptions lists the planet bait with the species it catches', () => {
    const opts = baitOptions(DEFS, 'ember')
    expect(opts.map((o) => o.item)).toContain('coal')
    expect(opts.find((o) => o.item === 'coal')?.label).toBe('Coal (catches Cinder mole)')
    expect(opts.map((o) => o.item)).not.toContain('spores')
  })
})
