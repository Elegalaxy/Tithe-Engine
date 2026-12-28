// Pure view helpers for the creature UI (plan Step 19): hunger and feed meter, pen slots and
// trough, trap rows, eggs, breeding and rigging reasons, retire essence. No React, no DOM.
// Reasons mirror the sim's own checks (commands.ts) so a button can be disabled with its reason
// visible; whatever slips through is still shown from the command result (`result.reason`).

import { FEED_UNITS_PER_ITEM, TICKS_PER_SECOND } from '../sim/constants.ts'
import { essenceOf, hungerState } from '../sim/creatures.ts'
import type { HungerState } from '../sim/creatures.ts'
import { depositAt } from '../sim/grid.ts'
import { activeRecipe, unlockedRecipes } from '../sim/harness.ts'
import { freeSlots, populationOf, troughItem } from '../sim/pen.ts'
import { baitItems, baitSpecies, trapStatus } from '../sim/traps.ts'
import type { TrapStatus } from '../sim/traps.ts'
import type { Building, Creature, Defs, Egg, GameState, ItemId, PlanetId, Trap } from '../sim/types.ts'
import { SHAPES } from './art/shapes.ts'
import type { IconName } from './art/shapes.ts'
import { FEED_SEGMENTS, feedSegments } from './canvas/visual.ts'

/** The sim pays slot purchases in ingots (commands.ts buySlots). */
const SLOT_ITEM: ItemId = 'ingot'

type Tone = 'good' | 'warn' | 'muted'

// ---------------------------------------------------------------- hunger

export type HungerView = {
  state: HungerState
  /** Lit meter segments, 0..FEED_SEGMENTS (any food at all lights one). */
  segments: number
  total: number
  word: 'Well-fed' | 'Hungry' | 'Dormant'
  icon: IconName
  tone: Tone
}

export function hungerView(feed: number, defs: Defs): HungerView {
  const state = hungerState(feed, defs)
  const segments = feedSegments(feed, defs)
  switch (state) {
    case 'wellFed':
      return { state, segments, total: FEED_SEGMENTS, word: 'Well-fed', icon: 'wellFed', tone: 'good' }
    case 'hungry':
      return { state, segments, total: FEED_SEGMENTS, word: 'Hungry', icon: 'hungry', tone: 'warn' }
    case 'dormant':
      return { state, segments, total: FEED_SEGMENTS, word: 'Dormant', icon: 'dormant', tone: 'warn' }
  }
}

/** Whole diet items the creature would take to fill its meter (ceil of the gap), 0 when full. */
export function topUpItems(feed: number, defs: Defs): number {
  const gap = defs.tuning.hunger.feedMaxUnits - feed
  return gap <= 0 ? 0 : Math.ceil(gap / FEED_UNITS_PER_ITEM)
}

/** Why Top up is unavailable for this creature, or null. */
export function topUpReason(state: GameState, defs: Defs, c: Creature): string | null {
  if (c.feed >= defs.tuning.hunger.feedMaxUnits) return 'Meter is full'
  const diet = defs.species[c.species]?.diet
  if (diet === undefined) return 'Unknown species'
  if ((state.planets[c.planet].stock[diet] ?? 0) <= 0) return `No ${itemName(defs, diet)} in stock`
  return null
}

/**
 * The batch a processor has already taken for its running cycle, as "30 coal, 1 seal and 1 resin". Changing the
 * recipe or unrigging throws it away. Null when nothing would be lost.
 */
export function lostBatch(defs: Defs, creature: Creature, b: Extract<Building, { kind: 'harness' }>): string | null {
  const species = defs.species[creature.species]
  if (species === undefined || b.progress <= 0) return null
  const parts = Object.entries(activeRecipe(defs, species, b)?.inputs ?? {}).map(([item, qty]) => `${qty} ${itemName(defs, item)}`)
  if (parts.length === 0) return null
  const last = parts.pop()
  return parts.length === 0 ? (last ?? null) : `${parts.join(', ')} and ${last}`
}

export function itemName(defs: Defs, id: ItemId): string {
  return defs.items[id]?.name.toLowerCase() ?? id
}

/** Species glyph; unknown species fall back to the harness icon. */
export function speciesIcon(id: string): IconName {
  return id in SHAPES ? (id as IconName) : 'harness'
}

export function speciesName(defs: Defs, id: string): string {
  return defs.species[id]?.name ?? id
}

/** Traits as pips: `value` of `max` lit, for the 1-10 trait rows. */
export function pipRow(value: number, max: number): boolean[] {
  return Array.from({ length: max }, (_, i) => i < value)
}

/** Most segments a harness buffer meter draws; bigger buffers fill them proportionally. */
export const MAX_BUFFER_PIPS = 12

