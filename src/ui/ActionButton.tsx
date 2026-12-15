// ActionButton (plan Step 19): a secondary button with an optional cost line. When it cannot act it
// keeps `aria-disabled` (so it stays focusable) and the caller shows the reason as a visible line;
// pressing it anyway toasts the reason. The title repeats the reason for hover.

import type { Ctx } from './actions.ts'
import type { IconName } from './art/shapes.ts'
import Icon from './Icon.tsx'

/** A button whose reason is always visible under it; a press while blocked toasts the reason. */
export default function ActionButton({
  ctx,
  icon,
  label,
  sub,
  reason,
  primary = false,
  spot = false,
  onAct,
}: {
  ctx: Ctx
  icon: IconName
  label: string
  sub?: string
  reason: string | null
  primary?: boolean
  /** Spotlight ring (guided opening): visual only. */
  spot?: boolean
  onAct: () => void
}) {
  return (
    <button
      type="button"
      className={`${primary ? 'btn btn-primary' : 'btn'}${spot ? ' is-spot' : ''}`}
      aria-disabled={reason !== null}
      title={reason ?? undefined}
      onClick={() => (reason === null ? onAct() : ctx.ui.showToast(reason))}
    >
      <span className="btn-main">
        <Icon name={icon} /> {label}
      </span>
      {sub !== undefined && <span className="btn-sub">{sub}</span>}
    </button>
  )
}
