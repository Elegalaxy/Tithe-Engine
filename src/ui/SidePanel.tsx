// Side tabs (UI_DESIGN section 4, plan Steps 19-20): Build, Pen, Ship and Stock, same look as the
// planet tabs. The Pen tab shows `used / total` slots so a full pen is visible from the Build tab;
// the Ship tab shows a one-word status. Counts sit under the name so every tab keeps one height.

import type { PlanetId } from '../sim/types.ts'
import type { Ctx } from './actions.ts'
import BuildPalette from './BuildPalette.tsx'
import Icon from './Icon.tsx'
import PenPanel from './PenPanel.tsx'
import { slotsView } from './penView.ts'
import { shipHead } from './shipView.ts'
import ShipPanel from './ShipPanel.tsx'
import StockPanel from './StockPanel.tsx'
import type { IconName } from './art/shapes.ts'
import type { Snapshot } from './store.ts'
import type { SideTab, UiState } from './uiState.ts'

const TABS: { id: SideTab; name: string; icon: IconName }[] = [
  { id: 'build', name: 'Build', icon: 'harness' },
  { id: 'pen', name: 'Pen', icon: 'egg' },
  { id: 'ship', name: 'Ship', icon: 'ship' },
  { id: 'stock', name: 'Stock', icon: 'ingot' },
]

export default function SidePanel({ ctx, snap, ui, planet }: { ctx: Ctx; snap: Snapshot; ui: UiState; planet: PlanetId }) {
  const slots = slotsView(snap.state, ctx.store.defs, planet)
  const ship = shipHead(snap.state, ctx.store.defs)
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
            <span className="side-tab-name">
              <Icon name={t.icon} size={16} />
              {t.name}
            </span>
            {t.id === 'pen' && (
              <span className="num side-tab-count" title="Pen slots used">
                {slots.used} / {slots.total}
              </span>
            )}
            {t.id === 'ship' && (
              <span className="side-tab-count" title="Ship status">
                {ship.word}
              </span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`side-panel-${ui.sideTab}`} aria-labelledby={`side-tab-${ui.sideTab}`} className="side-tabpanel">
        {ui.sideTab === 'build' && <BuildPalette ctx={ctx} snap={snap} ui={ui} planet={planet} />}
        {ui.sideTab === 'pen' && <PenPanel ctx={ctx} snap={snap} planet={planet} selectedId={ui.selectedId} />}
        {ui.sideTab === 'ship' && <ShipPanel ctx={ctx} snap={snap} />}
        {ui.sideTab === 'stock' && <StockPanel store={ctx.store} snap={snap} planet={planet} />}
      </div>
    </div>
  )
}
