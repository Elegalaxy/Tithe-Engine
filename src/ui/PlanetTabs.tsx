// Planet tabs (UI_DESIGN section 4): one per known planet (knownPlanets.ts), each with its own planet disc (fixed
// colour, since a tab shows its own planet). Mire is shown locked, with the reason in plain
// text, until the ship has landed (planets.mire.unlocked, D8). An unlocked tab keeps a second line
// for its alert count, hidden while there is none, so the tab never changes size.

import { DEFS } from '../content/index.ts'
import type { PlanetId } from '../sim/types.ts'
import type { Problem } from './alerts.ts'
import type { IconName } from './art/shapes.ts'
import Icon from './Icon.tsx'
import { knownPlanets } from './knownPlanets.ts'
import type { Snapshot } from './store.ts'
import type { UiStore } from './uiState.ts'

const TABS: { id: PlanetId; name: string; icon: IconName }[] = [
  { id: 'ember', name: 'Ember', icon: 'planetEmber' },
  { id: 'mire', name: 'Mire', icon: 'planetMire' },
  // Hidden until the tribute tier charts it (knownPlanets.ts).
  { id: 'rime', name: 'Rime', icon: 'planetRime' },
]

export default function PlanetTabs({ snap, active, ui, alerts }: { snap: Snapshot; active: PlanetId; ui: UiStore; alerts: Problem[] }) {
  const known = knownPlanets(snap.state, DEFS)
  return (
    <div className="planet-tabs" role="tablist" aria-label="Planets">
      {TABS.filter((t) => known.includes(t.id)).map((t) => {
        const unlocked = snap.state.planets[t.id].unlocked
        const selected = active === t.id && unlocked
        const count = alerts.filter((a) => a.planet === t.id).length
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
            {unlocked ? (
              <span className={count === 0 ? 'planet-tab-alerts is-none' : 'planet-tab-alerts'}>
                <Icon name="warning" size={12} />
                <span className="num">{count}</span>
                <span className="visually-hidden">{count === 1 ? ' alert' : ' alerts'}</span>
              </span>
            ) : (
              <span className="planet-tab-note">Ship has not landed</span>
            )}
          </button>
        )
      })}
    </div>
  )
}
