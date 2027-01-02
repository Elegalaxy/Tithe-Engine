// The Alerts button (QoL plan Q4): how many creatures, traps and Burrow ends are stuck on any planet, and on
// demand one row per problem, grouped by planet, that jumps to the building. The button keeps one
// size whatever the count; nothing is toasted or announced. A row can be muted (that building's problem kind);
// muted ones leave the count and are listed below with Unmute.

import { useRef, useState } from 'react'
import { muteAlertAction, showBuildingAction, unmuteAlertAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { alertDetail, muteKey, parseMuteKey, shownAlerts, unmuted } from './alerts.ts'
import type { Mute, ProblemKind } from './alerts.ts'
import type { IconName } from './art/shapes.ts'
import { buildingWhy } from './blockReason.ts'
import Icon from './Icon.tsx'
import type { Snapshot } from './store.ts'
import type { UiState } from './uiState.ts'

const KIND: Record<ProblemKind, { icon: IconName; word: string }> = {
  dormant: { icon: 'dormant', word: 'Dormant' },
  starved: { icon: 'clock', word: 'Waiting for inputs' },
  blocked: { icon: 'blocked', word: 'Blocked' },
  noRecipe: { icon: 'noRecipe', word: 'No recipe' },
  penFull: { icon: 'warning', word: 'Pen full' },
  needsBait: { icon: 'clock', word: 'Needs bait' },
  unpaired: { icon: 'warning', word: 'Not paired' },
}

export default function AlertsPanel({ ctx, snap, ui }: { ctx: Ctx; snap: Snapshot; ui: UiState }) {
  const [open, setOpen] = useState(false)
  const toggle = useRef<HTMLButtonElement>(null)
  const { defs } = ctx.store
  const alerts = unmuted(shownAlerts(ui.alerts), ui.mutedAlerts)
  /** The building behind an alert or a mute, with the name shown for it. */
  const describe = (mute: Mute) => {
    const building = snap.state.planets[mute.planet]?.buildings.find((b) => b.id === mute.id)
    if (building === undefined) return null
    const creature = building.kind === 'harness' ? snap.state.creatures.find((c) => c.id === building.creatureId) : undefined
    const name = (creature === undefined ? undefined : defs.species[creature.species]?.name) ?? defs.buildings[building.kind]?.name ?? building.kind
    return { building, name }
  }
  const groups = Object.values(defs.planets)
    .map((planet) => ({
      planet,
      rows: alerts.flatMap((alert) => {
        if (alert.planet !== planet.id) return []
        const found = describe(alert)
        return found === null ? [] : [{ alert, ...found, why: buildingWhy(snap.state, defs, planet.id, found.building) }]
      }),
    }))
    .filter((g) => g.rows.length > 0)
  const muted = ui.mutedAlerts.flatMap((key) => {
    const mute = parseMuteKey(key)
    const found = KIND[mute.kind] === undefined ? null : describe(mute)
    return found === null ? [] : [{ mute, ...found }]
  })
  /** The pressed button goes away with its row, so keyboard focus returns to the Alerts button. */
  const moveRow = (action: typeof muteAlertAction, mute: Mute): void => {
    action(ctx, mute)
    toggle.current?.focus()
  }
  return (
    <div className="alerts">
      <button ref={toggle} type="button" className="btn alerts-btn" aria-expanded={open} aria-controls="alerts-list" onClick={() => setOpen(!open)}>
        <Icon name={alerts.length > 0 ? 'warning' : 'ok'} size={16} />
        <span>Alerts</span>
        <span className="num alerts-count">{alerts.length}</span>
        <span className="btn-sub" aria-hidden="true">
          {open ? 'Hide' : 'Show'}
        </span>
      </button>
      {open && (
        <div id="alerts-list" className="panel alerts-list">
          {groups.length === 0 && <p className="empty-note">{muted.length === 0 ? 'Nothing is stuck.' : 'Nothing else is stuck.'}</p>}
          {groups.map(({ planet, rows }) => (
            <section key={planet.id} aria-label={`Alerts on ${planet.name}`}>
              <h2 className="panel-title">{planet.name}</h2>
              <ul>
                {rows.map(({ alert, building, name, why }) => (
                  <li key={alert.id} className="alert-item">
                    <button type="button" className="btn alert-row" title={why ?? undefined} onClick={() => showBuildingAction(ctx, planet.id, alert.id)}>
                      <span className="btn-main">
                        <Icon name={KIND[alert.kind].icon} size={14} />
                        <span>{name}</span>
                        <span className="num alert-at">
                          {building.x}, {building.y}
                        </span>
                      </span>
                      <span className="btn-sub alert-why">
                        {alertDetail(alert.kind, KIND[alert.kind].word, why)}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn alert-mute"
                      aria-label={`Mute ${name} at ${building.x}, ${building.y}: ${KIND[alert.kind].word}`}
                      onClick={() => moveRow(muteAlertAction, alert)}
                    >
                      Mute
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {muted.length > 0 && (
            <section aria-label="Muted alerts">
              <h2 className="panel-title">
                Muted (<span className="num">{muted.length}</span>)
              </h2>
              <ul>
                {muted.map(({ mute, building, name }) => (
                  <li key={muteKey(mute)} className="alert-item">
                    <span className="alert-muted">
                      <span className="btn-main">
                        <Icon name={KIND[mute.kind].icon} size={14} />
                        <span>{name}</span>
                        <span className="num alert-at">
                          {building.x}, {building.y}
                        </span>
                      </span>
                      <span className="btn-sub">
                        {defs.planets[mute.planet].name}: {KIND[mute.kind].word}
                      </span>
                    </span>
                    <button
                      type="button"
                      className="btn alert-mute"
                      aria-label={`Unmute ${name} at ${building.x}, ${building.y}: ${KIND[mute.kind].word}`}
                      onClick={() => moveRow(unmuteAlertAction, mute)}
                    >
                      Unmute
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
