// Save format (plan Step 16): the versioned envelope `{ version, savedAt, state }` as JSON text, a strict
// validator, and a storage wrapper. Pure apart from the Storage-like object the caller injects: no clock
// (the caller passes `savedAtMs`), no globals, no content imports (persist cannot see the Defs, so item,
// species and recipe ids are checked for shape only; the UI may check them against DEFS).
//
// `parseSave` never trusts its input and never throws. Order of checks: size cap, JSON syntax, hostile keys
// (`__proto__`, `constructor`, `prototype` anywhere, depth cap), envelope version (a future version gets its
// own reason; older versions go through `MIGRATIONS`), then every field of `GameState`: exact key sets,
// integer-ness, enums, array lengths (`tiles.length === width * height`), buildings in bounds and matching
// their tiles, creature <-> harness rig consistency, ids unique across buildings, creatures and eggs and
// below `nextId`, eggs hatching in the future, armed trap buildings holding bait, flow samples, rng streams.
// The validated object itself is returned, so key order (and with it `stateHash`) survives a round trip.

import { PLANET_IDS, RNG_STREAM_NAMES } from '../sim/types.ts'
import type { GameState } from '../sim/types.ts'

export const SAVE_KEY = 'tithe-engine.save.v1'
/** The raw text of a save that failed to load is kept here so it is not lost. */
export const CORRUPT_KEY = 'tithe-engine.save.v1.corrupt'
export const SAVE_VERSION = 6

export type ParseResult = { ok: true; state: GameState; savedAtMs: number } | { ok: false; reason: string }

/** Largest accepted save text (chars). A real save is well under 1 MB. */
export const MAX_SAVE_CHARS = 8_000_000
const MAX_SIDE = 64
const MAX_LIST = 100_000
const MAX_SMALL_LIST = 256
const MAX_ITEMS_PER_BUILDING = 64
const MAX_RECORD_KEYS = 64
const MAX_ID_LEN = 64
const MAX_DEPTH = 24
const MAX_TRAIT = 10
const MAX_NUM = Number.MAX_SAFE_INTEGER

const KINDS = ['belt', 'burrow', 'burrowExit', 'splitter', 'merger', 'filter', 'intake', 'altar', 'dispenser', 'harness', 'trap']
const STATUSES = ['ok', 'idle', 'blocked', 'dormant', 'noRecipe', 'empty']
const SHIP_AT = [...PLANET_IDS, 'toMire', 'toEmber', 'toRime']
const ROUTES = ['short', 'long']
const MAX_INTAKE_LIMIT = 9999
const HOSTILE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

type Obj = Record<string, unknown>

/** Thrown inside the validator only; `parseSave` turns it into a reason string. */
class Invalid extends Error {}

function bad(path: string, why: string): never {
  throw new Invalid(`${path}: ${why}`)
}

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function obj(v: unknown, path: string): Obj {
  if (!isObj(v)) bad(path, 'expected an object')
  return v
}

/** An object with exactly these keys (`opt` ones may be missing). */
function exact(v: unknown, path: string, req: readonly string[], opt: readonly string[] = []): Obj {
  const o = obj(v, path)
  for (const k of req) if (!Object.hasOwn(o, k)) bad(`${path}.${k}`, 'is missing')
  for (const k of Object.keys(o)) if (!req.includes(k) && !opt.includes(k)) bad(`${path}.${k}`, 'is not a known field')
  return o
}

function arr(v: unknown, path: string, max = MAX_LIST): unknown[] {
  if (!Array.isArray(v)) bad(path, 'expected an array')
  if (v.length > max) bad(path, `too many entries (${v.length})`)
  return v
}

function int(v: unknown, path: string, min = 0, max = MAX_NUM): number {
  if (typeof v !== 'number' || !Number.isSafeInteger(v)) bad(path, 'expected an integer')
  if (v < min) bad(path, `expected an integer >= ${min}`)
  if (v > max) bad(path, `expected an integer <= ${max}`)
  return v
}

function finite(v: unknown, path: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) bad(path, 'expected a finite number')
  return v
}

/** An id string (item, species, recipe): non-empty, short. */
function idStr(v: unknown, path: string): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > MAX_ID_LEN) bad(path, 'expected a short non-empty string')
  return v
}

function maybeId(v: unknown, path: string): void {
  if (v !== null) idStr(v, path)
}

function bool(v: unknown, path: string): boolean {
  if (typeof v !== 'boolean') bad(path, 'expected true or false')
  return v
}

