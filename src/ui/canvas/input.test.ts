import { describe, expect, it } from 'vitest'
import { DEFS } from '../../content/index.ts'
import { createGame } from '../../sim/game.ts'
import type { GameState } from '../../sim/types.ts'
import { createUiStore } from '../uiState.ts'
import type { UiState } from '../uiState.ts'
import { applyCommand } from '../../sim/commands.ts'
import { newGameState } from '../store.ts'
import { computeOverlay, costText, cursorAnnouncement, lPath, planBeltDrag, tileAt, tileInfo } from './input.ts'

const game = (): GameState => createGame(DEFS, 'input-test')
const uiWith = (patch: Partial<UiState>): UiState => ({ ...createUiStore().get(), ...patch })

describe('tileAt', () => {
  it('maps pixels to tiles and rejects outside points', () => {
    expect(tileAt(0, 0, 32, 12, 8)).toEqual({ x: 0, y: 0 })
    expect(tileAt(33, 65, 32, 12, 8)).toEqual({ x: 1, y: 2 })
    expect(tileAt(12 * 32, 0, 32, 12, 8)).toBeNull()
    expect(tileAt(-1, 5, 32, 12, 8)).toBeNull()
    expect(tileAt(5, 5, 0, 12, 8)).toBeNull()
    expect(tileAt(Number.NaN, 5, 32, 12, 8)).toBeNull()
  })
})

describe('lPath', () => {
  it('goes horizontal first then vertical, in both directions', () => {
    expect(lPath({ x: 1, y: 1 }, { x: 3, y: 2 })).toEqual([
      { x: 1, y: 1 },
      { x: 2, y: 1 },
      { x: 3, y: 1 },
      { x: 3, y: 2 },
    ])
    expect(lPath({ x: 3, y: 3 }, { x: 3, y: 1 })).toEqual([
      { x: 3, y: 3 },
      { x: 3, y: 2 },
      { x: 3, y: 1 },
    ])
    expect(lPath({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual([{ x: 2, y: 2 }])
  })
})

describe('planBeltDrag', () => {
  it('faces each belt at the next, keeps the last facing, and is free', () => {
    const plan = planBeltDrag(game(), DEFS, 'ember', { x: 3, y: 3 }, { x: 5, y: 4 }, 1)
    expect(plan.reason).toBeNull()
    expect(plan.path.map((p) => p.dir)).toEqual([1, 1, 2, 2])
    expect(plan.place).toHaveLength(4)
    expect(costText(DEFS, plan.cost)).toBe('Free')
  })

  it('uses the fallback facing for a single tile', () => {
    const plan = planBeltDrag(game(), DEFS, 'ember', { x: 3, y: 3 }, { x: 3, y: 3 }, 3)
    expect(plan.path).toEqual([{ x: 3, y: 3, dir: 3, skipped: false }])
  })

  it('skips occupied tiles and rejects the whole drag over a deposit', () => {
    // A belt already facing the drag's way is left alone, never tunnelled under.
    const s = applyCommand(game(), DEFS, { type: 'place', planet: 'ember', kind: 'belt', x: 4, y: 3, dir: 1 }).state
    const skipped = planBeltDrag(s, DEFS, 'ember', { x: 3, y: 3 }, { x: 5, y: 3 }, 1)
    expect(skipped.skipped).toEqual([{ x: 4, y: 3 }])
    expect(skipped.place).toHaveLength(2)
    const dep = planBeltDrag(game(), DEFS, 'ember', { x: 1, y: 0 }, { x: 1, y: 2 }, 2)
    expect(dep.reason).toBe('deposit accepts only harness')
  })

  it('reports occupied when nothing can be placed', () => {
    const s = game()
    s.planets.ember.tiles[3 * 12 + 3] = 99
    expect(planBeltDrag(s, DEFS, 'ember', { x: 3, y: 3 }, { x: 3, y: 3 }, 1).reason).toBe('occupied')
  })

  it('leaves a node through an output port and faces the first belt that way', () => {
    let s = game()
    s = applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind: 'splitter', x: 5, y: 5, dir: 1 }).state
    const side = planBeltDrag(s, DEFS, 'ember', { x: 5, y: 5 }, { x: 7, y: 6 }, 3)
    expect(side.reason).toBeNull()
    expect(side.path.map((q) => `${q.x},${q.y}`)).toEqual(['5,5', '5,6', '6,6', '7,6'])
    expect(side.place.map((c) => `${c.x},${c.y},${c.dir}`)).toEqual(['5,6,1', '6,6,1', '7,6,1'])
    const left = planBeltDrag(s, DEFS, 'ember', { x: 5, y: 5 }, { x: 5, y: 3 }, 3)
    expect(left.place.map((c) => `${c.x},${c.y},${c.dir}`)).toEqual(['5,4,0', '5,3,0'])
    s = applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind: 'harness', x: 8, y: 5, dir: 1 }).state
    const front = planBeltDrag(s, DEFS, 'ember', { x: 8, y: 5 }, { x: 10, y: 5 }, 3)
    expect(front.place.map((c) => `${c.x},${c.y},${c.dir}`)).toEqual(['9,5,1', '10,5,1'])
  })
})

