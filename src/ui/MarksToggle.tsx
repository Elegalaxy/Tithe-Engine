// The grid's "Item marks" switch: a small disc on each building showing what it handles (M).

import { toggleItemMarksAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import type { UiState } from './uiState.ts'

export default function MarksToggle({ ctx, ui }: { ctx: Ctx; ui: UiState }) {
  return (
    <button type="button" className="btn view-toggle" aria-pressed={ui.itemMarks} title="Item marks (M)" onClick={() => toggleItemMarksAction(ctx)}>
      <span>Item marks</span>
      <span className="btn-sub" aria-hidden="true">
        {ui.itemMarks ? 'On' : 'Off'}
      </span>
    </button>
  )
}
