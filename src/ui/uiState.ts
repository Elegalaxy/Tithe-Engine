// Ephemeral UI state (plan Step 17): which planet's grid is showing. A tiny external store
// like the game store: the canvas reads `get()` every frame, React subscribes via `useUi`.
// Later steps add the active tool, cursor and selection here.

import { useSyncExternalStore } from 'react'
import type { PlanetId } from '../sim/types.ts'

export type UiState = {
  activePlanet: PlanetId
}

export type UiStore = {
  get(): UiState
  subscribe(listener: () => void): () => void
  set(patch: Partial<UiState>): void
}

export function createUiStore(): UiStore {
  let state: UiState = { activePlanet: 'ember' }
  const listeners = new Set<() => void>()
  return {
    get: () => state,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    set(patch) {
      const keys = Object.keys(patch) as (keyof UiState)[]
      if (keys.every((k) => Object.is(state[k], patch[k]))) return
      state = { ...state, ...patch }
      for (const l of [...listeners]) l()
    },
  }
}

export function useUi(store: UiStore): UiState {
  return useSyncExternalStore(store.subscribe, store.get)
}