describe('planBeltDrag offers a Burrow at an obstacle', () => {
  type Put = [kind: 'belt' | 'splitter' | 'merger' | 'filter' | 'intake' | 'burrow' | 'burrowExit', x: number, y: number, dir: 0 | 1 | 2 | 3]
  /** An empty Ember grid (no buildings, no deposits) with the given pieces. */
  const grid = (...puts: Put[]): GameState => {
    let s = game()
    const p = s.planets.ember
    p.tiles.fill(null)
    p.buildings = []
    p.deposits = []
    for (const [kind, x, y, dir] of puts) {
      const out = applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind, x, y, dir })
      expect(out.result.ok).toBe(true)
      s = out.state
    }
    return s
  }
  const drag = (s: GameState, fromX: number, toX: number, y = 3, toY = y) =>
    planBeltDrag(s, DEFS, 'ember', { x: fromX, y }, { x: toX, y: toY }, 1)
  const kinds = (plan: ReturnType<typeof drag>) => plan.place.map((c) => `${c.kind}@${c.x}`)
  const max = DEFS.tuning.logistics.burrowMaxHidden

  it('goes under a building or a crossing belt, both ends facing along the drag', () => {
    for (const obstacle of [['intake', 4, 3, 1], ['belt', 4, 3, 2], ['splitter', 4, 3, 0]] as Put[]) {
      const plan = drag(grid(obstacle), 2, 6)
      expect(plan.reason).toBeNull()
      expect(kinds(plan)).toEqual(['belt@2', 'burrow@3', 'burrowExit@5', 'belt@6'])
      expect(plan.place.every((c) => c.dir === 1)).toBe(true)
      expect(plan.skipped).toEqual([])
      expect(plan.hops).toEqual([{ from: { x: 3, y: 3 }, to: { x: 5, y: 3 }, hidden: 1 }])
    }
  })

  it('goes under a deposit instead of rejecting the drag', () => {
    const s = grid()
    s.planets.ember.deposits = [{ x: 4, y: 3, item: 'coal' }]
    const plan = drag(s, 2, 6)
    expect(plan.reason).toBeNull()
    expect(plan.hops).toHaveLength(1)
  })

  it('leaves a piece that already faces the drag, as before', () => {
    for (const kind of ['belt', 'splitter', 'merger', 'filter'] as const) {
      const plan = drag(grid([kind, 4, 3, 1]), 2, 6)
      expect(plan.hops).toEqual([])
      expect(plan.skipped).toEqual([{ x: 4, y: 3 }])
      expect(plan.place).toHaveLength(4)
    }
  })

  it('takes a gap of the longest length but not one longer', () => {
    const wall = (n: number) => grid(...Array.from({ length: n }, (_, i): Put => ['intake', 3 + i, 3, 1]))
    expect(drag(wall(max), 2, 3 + max).hops[0]?.hidden).toBe(max)
    const long = drag(wall(max + 1), 2, 4 + max)
    expect(long.hops).toEqual([])
    expect(long.skipped).toHaveLength(max + 1)
  })

  it('offers nothing for an obstacle at the start, the end or the corner', () => {
    expect(drag(grid(['intake', 2, 3, 1]), 2, 5).hops).toEqual([])
    expect(drag(grid(['intake', 5, 3, 1]), 2, 5).hops).toEqual([])
    expect(drag(grid(['intake', 5, 3, 1]), 2, 5, 3, 6).hops).toEqual([])
    // Obstacle next to the corner: the exit would have to be the corner tile.
    expect(drag(grid(['intake', 4, 3, 1]), 2, 5, 3, 6).hops).toEqual([])
    // Further back there is room on the straight segment.
    expect(drag(grid(['intake', 3, 3, 1]), 2, 5, 3, 6).hops).toHaveLength(1)
  })

  it('hops on the vertical segment too', () => {
    const plan = drag(grid(['intake', 4, 5, 1]), 2, 4, 3, 7)
    expect(plan.hops).toEqual([{ from: { x: 4, y: 4 }, to: { x: 4, y: 6 }, hidden: 1 }])
    expect(plan.place.filter((c) => c.kind !== 'belt').map((c) => c.dir)).toEqual([2, 2])
  })

  it('gives each obstacle its own pair when two free tiles separate them', () => {
    const plan = drag(grid(['intake', 3, 3, 1], ['intake', 6, 3, 1]), 2, 8)
    expect(kinds(plan)).toEqual(['burrow@2', 'burrowExit@4', 'burrow@5', 'burrowExit@7', 'belt@8'])
  })

  it('uses one tunnel under two obstacles with a single free tile between them', () => {
    const plan = drag(grid(['intake', 3, 3, 1], ['intake', 5, 3, 1]), 2, 7)
    expect(kinds(plan)).toEqual(['burrow@2', 'burrowExit@6', 'belt@7'])
    expect(plan.hops[0].hidden).toBe(3)
    expect(plan.skipped).toEqual([])
  })

  it('hops only the first when one tunnel would be too long', () => {
    const s = grid(['intake', 3, 3, 1], ['intake', 4, 3, 1], ['intake', 6, 3, 1], ['intake', 7, 3, 1])
    const plan = drag(s, 2, 9)
    expect(plan.hops).toEqual([{ from: { x: 2, y: 3 }, to: { x: 5, y: 3 }, hidden: 2 }])
    expect(plan.skipped).toEqual([{ x: 6, y: 3 }, { x: 7, y: 3 }])
  })

  it('offers nothing when an existing end would take or lose a partner', () => {
    // An exit facing the same way inside the gap would take the new mouth.
    expect(drag(grid(['burrowExit', 4, 3, 1]), 2, 6).hops).toEqual([])
    // A mouth beyond the ends is looking back past nothing: its pair must stay whole.
    const around = grid(['burrow', 1, 3, 1], ['burrowExit', 6, 3, 1], ['intake', 3, 3, 1])
    expect(drag(around, 2, 4).hops).toEqual([])
    // A lone exit ahead does not stop the offer: the new exit is nearer to the new mouth.
    expect(drag(grid(['intake', 3, 3, 1], ['burrowExit', 7, 3, 1]), 2, 4).hops).toHaveLength(1)
    // Ends facing another way are passed over.
    expect(drag(grid(['burrowExit', 4, 3, 2]), 2, 6).hops).toHaveLength(1)
  })

  it('previews the ends, the tunnel line and a label that names the Burrow', () => {
    const s = grid(['intake', 4, 3, 1])
    const o = computeOverlay(s, DEFS, uiWith({ tool: 'belt', cursor: { x: 6, y: 3 }, drag: { from: { x: 2, y: 3 } } }))
    expect(o.ghosts.map((g) => g.kind)).toEqual(['belt', 'burrow', 'burrowExit', 'belt'])
    expect(o.tunnels).toEqual([{ from: { x: 3, y: 3 }, to: { x: 5, y: 3 } }])
    expect(o.label?.text).toBe('✓ 2 belts + Burrow (1 tile under) · Free')
  })
})

