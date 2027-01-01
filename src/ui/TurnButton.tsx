// The grid's "Turn" button: rotates the ghost while a build tool is picked, for players
// without an R key. It stays in place, disabled, without a tool, so the row never shifts.

import { rotateAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { dirName } from './format.ts'
import Icon from './Icon.tsx'
import type { UiState } from './uiState.ts'

export default function TurnButton({ ctx, ui }: { ctx: Ctx; ui: UiState }) {
  const idle = ui.tool === null
  return (
    <button type="button" className="btn view-toggle" disabled={idle} title={idle ? 'Pick a build tool first' : 'Turn (R)'} onClick={() => rotateAction(ctx)}>
      <span>
        <Icon name="rotate" size={14} />
        Turn
      </span>
      <span className="btn-sub">{idle ? 'No tool' : dirName(ui.dir)}</span>
    </button>
  )
}
