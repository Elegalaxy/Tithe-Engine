import { useEffect, useState } from 'react'
import { DEFS } from '../content/index.ts'
import { handleHotkey, confirmAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import BuildPalette from './BuildPalette.tsx'
import GridCanvas from './canvas/GridCanvas.tsx'
import { debugLog } from './debug.ts'
import { interpretKey, spaceAction } from './hotkeys.ts'
import Inspector from './Inspector.tsx'
import { startLoop } from './loop.ts'
import PlanetTabs from './PlanetTabs.tsx'
import { createStore, newGameState, useSnapshot } from './store.ts'
import Toast from './Toast.tsx'
import TopBar from './TopBar.tsx'
import { createUiStore, useUi } from './uiState.ts'

function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}

function isGrid(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.classList.contains('grid-canvas')
}

/** Dev loader: `?layout=<name>` builds that layout on a fresh game (never saved). */
function layoutFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('layout')
}

export default function App() {
  const [store] = useState(() => createStore(DEFS, newGameState(DEFS, layoutFromUrl())))
  const [uiStore] = useState(() => createUiStore())
  const snap = useSnapshot(store)
  const ui = useUi(uiStore)
  // A locked planet is never shown (e.g. after a state swap).
  const active = snap.state.planets[ui.activePlanet].unlocked ? ui.activePlanet : 'ember'

  useEffect(() => {
    debugLog('[ui]', 'app mounted')
    const stop = startLoop(store)
    const ctx: Ctx = { store, ui: uiStore }
    // Keys. Space is "pause" everywhere, except on the focused grid with a tool active,
    // where it places (like Enter). Default is prevented on keydown and keyup so a focused
    // button does not also "click". Arrows and Enter only act while the grid has focus; Enter
    // on a button keeps its normal click behaviour. Text fields and selects keep their keys.
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isTextField(e.target)) return
      const onGrid = isGrid(e.target)
      if (e.code === 'Space') {
        e.preventDefault()
        if (e.repeat) return
        if (spaceAction(onGrid, uiStore.get().tool !== null) === 'place') confirmAction(ctx)
        else store.togglePause()
        return
      }
      const action = interpretKey(e)
      if (action === null) return
      // Enter on a focused button or link is that control's own activation.
      if (action.type === 'confirm' && !onGrid) return
      if (handleHotkey(ctx, action, onGrid)) e.preventDefault()
    }
    const onKeyUp = (e: KeyboardEvent): void => {
      if (!isTextField(e.target) && e.code === 'Space') e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      stop()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [store, uiStore])

  const ctx: Ctx = { store, ui: uiStore }
  return (
    <main className="app">
      <TopBar store={store} snap={snap} planet={active} />
      <PlanetTabs snap={snap} active={active} ui={uiStore} />
      <div className="workspace">
        <GridCanvas store={store} ui={uiStore} />
        <aside className="side">
          <Inspector ctx={ctx} snap={snap} selectedId={ui.selectedId} planet={active} />
          <BuildPalette ctx={ctx} snap={snap} ui={ui} planet={active} />
        </aside>
      </div>
      <Toast toast={ui.toast} />
    </main>
  )
}
