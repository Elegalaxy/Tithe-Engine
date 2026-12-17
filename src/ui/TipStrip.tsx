// Situational tip strip (plan T4): one short tip under the hint bar when the player hits a known
// snag (see `situational.ts`). Dismissible with "Got it" (remembered in the UI-local prefs), never
// blocks input or pauses the sim, and is also marked seen once its condition clears after being
// shown. Respects the hints-off pref. The live region is always mounted (and visually hidden while
// empty, taking no layout space) so a tip is announced politely without moving focus. The strip
// appears in the page flow, so it is a one-off layout shift when it appears or goes away: reserving
// a permanent empty row would cost every player the height, most of all on a phone.

import { useEffect, useRef, useState } from 'react'
import { markTipSeenAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import { debugLog } from './debug.ts'
import Icon from './Icon.tsx'
import { situationalHint, TRAP_EMPTY_GRACE_TICKS, tipsHolding } from './situational.ts'
import type { Snapshot } from './store.ts'

export default function TipStrip({ ctx, snap, hintsOff, tipsSeen }: { ctx: Ctx; snap: Snapshot; hintsOff: boolean; tipsSeen: readonly string[] }) {
  const defs = ctx.store.defs
  const holding = hintsOff ? [] : tipsHolding(snap.state, defs).map((t) => t.id)
  // The out-of-bait tip waits a few seconds of game time so setting bait and loading it stays quiet.
  const [emptySince, setEmptySince] = useState<number | null>(null)
  const emptyHolds = holding.includes('trapEmpty')
  const tick = snap.state.tick
  if (emptyHolds && emptySince === null) setEmptySince(tick)
  else if (!emptyHolds && emptySince !== null) setEmptySince(null)
  const graceOver = emptyHolds && emptySince !== null && tick - emptySince >= TRAP_EMPTY_GRACE_TICKS
  const tip = hintsOff ? null : situationalHint(snap.state, defs, tipsSeen, graceOver ? [] : ['trapEmpty'])
  const shown = useRef<string | null>(null)
  const holdingKey = holding.join(',')
  const tipId = tip?.id ?? null
  useEffect(() => {
    const cur = shown.current
    if (cur !== null && !holdingKey.split(',').includes(cur) && !hintsOff) {
      shown.current = null
      debugLog('[ui] tutorial', 'tip cleared', cur)
      markTipSeenAction(ctx, cur)
    } else if (cur !== null && cur !== tipId) {
      shown.current = null
    }
    if (tipId !== null && shown.current !== tipId) {
      shown.current = tipId
      debugLog('[ui] tutorial', 'tip shown', tipId)
    }
  }, [ctx, hintsOff, holdingKey, tipId])
  return (
    <div className="tip-live" role="status" aria-live="polite">
      {tip !== null && (
        <section className="tip-strip" aria-label="Tip">
          <span className="tip-label">
            <Icon name="info" size={14} /> Tip
          </span>
          <p className="tip-text">{tip.text}</p>
          <button
            type="button"
            className="btn"
            onClick={() => {
              debugLog('[ui] tutorial', 'tip dismissed', tip.id)
              markTipSeenAction(ctx, tip.id)
            }}
          >
            Got it
          </button>
        </section>
      )}
    </div>
  )
}