/** Buffer meter segments. Past the cap, any held item lights one and only a full buffer lights all. */
export function bufferPips(have: number, max: number): boolean[] {
  const held = Math.min(Math.max(have, 0), max)
  if (max <= MAX_BUFFER_PIPS) return pipRow(held, max)
  const filled = held === 0 ? 0 : Math.max(1, Math.floor((held * MAX_BUFFER_PIPS) / max))
  return pipRow(filled, MAX_BUFFER_PIPS)
}

// ---------------------------------------------------------------- pen: slots and trough

export type SlotsView = {
  /** Creatures actually in the pen; rigged creatures and eggs still use slots. */
  penned: number
  used: number
  total: number
  free: number
  /** Next purchase, or null when every upgrade is bought. */
  next: { amount: number; cost: number; item: ItemId } | null
  /** Why Buy slots is unavailable, or null. */
  reason: string | null
}

export function slotsView(state: GameState, defs: Defs, planet: PlanetId): SlotsView {
  const p = state.planets[planet]
  const pen = defs.tuning.pen
  const used = populationOf(state, planet)
  const base = { penned: pennedOf(state, planet).length, used, total: p.slots, free: freeSlots(state, planet) }
  if (p.slotBuys >= pen.slotBuyCosts.length) return { ...base, next: null, reason: 'All slot upgrades bought' }
  const cost = pen.slotBuyCosts[p.slotBuys]
  const have = p.stock[SLOT_ITEM] ?? 0
  const reason = have >= cost ? null : `Needs ${cost - have} more ${itemName(defs, SLOT_ITEM)}`
  return { ...base, next: { amount: pen.slotBuyAmount, cost, item: SLOT_ITEM }, reason }
}

export type TroughView = { have: number; cap: number; item: ItemId | null }

export type DropRate = { item: ItemId; perMinute: number }

/** What the planet's penned harvesters add to stock per minute (they drop even when hungry). */
export function penDropRates(state: GameState, defs: Defs, planet: PlanetId): DropRate[] {
  const perCreature = (60 * TICKS_PER_SECOND) / defs.tuning.pen.penDropTicks
  const rates = new Map<ItemId, number>()
  for (const c of state.creatures) {
    const sp = defs.species[c.species]
    if (c.planet !== planet || c.rig !== null || sp === undefined || sp.role !== 'harvester') continue
    for (const item of sp.penDrops) rates.set(item, (rates.get(item) ?? 0) + perCreature / sp.penDrops.length)
  }
  return defs.itemOrder.filter((item) => rates.has(item)).map((item) => ({ item, perMinute: rates.get(item) ?? 0 }))
}

export function troughView(state: GameState, defs: Defs, planet: PlanetId): TroughView {
  return { have: state.planets[planet].trough, cap: defs.tuning.pen.troughCap, item: troughItem(planet, defs) }
}

// ---------------------------------------------------------------- traps

export type TrapView = {
  index: number
  status: TrapStatus
  icon: IconName
  tone: Tone
  /** Short status word shown in the chip. */
  word: string
  /** One line explaining what the trap waits for (also the reason when stuck). */
  note: string
  /** 0..1 catch progress while armed or holding a catch. */
  progress: number
  /** Whole seconds until the catch, or null when not counting. */
  secondsLeft: number | null
  /** Species the current bait catches, if any. */
  catches: string | null
}

export function trapView(state: GameState, defs: Defs, planet: PlanetId, trap: Trap, index: number): TrapView {
  const status = trapStatus(state, defs, planet, trap)
  const cfg = defs.tuning.trap
  const catches = trap.bait === null ? null : baitSpecies(planet, trap.bait, defs)
  const catchesName = catches === null ? null : speciesName(defs, catches)
  const base = { index, status, catches: catchesName }
  switch (status) {
    case 'idle':
      return { ...base, icon: 'empty', tone: 'muted', word: 'No bait', note: 'Pick a bait to start catching.', progress: 0, secondsLeft: null }
    case 'waitingBait': {
      const bait = trap.bait ?? ''
      const missing = Math.max(0, cfg.baitCost - trap.buffer)
      // Loaded but not ticked yet (a paused game): not short of bait.
      if (missing === 0) return { ...base, icon: 'clock', tone: 'muted', word: 'Ready', note: 'Arms when the game runs.', progress: 0, secondsLeft: null }
      return {
        ...base,
        icon: 'clock',
        tone: 'warn',
        word: 'Needs bait',
        note: `Needs ${missing} more ${itemName(defs, bait)} loaded.`,
        progress: 0,
        secondsLeft: null,
      }
    }
    case 'penFull':
      return { ...base, icon: 'warning', tone: 'warn', word: 'Pen full', note: 'The catch is held until a slot is free.', progress: 1, secondsLeft: 0 }
    case 'armed': {
      const progress = Math.min(1, trap.progress / cfg.catchTicks)
      const secondsLeft = Math.max(0, Math.ceil((cfg.catchTicks - trap.progress) / TICKS_PER_SECOND))
      return { ...base, icon: 'trap', tone: 'good', word: 'Armed', note: 'Waiting for a catch.', progress, secondsLeft }
    }
  }
}

