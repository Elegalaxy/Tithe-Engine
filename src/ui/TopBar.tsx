// Top bar (UI_DESIGN section 2): wordmark with a brass rivet, the planet tabs (passed as
// children so they sit inline at >= 1024), the game clock, the active planet's stock as compact
// chips (icon, quantity; the name is visually hidden text and a title) and the speed control.

import type { ReactNode } from 'react'
import type { PlanetId } from '../sim/types.ts'
import { itemIconName } from './art/shapes.ts'
import { itemOrder } from './knownItems.ts'
import { clockText, compact } from './format.ts'
import Icon from './Icon.tsx'
import { SPEEDS } from './store.ts'
import type { GameStore, Snapshot, Speed } from './store.ts'

const SPEED_LABEL: Record<Speed, string> = { 0: 'Pause', 1: '1×', 2: '2×', 4: '4×' }

export default function TopBar({
  store,
  snap,
  planet,
  onHelp,
  onSettings,
  saveFailure,
  children,
}: {
  store: GameStore
  snap: Snapshot
  planet: PlanetId
  onHelp: () => void
  onSettings: () => void
  /** Reason of the last failed save, or null: shown as a warning on the save button. */
  saveFailure: string | null
  children?: ReactNode
}) {
  const s = snap.state
  const stock = s.planets[planet].stock
  return (
    <header className="topbar">
      <h1 className="wordmark">
        <span className="rivet" aria-hidden="true" />
        Tithe Engine
      </h1>
      {children}
      <div className="clock-chip" role="timer" aria-label="Game time">
        <Icon name="clock" size={16} />
        <span className="num clock">{clockText(s.tick)}</span>
      </div>
      <ul className="stock" aria-label={`${store.defs.planets[planet].name} stock`}>
        {itemOrder(snap.state, store.defs).map((id) => {
          const name = store.defs.items[id]?.name ?? id
          return (
            <li key={id} className="stock-chip" title={name}>
              <Icon name={itemIconName(id)} size={16} />
              <span className="num stock-qty">{compact(stock[id] ?? 0)}</span>
              <span className="visually-hidden">{name}</span>
            </li>
          )
        })}
      </ul>
      <div className="segmented" role="group" aria-label="Game speed">
        {SPEEDS.map((sp) => (
          <button key={sp} type="button" className="seg-btn" aria-pressed={snap.speed === sp} onClick={() => store.setSpeed(sp)}>
            {sp === 0 && <Icon name="pause" size={14} />}
            {SPEED_LABEL[sp]}
          </button>
        ))}
      </div>
      <button
        type="button"
        className={`help-btn save-btn${saveFailure === null ? '' : ' is-failing'}`}
        aria-label={saveFailure === null ? 'Save and settings' : `Save and settings. Warning: the last save failed (${saveFailure})`}
        title={saveFailure === null ? 'Save and settings' : `Last save failed: ${saveFailure}`}
        onClick={onSettings}
      >
        <Icon name={saveFailure === null ? 'save' : 'warning'} size={18} />
      </button>
      <button type="button" className="help-btn" aria-label="Help and keys" title="Help and keys (?)" onClick={onHelp}>
        <Icon name="info" size={18} />
      </button>
    </header>
  )
}
