// The Alerts button (QoL plan Q4): how many creatures, traps and Burrow ends are stuck on any planet, and on
// demand one row per problem, grouped by planet, that jumps to the building. The button keeps one
// size whatever the count; nothing is toasted or announced.

import { useState } from 'react'
import { showBuildingAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { shownAlerts } from './alerts.ts'
import type { ProblemKind } from './alerts.ts'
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
  const { defs } = ctx.store
  const alerts = shownAlerts(ui.alerts)
  const groups = Object.values(defs.planets)
    .map((planet) => ({
      planet,
      rows: alerts.flatMap((alert) => {
        if (alert.planet !== planet.id) return []
        const building = snap.state.planets[planet.id].buildings.find((b) => b.id === alert.id)
        if (building === undefined) return []
        const creature = building.kind === 'harness' ? snap.state.creatures.find((c) => c.id === building.creatureId) : undefined
        const name = (creature === undefined ? undefined : defs.species[creature.species]?.name) ?? defs.buildings[building.kind]?.name ?? building.kind
        return [{ alert, building, name, why: buildingWhy(snap.state, defs, planet.id, building) }]
      }),
    }))
    .filter((g) => g.rows.length > 0)
  return (
    <div className="alerts">
      <button type="button" className="btn alerts-btn" aria-expanded={open} aria-controls="alerts-list" onClick={() => setOpen(!open)}>
        <Icon name={alerts.length > 0 ? 'warning' : 'ok'} size={16} />
        <span>Alerts</span>
        <span className="num alerts-count">{alerts.length}</span>
        <span className="btn-sub" aria-hidden="true">
          {open ? 'Hide' : 'Show'}
        </span>
      </button>
      {open && (
        <div id="alerts-list" className="panel alerts-list">
          {groups.length === 0 && <p className="empty-note">Nothing is stuck.</p>}
          {groups.map(({ planet, rows }) => (
            <section key={planet.id} aria-label={`Alerts on ${planet.name}`}>
              <h2 className="panel-title">{planet.name}</h2>
              <ul>
                {rows.map(({ alert, building, name, why }) => (
                  <li key={alert.id}>
                    <button type="button" className="btn alert-row" title={why ?? undefined} onClick={() => showBuildingAction(ctx, planet.id, alert.id)}>
                      <span className="btn-main">
                        <Icon name={KIND[alert.kind].icon} size={14} />
                        <span>{name}</span>
                        <span className="num alert-at">
                          {building.x}, {building.y}
                        </span>
                      </span>
                      <span className="btn-sub alert-why">
                        {KIND[alert.kind].word}
                        {why === null ? '' : `: ${why}`}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
