// Top bar (plan Step 17): title, game clock, the active planet's stock as key-value cells
// and the speed segmented control (pause / 1x / 2x / 4x).

import type { PlanetId } from '../sim/types.ts'
import { ITEM_GLYPH } from './canvas/draw.ts'
import { clockText } from './format.ts'
import { SPEEDS } from './store.ts'
import type { GameStore, Snapshot, Speed } from './store.ts'

const SPEED_LABEL: Record<Speed, string> = { 0: 'Pause', 1: '1×', 2: '2×', 4: '4×' }

export default function TopBar({ store, snap, planet }: { store: GameStore; snap: Snapshot; planet: PlanetId }) {
  const s = snap.state
  const stock = s.planets[planet].stock
  return (
    <header className="topbar">
      <h1 className="title">Tithe Engine</h1>
      <dl className="stat">
        <dt>Time</dt>
        <dd className="num clock">{clockText(s.tick)}</dd>
      </dl>
      <ul className="stock" aria-label={`${store.defs.planets[planet].name} stock`}>
        {store.defs.itemOrder.map((id) => (
          <li key={id} className="stock-cell">
            <span aria-hidden="true">{ITEM_GLYPH[id] ?? '?'}</span>
            <span className="stock-name">{store.defs.items[id]?.name ?? id}</span>
            <span className="num stock-qty">{stock[id] ?? 0}</span>
          </li>
        ))}
      </ul>
      <div className="segmented" role="group" aria-label="Game speed">
        {SPEEDS.map((sp) => (
          <button key={sp} type="button" className="seg-btn" aria-pressed={snap.speed === sp} onClick={() => store.setSpeed(sp)}>
            <span aria-hidden="true">{sp === 0 ? '⏸ ' : ''}</span>
            {SPEED_LABEL[sp]}
          </button>
        ))}
      </div>
    </header>
  )
}
