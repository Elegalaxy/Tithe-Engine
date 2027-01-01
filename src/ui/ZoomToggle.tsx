// The grid's view switch (phone zoom plan): fitted tiles or large 44 px tiles that scroll.
// It appears only when the fitted tile is smaller than a touch target.

import { toggleLargeGridAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import type { UiState } from './uiState.ts'

export default function ZoomToggle({ ctx, ui }: { ctx: Ctx; ui: UiState }) {
  if (!ui.zoomOffered) return null
  return (
    <button type="button" className="btn view-toggle" aria-pressed={ui.largeGrid} onClick={() => toggleLargeGridAction(ctx)}>
      <span>Large tiles</span>
      <span className="btn-sub" aria-hidden="true">
        {ui.largeGrid ? 'On' : 'Off'}
      </span>
    </button>
  )
}