function oneOf(v: unknown, path: string, allowed: readonly string[]): string {
  if (typeof v !== 'string' || !allowed.includes(v)) bad(path, `expected one of ${allowed.join(', ')}`)
  return v
}

/** A record of item id -> non-negative integer. */
function counts(v: unknown, path: string): void {
  const o = obj(v, path)
  const keys = Object.keys(o)
  if (keys.length > MAX_RECORD_KEYS) bad(path, 'too many entries')
  for (const k of keys) {
    idStr(k, `${path} key`)
    int(o[k], `${path}.${k}`)
  }
}

/** Rejects `__proto__`, `constructor` and `prototype` keys at any depth, and absurd nesting. */
function checkHostile(root: unknown): void {
  const stack: { v: unknown; depth: number }[] = [{ v: root, depth: 0 }]
  let visited = 0
  while (stack.length > 0) {
    const { v, depth } = stack.pop() as { v: unknown; depth: number }
    if (typeof v !== 'object' || v === null) continue
    visited += 1
    if (depth > MAX_DEPTH) bad('save', 'is nested too deeply')
    if (visited > 2_000_000) bad('save', 'has too many values')
    if (Array.isArray(v)) {
      for (const x of v) stack.push({ v: x, depth: depth + 1 })
      continue
    }
    for (const k of Object.keys(v)) {
      if (HOSTILE_KEYS.has(k)) bad('save', `contains the forbidden key "${k}"`)
      stack.push({ v: (v as Obj)[k], depth: depth + 1 })
    }
  }
}

// ---------------------------------------------------------------- pieces

type Ctx = { nextId: number }

function item(v: unknown, path: string, ctx: Ctx): void {
  const o = exact(v, path, ['id', 'type'], ['made'])
  int(o.id, `${path}.id`, 1, ctx.nextId - 1)
  idStr(o.type, `${path}.type`)
  if (o.made !== undefined && o.made !== true) bad(`${path}.made`, 'expected true')
}

function maybeItem(v: unknown, path: string, ctx: Ctx): void {
  if (v !== null) item(v, path, ctx)
}

function itemList(v: unknown, path: string, ctx: Ctx): void {
  arr(v, path, MAX_ITEMS_PER_BUILDING).forEach((x, i) => item(x, `${path}[${i}]`, ctx))
}

function rngState(v: unknown): void {
  const rng = exact(v, 'state.rng', RNG_STREAM_NAMES)
  for (const name of RNG_STREAM_NAMES) {
    const path = `state.rng.${name}`
    const o = exact(rng[name], path, ['a', 'b', 'c', 'd'], ['spare'])
    for (const k of ['a', 'b', 'c', 'd']) int(o[k], `${path}.${k}`, 0, 0xffffffff)
    if (o.spare !== undefined) finite(o.spare, `${path}.spare`)
  }
}

type BuildingInfo = { id: number; kind: string; x: number; y: number; creatureId: number | null }

