// Named dev layouts (plan Step 5), each a list of commands applied to a fresh game on Ember
// (12 x 8). Used by the headless harness (`npm run sim -- --layout <name>`).
// beltDemo: dispenser(coal) at (2,3) -> belts (3..8,3) east -> intake (9,3). Coal circulates.
// routingDemo: ore dispenser (3,2, facing south) and coal dispenser (3,4, facing north) feed a
//   merger at (3,3); belts (4,3) and (5,3) carry the mix into a filter at (6,3) set to ore. Ore goes left (north): belt (6,2) -> intake (6,1).
//   Coal goes front into a splitter at (7,3): left output belt (7,2) east -> (8,2) south ->
//   (8,3) south -> merger left side; right output belt (7,4) east -> merger back side.
//   The merger at (8,4) faces east into an intake at (9,4). Every item ends in an intake, so
//   stock is conserved (the line only moves items between buckets).
// coalLine: coal-seam harness at (1,2) facing east with a rigged mole -> belts (2..5,2) -> intake (6,2).
//   Feed: coal dispenser (0,0) facing south -> belt (0,1) south -> belt (0,2) east into the harness back.
//   The mole eats coal from that belt whenever its meter is below max; the rest of the coal stalls.
// ingotLine: mole on the ore vein harness (1,5) facing east, fed coal by dispenser (0,4) -> belt (0,5) east into
//   its back. Ore: belts (2..4,5) east -> smelt beetle harness (5,5) (back input). Beetle feed: coal dispenser
//   (5,3) facing south -> belt (5,4) south into the beetle's side. Output: belt (6,5) -> intake (7,5).
// fuelLine: coal dispenser (3,4) -> belt (4,4) east -> render beetle harness (5,4) back (coal is both diet and
//   input; the meter fills first) -> belt (6,4) -> intake (7,4).
// emberStarter: the coalLine plus a repaired ship (repairShip command) with fuel, ingots and coal in stock, and
//   cloth waiting in Mire's stock, so the first round trip delivers cloth to Ember (plan Step 12).
// burrowDemo: coal dispenser (2,3) -> belt (3,3) -> Burrow mouth (4,3), under the ore line, to the exit (8,3)
//   -> belt (9,3) -> intake (10,3). Ore line: dispenser (6,1) facing south -> belts (6,2..4) -> intake (6,5).
//   A second pair, both facing south and fed by a dispenser (5,0), crosses the coal tunnel: mouth (5,1) ->
//   exit (5,5) -> intake (5,6).
// LAYOUT_SETUP gives extra start stock so the lines keep running for minutes.

import type { LayoutSetup } from '../sim/layout.ts'
import type { Command } from '../sim/types.ts'

type Kind = Extract<Command, { type: 'place' }>['kind']
type D = 0 | 1 | 2 | 3
const E: D = 1
const S: D = 2
const N: D = 0

const put = (kind: Kind, x: number, y: number, dir: D = E): Command => ({
  type: 'place',
  planet: 'ember',
  kind,
  x,
  y,
  dir,
})
const item = (x: number, y: number, name: string): Command => ({ type: 'configure', planet: 'ember', x, y, item: name })

export const LAYOUTS: Record<string, Command[]> = {
  beltDemo: [
    put('dispenser', 2, 3),
    item(2, 3, 'coal'),
    ...[3, 4, 5, 6, 7, 8].map((x) => put('belt', x, 3)),
    put('intake', 9, 3),
  ],
  routingDemo: [
    put('dispenser', 3, 2, S),
    item(3, 2, 'ore'),
    put('dispenser', 3, 4, N),
    item(3, 4, 'coal'),
    put('merger', 3, 3),
    put('belt', 4, 3),
    put('belt', 5, 3),
    put('filter', 6, 3),
    { type: 'configure', planet: 'ember', x: 6, y: 3, filterItem: 'ore' },
    put('belt', 6, 2, N),
    put('intake', 6, 1, N),
    put('splitter', 7, 3),
    put('belt', 7, 2, E),
    put('belt', 8, 2, S),
    put('belt', 8, 3, S),
    put('belt', 7, 4, E),
    put('merger', 8, 4),
    put('intake', 9, 4),
  ],
  coalLine: [
    put('harness', 1, 2),
    ...[2, 3, 4, 5].map((x) => put('belt', x, 2)),
    put('intake', 6, 2),
    put('dispenser', 0, 0, S),
    item(0, 0, 'coal'),
    put('belt', 0, 1, S),
    put('belt', 0, 2, E),
  ],
  ingotLine: [
    put('harness', 1, 5),
    put('dispenser', 0, 4, S),
    item(0, 4, 'coal'),
    put('belt', 0, 5, E),
    ...[2, 3, 4].map((x) => put('belt', x, 5)),
    put('harness', 5, 5),
    put('dispenser', 5, 3, S),
    item(5, 3, 'coal'),
    put('belt', 5, 4, S),
    put('belt', 6, 5),
    put('intake', 7, 5),
  ],
  fuelLine: [
    put('harness', 5, 4),
    put('dispenser', 3, 4),
    item(3, 4, 'coal'),
    put('belt', 4, 4),
    put('belt', 6, 4),
    put('intake', 7, 4),
  ],
}

LAYOUTS.burrowDemo = [
  put('dispenser', 2, 3),
  item(2, 3, 'coal'),
  put('belt', 3, 3),
  put('burrow', 4, 3),
  put('burrowExit', 8, 3),
  put('belt', 9, 3),
  put('intake', 10, 3),
  put('dispenser', 6, 1, S),
  item(6, 1, 'ore'),
  ...[2, 3, 4].map((y) => put('belt', 6, y, S)),
  put('intake', 6, 5, S),
  put('dispenser', 5, 0, S),
  item(5, 0, 'ore'),
  put('burrow', 5, 1, S),
  put('burrowExit', 5, 5, S),
  put('intake', 5, 6, S),
]

LAYOUTS.emberStarter = [...(LAYOUTS.coalLine ?? []), { type: 'repairShip' }]

export const LAYOUT_SETUP: Record<string, LayoutSetup> = {
  beltDemo: { stock: { ember: { coal: 30 } } },
  burrowDemo: { stock: { ember: { coal: 30, ore: 60 } } },
  routingDemo: { stock: { ember: { coal: 30, ore: 30 } } },
  coalLine: {
    stock: { ember: { coal: 30, ore: 30 } },
    creatures: [{ species: 'mole', planet: 'ember', speed: 2, yield: 2, appetite: 5, rig: { x: 1, y: 2 } }],
  },
  emberStarter: {
    stock: { ember: { coal: 100, ore: 30, ingot: 60, fuel: 12 }, mire: { cloth: 80 } },
    creatures: [{ species: 'mole', planet: 'ember', speed: 2, yield: 2, appetite: 5, rig: { x: 1, y: 2 } }],
  },
  ingotLine: {
    stock: { ember: { coal: 60, ore: 30 } },
    creatures: [
      { species: 'mole', planet: 'ember', speed: 2, yield: 0, appetite: 5, rig: { x: 1, y: 5 } },
      { species: 'beetle', planet: 'ember', speed: 2, yield: 0, appetite: 5, rig: { x: 5, y: 5 }, recipe: 'smelt' },
    ],
  },
  fuelLine: {
    stock: { ember: { coal: 400, ore: 30 } },
    creatures: [
      { species: 'beetle', planet: 'ember', speed: 2, yield: 0, appetite: 5, rig: { x: 5, y: 4 }, recipe: 'render' },
    ],
  },
}
