import { useEffect, useState } from 'react'
import { DEFS } from '../content/index.ts'
import GridCanvas from './canvas/GridCanvas.tsx'
import { debugLog } from './debug.ts'
import { startLoop } from './loop.ts'
import PlanetTabs from './PlanetTabs.tsx'
import { createStore, newGameState, useSnapshot } from './store.ts'
import TopBar from './TopBar.tsx'
import { createUiStore, useUi } from './uiState.ts'

function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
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
    // Space toggles pause. Default is prevented on keydown and keyup so a focused
    // button does not also "click".
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isTextField(e.target) || e.code !== 'Space') return
      e.preventDefault()
      if (!e.repeat) store.togglePause()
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
  }, [store])

  return (
    <main className="app">
      <TopBar store={store} snap={snap} planet={active} />
      <PlanetTabs snap={snap} active={active} ui={uiStore} />
      <GridCanvas store={store} ui={uiStore} />
    </main>
  )
}
