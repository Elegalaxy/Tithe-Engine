// Side tabs (UI_DESIGN section 4, plan Steps 19-20): Build, Pen, Ship and Stock, same look as the
// planet tabs. The Pen tab separates creatures in the pen from `used / total` slots; the Ship tab
// shows a one-word status. Counts sit under the name so every tab keeps one height.

import { useEffect } from 'react'
import type { PlanetId } from '../sim/types.ts'
import { hintAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { shownAlerts } from './alerts.ts'
import BuildPalette from './BuildPalette.tsx'
import { spotlightTarget } from './guide.ts'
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

// Match the single-column workspace breakpoint in styles.css.
const PHONE_LAYOUT = '(max-width: 767px)'

export default function SidePanel({ ctx, snap, ui, planet }: { ctx: Ctx; snap: Snapshot; ui: UiState; planet: PlanetId }) {
  const slots = slotsView(snap.state, ctx.store.defs, planet)
  const ship = shipHead(snap.state, ctx.store.defs)
  const spot = spotlightTarget(snap.state, ui, ui.hintsOff)
  // Bring a ringed control into view once when the target changes (no focus change, no smooth scroll).
  useEffect(() => {
    if (spot !== null) {
      document.querySelector('.side .is-spot')?.scrollIntoView({
        block: window.matchMedia(PHONE_LAYOUT).matches ? 'center' : 'nearest',
      })
    }
  }, [spot])
  // Picking a tool on a stacked layout should take the player back to the board to use it.
  useEffect(() => {
    if (ui.tool === null || !window.matchMedia(PHONE_LAYOUT).matches) return
    const grid = document.querySelector<HTMLCanvasElement>('.grid-canvas')
    // The frame, not the canvas: in the large view this must not move the grid's own scroll.
    grid?.parentElement?.scrollIntoView({ block: 'center' })
    grid?.focus({ preventScroll: true })
  }, [ui.tool])
  return (
    <div className="side-tabs-wrap">
      <div className="side-tabs" role="tablist" aria-label="Side panel">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`side-tab-${t.id}`}
            className={spot === `tab-${t.id}` ? 'side-tab is-spot' : 'side-tab'}
            aria-selected={ui.sideTab === t.id}
            aria-controls={`side-panel-${t.id}`}
            onClick={() => {
              if (t.id === 'pen' && spot === 'tab-pen') hintAction(ctx, 'openRig', planet)
              else ctx.ui.set({ sideTab: t.id })
            }}
          >
            <span className="side-tab-name">
              <Icon name={t.icon} size={16} />
              {t.name}
            </span>
            {t.id === 'pen' && (
              <>
                <span className="side-tab-count"><span className="num">{slots.penned}</span> in pen</span>
                <span className="side-tab-count" title="Slots used by penned creatures, rigged creatures, and eggs">
                  <span className="num">{slots.used}/{slots.total}</span> slots
                </span>
              </>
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
        {ui.sideTab === 'build' && <BuildPalette ctx={ctx} snap={snap} ui={ui} planet={planet} spot={spot} />}
        {ui.sideTab === 'pen' && <PenPanel ctx={ctx} snap={snap} planet={planet} selectedId={ui.selectedId} spot={spot} />}
        {ui.sideTab === 'ship' && <ShipPanel ctx={ctx} snap={snap} />}
        {ui.sideTab === 'stock' && <StockPanel store={ctx.store} snap={snap} planet={planet} alerts={shownAlerts(ui.alerts)} />}
      </div>
    </div>
  )
}