function building(v: unknown, path: string, width: number, height: number, ctx: Ctx): BuildingInfo {
  const base = ['id', 'kind', 'x', 'y', 'dir', 'status']
  const kindOf = isObj(v) ? v.kind : undefined
  const kind = oneOf(kindOf, `${path}.kind`, KINDS)
  const extra: Record<string, string[]> = {
    belt: ['slots', 'stalled'],
    burrow: ['slots', 'stalled'],
    burrowExit: ['slots', 'stalled'],
    splitter: ['buf', 'rr'],
    merger: ['buf', 'rr'],
    filter: ['filterItem', 'buf'],
    intake: ['limit'],
    altar: [],
    dispenser: ['item', 'cooldown'],
    trap: ['bait', 'buffer', 'progress', 'armed'],
    harness: ['tier', 'creatureId', 'recipe', 'input', 'output', 'progress', 'rr', 'side2'],
  }
  const o = exact(v, path, [...base, ...extra[kind]])
  const id = int(o.id, `${path}.id`, 1, ctx.nextId - 1)
  const x = int(o.x, `${path}.x`, 0, width - 1)
  const y = int(o.y, `${path}.y`, 0, height - 1)
  int(o.dir, `${path}.dir`, 0, 3)
  oneOf(o.status, `${path}.status`, STATUSES)
  let creatureId: number | null = null
  switch (kind) {
    case 'belt':
    case 'burrow':
    case 'burrowExit': {
      bool(o.stalled, `${path}.stalled`)
      const slots = arr(o.slots, `${path}.slots`)
      if (slots.length !== 2) bad(`${path}.slots`, 'expected 2 slots')
      slots.forEach((s, i) => maybeItem(s, `${path}.slots[${i}]`, ctx))
      break
    }
    case 'splitter':
      maybeItem(o.buf, `${path}.buf`, ctx)
      int(o.rr, `${path}.rr`, 0, 1)
      break
    case 'merger':
      maybeItem(o.buf, `${path}.buf`, ctx)
      int(o.rr, `${path}.rr`, 0, 2)
      break
    case 'filter':
      maybeId(o.filterItem, `${path}.filterItem`)
      maybeItem(o.buf, `${path}.buf`, ctx)
      break
    case 'intake':
      if (o.limit !== null) int(o.limit, `${path}.limit`, 1, MAX_INTAKE_LIMIT)
      break
    case 'dispenser':
      maybeId(o.item, `${path}.item`)
      int(o.cooldown, `${path}.cooldown`)
      break
    case 'harness':
      int(o.tier, `${path}.tier`, 1, 3)
      if (o.creatureId !== null) creatureId = int(o.creatureId, `${path}.creatureId`, 1, ctx.nextId - 1)
      maybeId(o.recipe, `${path}.recipe`)
      counts(o.input, `${path}.input`)
      itemList(o.output, `${path}.output`, ctx)
      int(o.progress, `${path}.progress`)
      int(o.rr, `${path}.rr`, 0, 1)
      bool(o.side2, `${path}.side2`)
      break
    case 'trap':
      maybeId(o.bait, `${path}.bait`)
      int(o.buffer, `${path}.buffer`, 0, MAX_ITEMS_PER_BUILDING)
      int(o.progress, `${path}.progress`)
      if (bool(o.armed, `${path}.armed`) && o.bait === null) bad(`${path}.armed`, 'is armed without bait')
      break
    default:
      break
  }
  return { id, kind, x, y, creatureId }
}

type PlanetInfo = { harnesses: Map<number, BuildingInfo>; buildingIds: number[]; eggs: { id: number }[] }

function planet(v: unknown, key: string, tick: number, ctx: Ctx): PlanetInfo {
  const path = `state.planets.${key}`
  const p = exact(v, path, [
    'id', 'unlocked', 'size', 'tiles', 'deposits', 'buildings', 'stock', 'slots', 'slotBuys', 'trough', 'eggs', 'made', 'used', 'flow',
  ])
  if (p.id !== key) bad(`${path}.id`, `expected "${key}"`)
  bool(p.unlocked, `${path}.unlocked`)
  const size = exact(p.size, `${path}.size`, ['width', 'height'])
  const width = int(size.width, `${path}.size.width`, 1, MAX_SIDE)
  const height = int(size.height, `${path}.size.height`, 1, MAX_SIDE)

  const tiles = arr(p.tiles, `${path}.tiles`)
  if (tiles.length !== width * height) {
    bad(`${path}.tiles`, `length ${tiles.length} does not match width * height (${width * height})`)
  }
  arr(p.deposits, `${path}.deposits`, MAX_SMALL_LIST).forEach((d, i) => {
    const dp = `${path}.deposits[${i}]`
    const o = exact(d, dp, ['x', 'y', 'item'])
    int(o.x, `${dp}.x`, 0, width - 1)
    int(o.y, `${dp}.y`, 0, height - 1)
    idStr(o.item, `${dp}.item`)
  })

  const info: PlanetInfo = { harnesses: new Map(), buildingIds: [], eggs: [] }
  const expected = new Array<number | null>(width * height).fill(null)
  arr(p.buildings, `${path}.buildings`, width * height).forEach((raw, i) => {
    const b = building(raw, `${path}.buildings[${i}]`, width, height, ctx)
    const at = b.y * width + b.x
    if (expected[at] !== null) bad(`${path}.buildings[${i}]`, `overlaps building ${expected[at]} at (${b.x}, ${b.y})`)
    expected[at] = b.id
    info.buildingIds.push(b.id)
    if (b.kind === 'harness') info.harnesses.set(b.id, b)
  })
  tiles.forEach((t, i) => {
    const tp = `${path}.tiles[${i}]`
    if (t === null) {
      if (expected[i] !== null) bad(tp, `is empty but building ${expected[i]} stands there`)
      return
    }
    const id = int(t, tp, 1)
    if (expected[i] !== id) bad(tp, `building ${id} is not at this tile`)
  })

  counts(p.stock, `${path}.stock`)
  counts(p.made, `${path}.made`)
  counts(p.used, `${path}.used`)
  int(p.slots, `${path}.slots`, 0, 1000)
  int(p.slotBuys, `${path}.slotBuys`, 0, 1000)
  int(p.trough, `${path}.trough`, 0, 1_000_000)
  arr(p.eggs, `${path}.eggs`, MAX_SMALL_LIST).forEach((e, i) => {
    const ep = `${path}.eggs[${i}]`
    const o = exact(e, ep, ['id', 'species', 'traits', 'hatchTick'])
    const id = int(o.id, `${ep}.id`, 1, ctx.nextId - 1)
    idStr(o.species, `${ep}.species`)
    traits(o.traits, `${ep}.traits`)
    int(o.hatchTick, `${ep}.hatchTick`, tick + 1)
    info.eggs.push({ id })
  })
  arr(p.flow, `${path}.flow`, MAX_SMALL_LIST).forEach((f, i) => {
    const fp = `${path}.flow[${i}]`
    const o = exact(f, fp, ['tick', 'stock', 'offered', 'made', 'used'])
    int(o.tick, `${fp}.tick`)
    counts(o.stock, `${fp}.stock`)
    counts(o.offered, `${fp}.offered`)
    counts(o.made, `${fp}.made`)
    counts(o.used, `${fp}.used`)
  })
  return info
}