describe('computeOverlay', () => {
  it('shows an ok ghost with the cost and a bad ghost with the reason text', () => {
    const s = game()
    const ok = computeOverlay(s, DEFS, uiWith({ tool: 'harness', cursor: { x: 5, y: 5 } }))
    expect(ok.ghosts[0].status).toBe('ok')
    expect(ok.label?.text).toBe('✓ 6 ore, 4 coal')
    const bad = computeOverlay(s, DEFS, uiWith({ tool: 'belt', cursor: { x: 1, y: 1 } }))
    expect(bad.ghosts[0].status).toBe('bad')
    expect(bad.label?.text).toBe('✕ Deposits take only a harness')
    s.planets.ember.stock.ore = 1
    const poor = computeOverlay(s, DEFS, uiWith({ tool: 'harness', cursor: { x: 5, y: 5 } }))
    expect(poor.label?.text).toBe('✕ Needs 5 more ore')
  })

  it('shows the drag preview, the key cursor and no ghost in select mode', () => {
    const s = game()
    const drag = computeOverlay(s, DEFS, uiWith({ tool: 'belt', cursor: { x: 5, y: 3 }, drag: { from: { x: 3, y: 3 } } }))
    expect(drag.ghosts).toHaveLength(3)
    expect(drag.label?.text).toBe('✓ 3 belts · Free')
    const sel = computeOverlay(s, DEFS, uiWith({ cursor: { x: 2, y: 2 }, cursorFromKeys: true }))
    expect(sel.ghosts).toHaveLength(0)
    expect(sel.keyCursor).toEqual({ x: 2, y: 2 })
  })

  it('names the tile under the cursor with an info label in select mode only', () => {
    const s = game()
    const seam = computeOverlay(s, DEFS, uiWith({ cursor: { x: 1, y: 1 } }))
    expect(seam.label).toEqual({ text: 'Coal seam: harness a Cinder mole here', ok: true, info: true, at: { x: 1, y: 1 } })
    expect(computeOverlay(s, DEFS, uiWith({ tool: 'belt', cursor: { x: 5, y: 5 } })).label?.info).toBeUndefined()
  })

  it('returns an empty overlay for a missing or out-of-bounds cursor', () => {
    expect(computeOverlay(game(), DEFS, uiWith({ tool: 'belt', cursor: null })).ghosts).toHaveLength(0)
    expect(computeOverlay(game(), DEFS, uiWith({ tool: 'belt', cursor: { x: 99, y: 0 } })).ghosts).toHaveLength(0)
  })
})

