// Planet tabs (plan Step 17): Ember and Mire. Mire is shown locked, with the reason in
// plain text, until the ship has landed (planets.mire.unlocked, D8).

import type { PlanetId } from '../sim/types.ts'
import type { Snapshot } from './store.ts'
import type { UiStore } from './uiState.ts'

const TABS: { id: PlanetId; name: string }[] = [
  { id: 'ember', name: 'Ember' },
  { id: 'mire', name: 'Mire' },
]

export default function PlanetTabs({ snap, active, ui }: { snap: Snapshot; active: PlanetId; ui: UiStore }) {
  return (
    <div className="planet-tabs" role="tablist" aria-label="Planets">
      {TABS.map((t) => {
        const unlocked = snap.state.planets[t.id].unlocked
        const selected = active === t.id && unlocked
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="planet-tab"
            aria-selected={selected}
            aria-disabled={!unlocked}
            onClick={() => {
              if (unlocked) ui.set({ activePlanet: t.id })
            }}
          >
            <span className="planet-tab-name">
              {!unlocked && <span aria-hidden="true">🔒 </span>}
              {t.name}
            </span>
            {!unlocked && <span className="planet-tab-note">Ship has not landed</span>}
          </button>
        )
      })}
    </div>
  )
}