function traits(v: unknown, path: string): void {
  const o = exact(v, path, ['speed', 'yield', 'appetite'])
  for (const k of ['speed', 'yield', 'appetite']) int(o[k], `${path}.${k}`, 0, MAX_TRAIT)
}

function creature(v: unknown, path: string, ctx: Ctx): { id: number; planet: string; rig: number | null } {
  const o = exact(v, path, ['id', 'species', 'planet', 'speed', 'yield', 'appetite', 'feed', 'rig', 'dropProgress', 'dropIndex'])
  const id = int(o.id, `${path}.id`, 1, ctx.nextId - 1)
  idStr(o.species, `${path}.species`)
  const planetId = oneOf(o.planet, `${path}.planet`, PLANET_IDS)
  traits({ speed: o.speed, yield: o.yield, appetite: o.appetite }, path)
  int(o.feed, `${path}.feed`, 0, 100_000_000)
  const rig = o.rig === null ? null : int(o.rig, `${path}.rig`, 1, ctx.nextId - 1)
  int(o.dropProgress, `${path}.dropProgress`)
  int(o.dropIndex, `${path}.dropIndex`)
  return { id, planet: planetId, rig }
}

function ship(v: unknown): void {
  const o = exact(v, 'state.ship', ['repaired', 'at', 'timer', 'cargo', 'manifest', 'trips', 'route'])
  bool(o.repaired, 'state.ship.repaired')
  oneOf(o.at, 'state.ship.at', SHIP_AT)
  int(o.timer, 'state.ship.timer')
  counts(o.cargo, 'state.ship.cargo')
  const m = exact(o.manifest, 'state.ship.manifest', PLANET_IDS)
  for (const id of PLANET_IDS) counts(m[id], `state.ship.manifest.${id}`)
  int(o.trips, 'state.ship.trips')
  oneOf(o.route, 'state.ship.route', ROUTES)
}

const EVENT_TYPES = [
  'commandRejected', 'slotsBought', 'retired', 'intake', 'dispensed', 'offered', 'caught', 'bred', 'hatched',
  'shipLaunched', 'shipLanded', 'shieldWarning', 'cut', 'relief', 'lockdown', 'tierComplete', 'milestone',
]

function event(v: unknown, path: string): void {
  const o = obj(v, path)
  oneOf(o.type, `${path}.type`, EVENT_TYPES)
  int(o.tick, `${path}.tick`)
  const keys = Object.keys(o)
  if (keys.length > 12) bad(path, 'has too many fields')
  for (const k of keys) {
    const x = o[k]
    if (typeof x === 'string') {
      if (x.length > 200) bad(`${path}.${k}`, 'is too long')
    } else if (typeof x === 'number') finite(x, `${path}.${k}`)
    else if (typeof x !== 'boolean') bad(`${path}.${k}`, 'expected a string, number or boolean')
  }
}

