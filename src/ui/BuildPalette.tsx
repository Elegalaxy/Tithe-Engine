// Build palette (plan Step 18): Undo / Redo, then one button per placeable building with glyph,
// name, hotkey and cost as item counts (key-value). A disabled entry shows its reason as a
// visible line ("Needs 2 more ore"), never only a tooltip. Selecting a tool sets the ghost.
// Only a button that is truly disabled uses `disabled`; the reason line has reserved height so
// nothing shifts when it appears.

import type { PlanetId } from '../sim/types.ts'
import { redoAction, selectTool, undoAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { paletteReason } from './blockReason.ts'
import { itemIconName } from './art/shapes.ts'
import type { SpotTarget } from './guide.ts'
import { labelForIndex } from './hotkeys.ts'
import Icon from './Icon.tsx'
import { KIND_ICON, paletteCost, paletteKinds } from './palette.ts'
import type { Snapshot } from './store.ts'
import type { UiState } from './uiState.ts'

export default function BuildPalette({ ctx, snap, ui, planet, spot = null }: { ctx: Ctx; snap: Snapshot; ui: UiState; planet: PlanetId; spot?: SpotTarget | null }) {
  const { defs } = ctx.store
  const kinds = paletteKinds(defs)
  return (
    <section className="panel" aria-label="Build palette">
      <h2 className="panel-title">Build</h2>
      <div className="tool-row">
        <button type="button" className="btn tool-btn" disabled={snap.undo.undoLabel === null} onClick={() => undoAction(ctx)}>
          <span className="btn-main">
            <Icon name="undo" /> Undo <kbd>Ctrl+Z</kbd>
          </span>
          <span className="btn-sub">{snap.undo.undoLabel ?? 'Nothing to undo'}</span>
        </button>
        <button type="button" className="btn tool-btn" disabled={snap.undo.redoLabel === null} onClick={() => redoAction(ctx)}>
          <span className="btn-main">
            <Icon name="redo" /> Redo <kbd>Ctrl+Y</kbd>
          </span>
          <span className="btn-sub">{snap.undo.redoLabel ?? 'Nothing to redo'}</span>
        </button>
      </div>
      <ul className="palette">
        {kinds.map((kind, i) => {
          const def = defs.buildings[kind]
          const reason = paletteReason(snap.state, defs, planet, kind)
          const { cost: priced, freeNote } = paletteCost(snap.state, defs, planet, kind)
          const cost = Object.entries(priced).filter(([, qty]) => qty > 0)
          const active = ui.tool === kind
          return (
            <li key={kind}>
              <button
                type="button"
                className={spot === `pal-${kind}` ? 'btn pal-btn is-spot' : 'btn pal-btn'}
                aria-pressed={active}
                aria-disabled={reason !== null}
                aria-describedby={reason === null ? undefined : `pal-reason-${kind}`}
                onClick={() => selectTool(ctx, kind)}
              >
                <span className="btn-main">
                  <span className="pal-glyph">
                    <Icon name={KIND_ICON[kind] ?? 'harness'} size={18} />
                  </span>
                  <span className="pal-name">{def.name}</span>
                  <kbd>{labelForIndex(i)}</kbd>
                </span>
                <span className="pal-cost">
                  {cost.length === 0 ? (
                    <span className="pal-free">Free{freeNote === null ? '' : ` ${freeNote}`}</span>
                  ) : (
                    cost.map(([item, qty]) => (
                      <span key={item} className="pal-cost-item">
                        <Icon name={itemIconName(item)} size={14} />
                        <span className="num">{qty}</span>
                        <span className="pal-cost-name">{defs.items[item]?.name.toLowerCase() ?? item}</span>
                      </span>
                    ))
                  )}
                </span>
                <span className="pal-reason" id={`pal-reason-${kind}`}>
                  {reason !== null && (
                    <>
                      <Icon name="warning" size={14} /> {reason}
                    </>
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
