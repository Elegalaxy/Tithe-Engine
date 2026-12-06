// Pause while a dialog is open (Steps 21 and 22): pauses the game if it is running, and resumes it
// only if this guard paused it and nothing else changed the speed meanwhile. No DOM.

import type { GameStore } from './store.ts'

export type PauseGuard = { engage(): void; release(): void }

export function createPauseGuard(store: GameStore): PauseGuard {
  let ours = false
  return {
    engage() {
      if (ours) return
      if (store.getSnapshot().speed !== 0) {
        store.togglePause()
        ours = true
      }
    },
    release() {
      if (ours && store.getSnapshot().speed === 0) store.togglePause()
      ours = false
    },
  }
}