export function validateState(v: unknown): GameState {
  const s = exact(v, 'state', [
    'version', 'seed', 'rng', 'tick', 'nextId', 'planets', 'creatures', 'essence', 'ship', 'shield', 'tribute', 'flags', 'milestones', 'events',
  ])
  if (s.version !== SAVE_VERSION) bad('state.version', `expected ${SAVE_VERSION}`)
  idStr(s.seed, 'state.seed')
  if ((s.seed as string).length > 200) bad('state.seed', 'is too long')
  rngState(s.rng)
  const tick = int(s.tick, 'state.tick')
  const nextId = int(s.nextId, 'state.nextId', 1)
  const ctx: Ctx = { nextId }
  int(s.essence, 'state.essence')

  const planets = exact(s.planets, 'state.planets', PLANET_IDS)
  const planetInfo = {} as Record<string, PlanetInfo>
  const owned = new Set<number>()
  const claim = (id: number, path: string): void => {
    if (owned.has(id)) bad(path, `id ${id} is used twice`)
    owned.add(id)
  }
  for (const id of PLANET_IDS) {
    planetInfo[id] = planet(planets[id], id, tick, ctx)
    planetInfo[id].buildingIds.forEach((b) => claim(b, `state.planets.${id}.buildings`))
  }
  for (const id of PLANET_IDS) planetInfo[id].eggs.forEach((e) => claim(e.id, `state.planets.${id}.eggs`))

  const creatures = new Map<number, { planet: string; rig: number | null }>()
  arr(s.creatures, 'state.creatures', 10_000).forEach((c, i) => {
    const path = `state.creatures[${i}]`
    const info = creature(c, path, ctx)
    claim(info.id, path)
    creatures.set(info.id, info)
  })
  // Rig consistency, both directions.
  for (const [id, c] of creatures) {
    if (c.rig === null) continue
    const h = planetInfo[c.planet].harnesses.get(c.rig)
    if (h === undefined) bad(`state.creatures (id ${id})`, `is rigged into missing harness ${c.rig}`)
    if (h.creatureId !== id) bad(`state.creatures (id ${id})`, `harness ${c.rig} does not hold it`)
  }
  for (const pid of PLANET_IDS) {
    for (const h of planetInfo[pid].harnesses.values()) {
      if (h.creatureId === null) continue
      const c = creatures.get(h.creatureId)
      if (c === undefined) bad(`state.planets.${pid} harness ${h.id}`, `holds missing creature ${h.creatureId}`)
      if (c.rig !== h.id || c.planet !== pid) bad(`state.planets.${pid} harness ${h.id}`, `creature ${h.creatureId} is not rigged here`)
    }
  }

  ship(s.ship)
  const sh = exact(s.shield, 'state.shield', ['units', 'lockdown', 'cutTimer'])
  int(sh.units, 'state.shield.units', 0, 1_000_000_000)
  bool(sh.lockdown, 'state.shield.lockdown')
  int(sh.cutTimer, 'state.shield.cutTimer')
  const tr = exact(s.tribute, 'state.tribute', ['tier', 'given'])
  int(tr.tier, 'state.tribute.tier', 1, 16)
  counts(tr.given, 'state.tribute.given')
  const fl = exact(s.flags, 'state.flags', ['landedOnMire', 'tier1Complete', 'receiptSeen'])
  for (const k of ['landedOnMire', 'tier1Complete']) bool(fl[k], `state.flags.${k}`)
  int(fl.receiptSeen, 'state.flags.receiptSeen', 0, 16)
  const ms = obj(s.milestones, 'state.milestones')
  const msKeys = Object.keys(ms)
  if (msKeys.length > MAX_RECORD_KEYS) bad('state.milestones', 'too many entries')
  for (const k of msKeys) {
    idStr(k, 'state.milestones key')
    int(ms[k], `state.milestones.${k}`, 0, tick)
  }
  arr(s.events, 'state.events', 1000).forEach((e, i) => event(e, `state.events[${i}]`))
  return s as unknown as GameState
}

// ---------------------------------------------------------------- envelope

/**
 * Upgrades an envelope from version N to N + 1.
 * v1 -> v2 (trap buildings): the pen-panel slot traps become `trap` buildings. Pure and deterministic, defensive about
 * shapes (anything odd is left for the validator to reject). Each old trap, in index order, goes on the first tile
 * scanning row by row from (0, 0) that holds no building and no deposit, with the next `nextId`. An armed trap keeps
 * its bait, progress and flag; an unarmed one keeps its bait with an empty buffer. With no free tile the trap is
 * dropped and an armed one returns its bait (3 items, the old `baitCost`) to the planet stock.
 */
const V1_BAIT_COST = 3

