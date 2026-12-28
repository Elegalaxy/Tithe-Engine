// Planet tabs (UI_DESIGN section 4): one per known planet (knownPlanets.ts), each with its own planet disc (fixed
// colour, since a tab shows its own planet). Mire is shown locked, with the reason in plain
// text, until the ship has landed (planets.mire.unlocked, D8).

import { DEFS } from '../content/index.ts'
import type { PlanetId } from '../sim/types.ts'
import type { IconName } from './art/shapes.ts'
import Icon from './Icon.tsx'
import { knownPlanets } from './knownPlanets.ts'
import type { Snapshot } from './store.ts'
import type { UiStore } from './uiState.ts'

const TABS: { id: PlanetId; name: string; icon: IconName }[] = [
  { id: 'ember', name: 'Ember', icon: 'planetEmber' },
  { id: 'mire', name: 'Mire', icon: 'planetMire' },
  // Rime has no art of its own yet (P3-2); hidden until the tribute tier charts it.
  { id: 'rime', name: 'Rime', icon: 'planetMire' },
]

export default function PlanetTabs({ snap, active, ui }: { snap: Snapshot; active: PlanetId; ui: UiStore }) {
  const known = knownPlanets(snap.state, DEFS)
  return (
    <div className="planet-tabs" role="tablist" aria-label="Planets">
      {TABS.filter((t) => known.includes(t.id)).map((t) => {
        const unlocked = snap.state.planets[t.id].unlocked
        const selected = active === t.id && unlocked
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="planet-tab"
            data-tab-planet={t.id}
            aria-selected={selected}
            aria-disabled={!unlocked}
            onClick={() => {
              if (unlocked) ui.setPlanet(t.id)
            }}
          >
            <span className="planet-tab-name">
              <span className="planet-disc" aria-hidden="true">
                <Icon name={unlocked ? t.icon : 'lock'} size={14} />
              </span>
              {t.name}
            </span>
            {!unlocked && <span className="planet-tab-note">Ship has not landed</span>}
          </button>
        )
      })}
    </div>
  )
}