/** Text for the "Next catch" row: a countdown while armed, otherwise what the trap waits for. */
export function nextCatchText(v: TrapView): string {
  switch (v.status) {
    case 'armed':
      return secondsText(v.secondsLeft ?? 0)
    case 'penFull':
      return 'Held: pen full'
    case 'waitingBait':
      return v.word === 'Ready' ? 'Starts when running' : 'Waiting for bait'
    case 'idle':
      return 'No bait set'
  }
}

/** Bait select options for a trap: the planet's bait items, each with the species it catches. */
export function baitOptions(defs: Defs, planet: PlanetId): { item: ItemId; label: string }[] {
  return baitItems(planet, defs).map((item) => {
    const sp = baitSpecies(planet, item, defs)
    const name = defs.items[item]?.name ?? item
    return { item, label: sp === null ? name : `${name} (catches ${speciesName(defs, sp)})` }
  })
}

// ---------------------------------------------------------------- eggs

export type EggView = { id: number; species: string; progress: number; secondsLeft: number; traits: Egg['traits'] }

export function eggView(state: GameState, defs: Defs, egg: Egg): EggView {
  const total = defs.tuning.breeding.incubationTicks
  const left = Math.max(0, egg.hatchTick - state.tick)
  return {
    id: egg.id,
    species: speciesName(defs, egg.species),
    progress: Math.max(0, Math.min(1, 1 - left / total)),
    secondsLeft: Math.ceil(left / TICKS_PER_SECOND),
    traits: egg.traits,
  }
}

/** m:ss for a second count (countdowns). */
export function secondsText(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

// ---------------------------------------------------------------- creatures: lists, breed, rig, retire

/** Penned creatures of a planet, in id order. */
export function pennedOf(state: GameState, planet: PlanetId): Creature[] {
  return state.creatures.filter((c) => c.planet === planet && c.rig === null)
}

/** Creatures of a planet (penned and rigged), in id order. */
export function creaturesOf(state: GameState, planet: PlanetId): Creature[] {
  return state.creatures.filter((c) => c.planet === planet)
}

/** Essence gained by retiring the creature (speed + yield + (11 - appetite)). */
export function retireEssence(c: Creature, defs: Defs): number {
  return essenceOf(c, defs)
}

/** Why parents `a` and `b` cannot breed right now, or null. Same checks and order as the sim. */
export function breedReason(state: GameState, defs: Defs, a: Creature | undefined, b: Creature | undefined): string | null {
  if (a === undefined || b === undefined) return 'Pick two creatures'
  if (a.id === b.id) return 'Pick two different creatures'
  if (a.species !== b.species) return 'Different species'
  if (a.planet !== b.planet) return 'Different planets'
  if (a.rig !== null || b.rig !== null) return 'Unrig the creature first'
  const cost = defs.tuning.breeding.essenceCost
  if (state.essence < cost) return `Needs ${cost - state.essence} more essence`
  if (freeSlots(state, a.planet) === 0) return 'No free pen slot'
  return null
}

/** Why `creature` cannot be rigged into `harness` (null harness = none picked), or null. */
export function rigReason(state: GameState, defs: Defs, creature: Creature, harness: Building | undefined): string | null {
  if (creature.rig !== null) return 'Already rigged'
  if (harness === undefined || harness.kind !== 'harness') return 'Select an empty harness on the grid'
  if (harness.creatureId !== null) return 'That harness is occupied'
  const species = defs.species[creature.species]
  if (species === undefined) return 'Unknown species'
  const deposit = depositAt(state.planets[creature.planet], harness.x, harness.y)
  if (species.role === 'processor') return deposit === null ? null : 'Processors cannot work a deposit'
  if (deposit === null) return 'A harvester needs a deposit'
  if (!species.penDrops.includes(deposit)) return `${species.name} cannot work ${itemName(defs, deposit)}`
  return null
}

/** Penned creatures that could go into this empty harness, with no reason (the Inspector list). */
export function rigCandidates(state: GameState, defs: Defs, planet: PlanetId, harness: Building): Creature[] {
  return pennedOf(state, planet).filter((c) => rigReason(state, defs, c, harness) === null)
}

/** The unlocked recipe ids a rigged creature's harness can be set to (empty for a harvester). */
export function recipeChoices(state: GameState, defs: Defs, creature: Creature): string[] {
  return unlockedRecipes(state, defs, creature.species)
}