function migrateV1(env: Obj): Obj {
  const state = env.state
  if (isObj(state) && isObj(state.planets) && typeof state.nextId === 'number') {
    let nextId = state.nextId
    for (const key of Object.keys(state.planets)) {
      const p = state.planets[key]
      if (!isObj(p) || !Array.isArray(p.traps)) continue
      const size = isObj(p.size) ? p.size : null
      const width = size !== null && typeof size.width === 'number' ? size.width : 0
      const height = size !== null && typeof size.height === 'number' ? size.height : 0
      const tiles = Array.isArray(p.tiles) ? p.tiles : null
      const buildings = Array.isArray(p.buildings) ? p.buildings : null
      if (tiles === null || buildings === null || tiles.length !== width * height) {
        delete p.traps
        continue
      }
      const deposits = new Set<number>()
      if (Array.isArray(p.deposits)) {
        for (const d of p.deposits) if (isObj(d) && typeof d.x === 'number' && typeof d.y === 'number') deposits.add(d.y * width + d.x)
      }
      const occupied = new Set<number>()
      for (const b of buildings) if (isObj(b) && typeof b.x === 'number' && typeof b.y === 'number') occupied.add(b.y * width + b.x)
      let cursor = 0
      for (const t of p.traps) {
        if (!isObj(t)) continue
        while (cursor < tiles.length && (tiles[cursor] !== null || occupied.has(cursor) || deposits.has(cursor))) cursor += 1
        const armed = t.armed === true
        if (cursor >= tiles.length) {
          if (armed && typeof t.bait === 'string' && isObj(p.stock)) {
            p.stock[t.bait] = (typeof p.stock[t.bait] === 'number' ? (p.stock[t.bait] as number) : 0) + V1_BAIT_COST
          }
          continue
        }
        const id = nextId
        nextId += 1
        buildings.push({
          id,
          kind: 'trap',
          x: cursor % width,
          y: Math.floor(cursor / width),
          dir: 1,
          status: 'idle',
          bait: t.bait,
          buffer: 0,
          progress: armed ? t.progress : 0,
          armed,
        })
        tiles[cursor] = id
        occupied.add(cursor)
      }
      delete p.traps
    }
    state.nextId = nextId
    state.version = 2
  }
  return { ...env, version: 2 }
}

/**
 * v2 -> v3 (per-good tribute): `offeredTotal` becomes `given.seal`, `endSeen` becomes `receiptSeen`, and each flow
 * sample's seal count becomes a per-good record (Mire has no altar: `{}`). Only well-formed old fields are
 * converted; anything else is left in place for the validator to reject.
 */
function migrateV2(env: Obj): Obj {
  const state = env.state
  if (isObj(state) && state.version === 2) {
    const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0
    const sealRecord = (n: number): Obj => (n > 0 ? { seal: n } : {})
    const tr = state.tribute
    if (isObj(tr) && isCount(tr.offered) && isCount(tr.offeredTotal) && !('given' in tr)) {
      tr.given = sealRecord(tr.offeredTotal)
      delete tr.offered
      delete tr.offeredTotal
    }
    const fl = state.flags
    if (isObj(fl) && typeof fl.endSeen === 'boolean' && !('receiptSeen' in fl)) {
      fl.receiptSeen = fl.endSeen ? 1 : 0
      delete fl.endSeen
    }
    if (isObj(state.planets)) {
      for (const [key, p] of Object.entries(state.planets)) {
        if (!isObj(p) || !Array.isArray(p.flow)) continue
        for (const f of p.flow) {
          if (!isObj(f) || !('offered' in f)) continue
          f.offered = isCount(f.offered) ? sealRecord(key === 'ember' ? f.offered : 0) : null
        }
      }
    }
    state.version = 3
  }
  return { ...env, version: 3 }
}

/**
 * v3 -> v4 (three planets): adds Rime as `createGame` built it at this version (frozen literals, since persist
 * cannot see content; the free trap takes the next id), its ship manifest, `ship.route` and `limit: null` on
 * every intake. Rime gets 8 pen slots once tier 1 is complete (that bonus covers every planet), else 6.
 * Only a well-formed v3 state is converted; anything else is left at v3 for the validator to reject.
 */
function migrateV3(env: Obj): Obj {
  const state = env.state
  if (isObj(state) && state.version === 3 && isWellFormedV3(state)) {
    const { planets, tribute, ship, nextId } = state
    for (const p of Object.values(planets)) {
      if (!isObj(p) || !Array.isArray(p.buildings)) continue
      for (const b of p.buildings) if (isObj(b) && b.kind === 'intake') b.limit = null
    }
    planets.rime = v3Rime(nextId, tribute.tier >= 2 ? 8 : 6)
    state.nextId = nextId + 1
    ship.manifest.rime = { resin: 15, cloth: 15, shroud: 15 }
    ship.route = 'short'
    state.version = 4
  }
  return { ...env, version: 4 }
}

type WellFormedV3 = Obj & { planets: Obj; tribute: { tier: number }; ship: Obj & { manifest: Obj }; nextId: number }

