// Side tabs (UI_DESIGN section 4, plan Step 19): Build and Pen at 44px, same look as the planet
// tabs. The Pen tab shows `used / total` slots so a full pen is visible from the Build tab.
// Ship and Stock tabs arrive in Step 20.

import type { PlanetId } from '../sim/types.ts'
import type { Ctx } from './actions.ts'
import BuildPalette from './BuildPalette.tsx'
import Icon from './Icon.tsx'
import PenPanel from './PenPanel.tsx'
import { slotsView } from './penView.ts'
import type { Snapshot } from './store.ts'
import type { SideTab, UiState } from './uiState.ts'

const TABS: { id: SideTab; name: string }[] = [
  { id: 'build', name: 'Build' },
  { id: 'pen', name: 'Pen' },
]

export default function SidePanel({ ctx, snap, ui, planet }: { ctx: Ctx; snap: Snapshot; ui: UiState; planet: PlanetId }) {
  const slots = slotsView(snap.state, ctx.store.defs, planet)
  return (
    <div className="side-tabs-wrap">
      <div className="side-tabs" role="tablist" aria-label="Side panel">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`side-tab-${t.id}`}
            className="side-tab"
            aria-selected={ui.sideTab === t.id}
            aria-controls={`side-panel-${t.id}`}
            onClick={() => ctx.ui.set({ sideTab: t.id })}
          >
            <Icon name={t.id === 'build' ? 'harness' : 'egg'} size={16} />
            {t.name}
            {t.id === 'pen' && (
              <span className="num side-tab-count" title="Pen slots used">
                {slots.used} / {slots.total}
              </span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`side-panel-${ui.sideTab}`} aria-labelledby={`side-tab-${ui.sideTab}`} className="side-tabpanel">
        {ui.sideTab === 'build' ? (
          <BuildPalette ctx={ctx} snap={snap} ui={ui} planet={planet} />
        ) : (
          <PenPanel ctx={ctx} snap={snap} planet={planet} selectedId={ui.selectedId} />
        )}
      </div>
    </div>
  )
}