describe('tileInfo', () => {
  it('names deposits, open ground and buildings on each planet', () => {
    const s = game()
    expect(tileInfo(s, DEFS, 'ember', 1, 5)).toBe('Ore vein: harness a Cinder mole here')
    expect(tileInfo(s, DEFS, 'ember', 5, 5)).toBe('Open ground: belts, or a harness for a Furnace beetle')
    expect(tileInfo(s, DEFS, 'mire', 1, 1)).toBe('Spore bed: harness a Spore grub here')
    expect(tileInfo(s, DEFS, 'mire', 5, 5)).toBe('Open ground: belts, or a harness for a Spinner moth')
    expect(tileInfo(s, DEFS, 'ember', 99, 0)).toBeNull()
    const placed = applyCommand(s, DEFS, { type: 'place', planet: 'ember', kind: 'harness', x: 1, y: 2, dir: 1 }).state
    expect(tileInfo(placed, DEFS, 'ember', 1, 2)).toBe(`${DEFS.buildings.harness.name}, facing east, on a coal seam`)
  })

  it('names the recipe, facing and why a working line is waiting', () => {
    const s = newGameState(DEFS, 'ingotLine')
    expect(tileInfo(s, DEFS, 'ember', 5, 5)).toBe('Harness: Furnace beetle, Smelt, facing east. Smelt needs 2 ore.')
    expect(tileInfo(s, DEFS, 'ember', 1, 5)).toBe('Harness: Cinder mole, facing east, on an ore vein')
    const route = newGameState(DEFS, 'routingDemo')
    expect(tileInfo(route, DEFS, 'ember', 6, 3)).toBe('Filter, sends ore left, facing east')
    expect(tileInfo(route, DEFS, 'ember', 7, 3)).toBe('Splitter, facing east')
    const burrow = newGameState(DEFS, 'burrowDemo')
    expect(tileInfo(burrow, DEFS, 'ember', 4, 3)).toBe('Burrow, exit at 8, 3, facing east')
  })
})