/** The parts `migrateV3` writes to have v3 shapes and hold none of the v4 fields. */
function isWellFormedV3(state: Obj): state is WellFormedV3 {
  const { planets, tribute, ship, nextId } = state
  if (!isObj(planets) || 'rime' in planets) return false
  if (!isObj(tribute) || typeof tribute.tier !== 'number' || !Number.isSafeInteger(tribute.tier)) return false
  if (!isObj(ship) || 'route' in ship || !isObj(ship.manifest) || 'rime' in ship.manifest) return false
  if (typeof nextId !== 'number' || !Number.isSafeInteger(nextId) || nextId < 1) return false
  return Object.values(planets).every(
    (p) => !isObj(p) || !Array.isArray(p.buildings) || p.buildings.every((b) => !isObj(b) || !('limit' in b)),
  )
}

function v3Rime(trapId: number, slots: number): Obj {
  const width = 12
  const height = 12
  const tiles = new Array<number | null>(width * height).fill(null)
  tiles[2] = trapId
  return {
    id: 'rime',
    unlocked: false,
    size: { width, height },
    tiles,
    deposits: [1, 2, 5, 6, 9, 10].map((y) => ({ x: 1, y, item: 'salt' })),
    buildings: [
      { id: trapId, kind: 'trap', x: 2, y: 0, dir: 1, status: 'idle', bait: null, buffer: 0, progress: 0, armed: false },
    ],
    stock: {},
    slots,
    slotBuys: 0,
    trough: 0,
    eggs: [],
    flow: [],
  }
}

/**
 * v4 -> v5 (made and used counters). Old flow samples only hold stock, so their counters are rebuilt from it: a rise
 * between two samples counts as made, a fall as used, and each planet continues from its last sample. The first
 * offline catch-up after upgrading therefore sees the same net flow as v4 did. Only a well-formed v4 state is
 * converted; anything else is left at v4 for the validator to reject.
 */
function migrateV4(env: Obj): Obj {
  const state = env.state
  if (isObj(state) && state.version === 4 && isObj(state.planets) && Object.values(state.planets).every(isV4Planet)) {
    for (const p of Object.values(state.planets) as V4Planet[]) {
      let made: Record<string, number> = {}
      let used: Record<string, number> = {}
      let prev: Record<string, number> | null = null
      for (const f of p.flow) {
        made = { ...made }
        used = { ...used }
        if (prev !== null) {
          for (const item of new Set([...Object.keys(prev), ...Object.keys(f.stock)])) {
            const d = (f.stock[item] ?? 0) - (prev[item] ?? 0)
            if (d > 0) made[item] = (made[item] ?? 0) + d
            else if (d < 0) used[item] = (used[item] ?? 0) - d
          }
        }
        prev = f.stock
        f.made = made
        f.used = used
      }
      p.made = { ...made }
      p.used = { ...used }
    }
    state.version = 5
  }
  return { ...env, version: 5 }
}

type V4Planet = Obj & { flow: (Obj & { stock: Record<string, number> })[] }

/** A planet with a readable flow and none of the v5 fields. */
function isV4Planet(p: unknown): p is V4Planet {
  if (!isObj(p) || 'made' in p || 'used' in p || !Array.isArray(p.flow)) return false
  return p.flow.every(
    (f) => isObj(f) && !('made' in f) && !('used' in f) && isObj(f.stock) && Object.values(f.stock).every((n) => Number.isSafeInteger(n)),
  )
}

/**
 * v5 -> v6 (the Burrow). Two new building kinds and nothing else, so a v5 state only takes the new number. One that
 * already names a Burrow is not a real v5 save: it is left at v5 for the validator to reject.
 */
function migrateV5(env: Obj): Obj {
  const state = env.state
  if (isObj(state) && state.version === 5 && isObj(state.planets) && !Object.values(state.planets).some(holdsBurrow)) {
    state.version = 6
  }
  return { ...env, version: 6 }
}

function holdsBurrow(p: unknown): boolean {
  return isObj(p) && Array.isArray(p.buildings) && p.buildings.some((b) => isObj(b) && (b.kind === 'burrow' || b.kind === 'burrowExit'))
}

export const MIGRATIONS: Record<number, (env: Obj) => Obj> = { 1: migrateV1, 2: migrateV2, 3: migrateV3, 4: migrateV4, 5: migrateV5 }

/** The JSON text to store. `savedAtMs` is supplied by the caller (epoch ms); this module never reads a clock. */
export function serialize(state: GameState, savedAtMs = 0): string {
  return JSON.stringify({ version: SAVE_VERSION, savedAt: savedAtMs, state })
}

