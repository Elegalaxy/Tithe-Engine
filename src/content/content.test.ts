// Content sanity (plan Step 2): references resolve, the seal is reachable, costs are positive integers.

import { describe, expect, it } from 'vitest'
import type { Defs, ItemId } from '../sim/types.ts'
import { DEFS } from './index.ts'

const positiveInt = (n: number): boolean => Number.isInteger(n) && n > 0

function allCosts(defs: Defs): Record<string, number>[] {
  const t = defs.tuning
  return [
    t.harness.buildCost.ember,
    t.harness.buildCost.mire,
    ...t.harness.upgrades.map((u) => u.cost),
    t.trap.extraTrapCost,
    t.ship.repairCost,
    t.ship.defaultManifest.ember,
    t.ship.defaultManifest.mire,
    defs.planets.ember.startStock,
    ...Object.values(defs.recipes).map((r) => r.inputs),
  ]
}

describe('content', () => {
  it('item order lists every item once', () => {
    expect([...DEFS.itemOrder].sort()).toEqual(Object.keys(DEFS.items).sort())
    expect(DEFS.itemOrder).toEqual(['coal', 'ore', 'spores', 'salt', 'ingot', 'cloth', 'resin', 'shroud', 'fuel', 'seal', 'censer', 'reliquary'])
  })

  it('every recipe input and output is an item', () => {
    for (const recipe of Object.values(DEFS.recipes)) {
      for (const item of Object.keys(recipe.inputs)) expect(DEFS.items[item], `${recipe.id} input ${item}`).toBeDefined()
      expect(DEFS.items[recipe.output], `${recipe.id} output`).toBeDefined()
    }
  })

  it('every species diet, bait, pen drop and recipe exists', () => {
    for (const s of Object.values(DEFS.species)) {
      expect(DEFS.items[s.diet], `${s.id} diet`).toBeDefined()
      expect(DEFS.items[s.bait], `${s.id} bait`).toBeDefined()
      for (const item of s.penDrops) expect(DEFS.items[item], `${s.id} penDrop`).toBeDefined()
      for (const r of s.recipes) expect(DEFS.recipes[r], `${s.id} recipe ${r}`).toBeDefined()
    }
  })

  it('deposits, start stock, costs and tiers reference real items', () => {
    for (const p of Object.values(DEFS.planets)) {
      for (const d of p.deposits) expect(DEFS.items[d.item]).toBeDefined()
      for (const item of Object.keys(p.startStock)) expect(DEFS.items[item]).toBeDefined()
    }
    for (const cost of allCosts(DEFS)) for (const item of Object.keys(cost)) expect(DEFS.items[item]).toBeDefined()
    for (const tier of DEFS.tuning.tiers) expect(DEFS.items[tier.good]).toBeDefined()
    expect(DEFS.items[DEFS.tuning.ship.fuelItem]).toBeDefined()
    for (const item of Object.keys(DEFS.tuning.trap.extraTrapCost)) expect(DEFS.items[item]).toBeDefined()
  })

  it('the seal and the censer are reachable from deposits through the recipes', () => {
    const have = new Set<ItemId>()
    for (const p of Object.values(DEFS.planets)) for (const d of p.deposits) have.add(d.item)
    let changed = true
    while (changed) {
      changed = false
      for (const r of Object.values(DEFS.recipes)) {
        if (have.has(r.output)) continue
        if (Object.keys(r.inputs).every((i) => have.has(i))) {
          have.add(r.output)
          changed = true
        }
      }
    }
    expect(have.has('seal')).toBe(true)
    expect(have.has('censer')).toBe(true)
    expect(have.has(DEFS.tuning.ship.fuelItem)).toBe(true)
  })

  it('every recipe is runnable by some species', () => {
    const runnable = new Set(Object.values(DEFS.species).flatMap((s) => s.recipes))
    for (const id of Object.keys(DEFS.recipes)) expect(runnable.has(id), id).toBe(true)
  })

  it('costs and quantities are positive integers', () => {
    for (const cost of allCosts(DEFS)) {
      for (const [item, qty] of Object.entries(cost)) expect(positiveInt(qty), `${item}=${qty}`).toBe(true)
    }
    const t = DEFS.tuning
    const numbers = [
      DEFS.harvestTicks,
      ...Object.values(DEFS.recipes).map((r) => r.baseTicks),
      ...t.pen.slotBuyCosts,
      ...t.harness.upgrades.map((u) => u.essence),
      t.trap.baitCost,
      t.breeding.essenceCost,
      t.ship.capacity,
      t.ship.fuelPerTrip,
      ...t.tiers.map((x) => x.needed),
    ]
    for (const n of numbers) expect(positiveInt(n), String(n)).toBe(true)
  })

  it('trapTiles match freeTraps and sit on open, in-bounds, distinct tiles', () => {
    for (const def of Object.values(DEFS.planets)) {
      const tiles = def.trapTiles ?? []
      expect(tiles.length).toBe(def.freeTraps)
      expect(new Set(tiles.map((t) => `${t.x},${t.y}`)).size).toBe(tiles.length)
      for (const t of tiles) {
        expect(t.x).toBeGreaterThanOrEqual(0)
        expect(t.x).toBeLessThan(def.width)
        expect(t.y).toBeGreaterThanOrEqual(0)
        expect(t.y).toBeLessThan(def.height)
        expect(def.deposits.some((d) => d.x === t.x && d.y === t.y)).toBe(false)
      }
    }
  })
})