describe('tileInfo for a trap', () => {
  const trapAt = (s: GameState) => s.planets.ember.buildings.find((b) => b.kind === 'trap' && b.x === 2 && b.y === 0)

  it('asks for a bait while none is set', () => {
    expect(tileInfo(game(), DEFS, 'ember', 2, 0)).toBe('Trap: No bait set. Select it and choose a bait.')
  })

  it('shows bait, buffer and status, then seconds to the next catch', () => {
    const s = game()
    const t = trapAt(s)
    if (t === undefined || t.kind !== 'trap') throw new Error('no trap')
    t.bait = 'coal'
    t.buffer = 2
    t.status = 'empty'
    expect(tileInfo(s, DEFS, 'ember', 2, 0)).toBe('Trap: Coal bait, 2/6 held. Needs 1 more bait loaded to arm.')
    t.armed = true
    t.buffer = 4
    t.progress = DEFS.tuning.trap.catchTicks - 421
    expect(tileInfo(s, DEFS, 'ember', 2, 0)).toBe('Trap: Coal bait, 4/6 held. Armed: catch in 43 s.')
  })

  it('says the pen is full when the catch is held', () => {
    const s = game()
    const t = trapAt(s)
    if (t === undefined || t.kind !== 'trap') throw new Error('no trap')
    t.bait = 'coal'
    t.armed = true
    t.progress = DEFS.tuning.trap.catchTicks
    s.planets.ember.slots = s.creatures.filter((c) => c.planet === 'ember').length
    expect(tileInfo(s, DEFS, 'ember', 2, 0)).toMatch(/Pen full/)
  })

  it('labels the ghost with the sim price: unaffordable third trap names the shortfall', () => {
    const s = game()
    const o = computeOverlay(s, DEFS, uiWith({ tool: 'trap', cursor: { x: 6, y: 3 } }))
    expect(o.label?.ok).toBe(false)
    expect(o.label?.text).toMatch(/Needs 5 more ingot/)
    s.planets.ember.stock.ingot = 5
    const o2 = computeOverlay(s, DEFS, uiWith({ tool: 'trap', cursor: { x: 6, y: 3 } }))
    expect(o2.label?.text).toBe('✓ 5 ingot')
    expect(o2.ghosts[0]).toMatchObject({ kind: 'trap', status: 'ok' })
  })
})

describe('cursorAnnouncement', () => {
  it('speaks the tile and its label for keyboard moves only', () => {
    const s = game()
    const at = { x: 1, y: 1 }
    expect(cursorAnnouncement(s, DEFS, uiWith({ cursor: at, cursorFromKeys: true }))).toBe('Tile 1, 1: Coal seam: harness a Cinder mole here')
    expect(cursorAnnouncement(s, DEFS, uiWith({ tool: 'belt', cursor: at, cursorFromKeys: true }))).toBe('Tile 1, 1: ✕ Deposits take only a harness')
    expect(cursorAnnouncement(s, DEFS, uiWith({ cursor: at }))).toBeNull()
    expect(cursorAnnouncement(s, DEFS, uiWith({}))).toBeNull()
  })
})