/** Parse and validate saved text. Never throws; a failure carries a human-readable reason. */
export function parseSave(raw: unknown): ParseResult {
  try {
    if (typeof raw !== 'string') return { ok: false, reason: 'the save is not text' }
    if (raw.length > MAX_SAVE_CHARS) return { ok: false, reason: 'the save is too large to be real' }
    let parsed: unknown
    try {
      parsed = JSON.parse(raw)
    } catch {
      return { ok: false, reason: 'the save is not valid JSON (it may be cut off)' }
    }
    checkHostile(parsed)
    let env = obj(parsed, 'save')
    const version = env.version
    if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
      return { ok: false, reason: `unsupported save version ${JSON.stringify(version) ?? 'missing'}` }
    }
    if (version > SAVE_VERSION) {
      return { ok: false, reason: `the save is from a newer version of the game (v${version}); this build reads up to v${SAVE_VERSION}` }
    }
    for (let v = version; v < SAVE_VERSION; v += 1) {
      const step = MIGRATIONS[v]
      if (step === undefined) return { ok: false, reason: `no migration from save version ${v}` }
      env = obj(step(env), 'save')
    }
    const savedAtMs = int(env.savedAt, 'save.savedAt')
    return { ok: true, state: validateState(env.state), savedAtMs }
  } catch (e) {
    return { ok: false, reason: e instanceof Invalid ? e.message : 'the save could not be read' }
  }
}

/** Same as `parseSave`; the name Step 21 uses for checking arbitrary JSON text. */
export const validateSave = parseSave

// ---------------------------------------------------------------- export / import (text the player copies)

/** The save as text the player can copy out. Same format as the stored save. */
export function exportSave(state: GameState, savedAtMs = 0): string {
  return serialize(state, savedAtMs)
}

/** Parse pasted text: surrounding whitespace and a byte-order mark are ignored. */
export function importSave(text: unknown): ParseResult {
  if (typeof text !== 'string') return { ok: false, reason: 'the save is not text' }
  return parseSave(text.replace(/^﻿/, '').trim())
}

// ---------------------------------------------------------------- storage wrapper

/** The part of `Storage` this module uses; tests inject a fake. */
export type StorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type LoadOutcome =
  | { status: 'none' }
  | { status: 'loaded'; state: GameState; savedAtMs: number }
  /** The stored text failed validation; a copy was kept under `CORRUPT_KEY` (`kept` says whether that worked). */
  | { status: 'corrupt'; reason: string; kept: boolean }
  /** Storage itself failed (unavailable, access denied). */
  | { status: 'error'; reason: string }

export type SaveOutcome = { ok: true } | { ok: false; reason: string }

export type SaveStore = {
  load(): LoadOutcome
  save(state: GameState, savedAtMs?: number): SaveOutcome
  clear(): SaveOutcome
}

function describeError(e: unknown): string {
  const name = isObj(e) && typeof e.name === 'string' ? e.name : ''
  if (name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED') return 'storage is full'
  return 'storage is not available'
}

/** Never throws. A failed load leaves the stored text untouched (a newer build may still read it). */
export function createSaveStore(storage: StorageLike | null | undefined): SaveStore {
  return {
    load() {
      if (storage === null || storage === undefined) return { status: 'error', reason: 'storage is not available' }
      let raw: string | null
      try {
        raw = storage.getItem(SAVE_KEY)
      } catch (e) {
        return { status: 'error', reason: describeError(e) }
      }
      if (raw === null || raw === undefined) return { status: 'none' }
      const r = parseSave(raw)
      if (r.ok) return { status: 'loaded', state: r.state, savedAtMs: r.savedAtMs }
      let kept = true
      try {
        storage.setItem(CORRUPT_KEY, raw)
      } catch {
        kept = false
      }
      return { status: 'corrupt', reason: r.reason, kept }
    },
    save(state, savedAtMs = 0) {
      if (storage === null || storage === undefined) return { ok: false, reason: 'storage is not available' }
      try {
        storage.setItem(SAVE_KEY, serialize(state, savedAtMs))
        return { ok: true }
      } catch (e) {
        return { ok: false, reason: describeError(e) }
      }
    },
    clear() {
      if (storage === null || storage === undefined) return { ok: false, reason: 'storage is not available' }
      try {
        storage.removeItem(SAVE_KEY)
        return { ok: true }
      } catch (e) {
        return { ok: false, reason: describeError(e) }
      }
    },
  }
}
