import { useEffect, useState } from 'react'
import { DEFS } from '../content/index.ts'
import { handleHotkey, confirmAction } from './actions.ts'
import type { Ctx } from './actions.ts'
import GridCanvas from './canvas/GridCanvas.tsx'
import { debugLog } from './debug.ts'
import EndOverlay from './EndOverlay.tsx'
import HelpOverlay from './HelpOverlay.tsx'
import HintBar from './HintBar.tsx'
import { interpretKey, spaceAction } from './hotkeys.ts'
import Inspector from './Inspector.tsx'
import { startLoop } from './loop.ts'
import PlanetTabs from './PlanetTabs.tsx'
import { loadPrefs } from './prefs.ts'
import ShieldLedger from './ShieldLedger.tsx'
import SidePanel from './SidePanel.tsx'
import { applyDevPlanet, applyDevShield, createStore, devPlanetFromUrl, newGameState, useSnapshot } from './store.ts'
import Toast from './Toast.tsx'
import { pickToast } from './toasts.ts'
import TopBar from './TopBar.tsx'
import { createUiStore, useUi } from './uiState.ts'

function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}

function inDialog(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('dialog') !== null
}

function isGrid(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.classList.contains('grid-canvas')
}

/** Dev loaders (never saved): `?layout=<name>` builds that layout on a fresh game; `?shield=<points>&lockdown=1` forces the ledger stage; `?planet=mire` unlocks Mire and opens its tab. */
function layoutFromUrl(): string | null {
  return new URLSearchParams(window.location.search).get('layout')
}

export default function App() {
  const [store] = useState(() =>
    createStore(DEFS, applyDevPlanet(applyDevShield(newGameState(DEFS, layoutFromUrl()), window.location.search), window.location.search)),
  )
  const [uiStore] = useState(() => {
    const s = createUiStore()
    const dev = devPlanetFromUrl(window.location.search)
    if (dev !== null) s.setPlanet(dev)
    s.set({ hintsOff: loadPrefs().hintsOff })
    return s
  })
  const snap = useSnapshot(store)
  const ui = useUi(uiStore)
  // A locked planet is never shown (e.g. after a state swap).
  const active = snap.state.planets[ui.activePlanet].unlocked ? ui.activePlanet : 'ember'

  useEffect(() => {
    debugLog('[ui]', 'app mounted')
    const stop = startLoop(store)
    // Event toasts: one per batch of ticks (the highest priority; the Assessors' notices win).
    const stopEvents = store.subscribeEvents((events) => {
      const t = pickToast(events, store.defs)
      if (t !== null) uiStore.showToast(t.text, t.tone, t.voice)
    })
    const ctx: Ctx = { store, ui: uiStore }
    // Keys. Space is "pause" everywhere, except on the focused grid with a tool active,
    // where it places (like Enter). Default is prevented on keydown and keyup so a focused
    // button does not also "click". Arrows and Enter only act while the grid has focus; Enter
    // on a button keeps its normal click behaviour. Text fields and selects keep their keys.
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isTextField(e.target)) return
      // A modal dialog (help, end receipt) owns the keys: Space, Enter and Esc act on its own controls.
      if (inDialog(e.target)) return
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
      if (!isTextField(e.target) && !inDialog(e.target) && e.code === 'Space') e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => {
      stop()
      stopEvents()
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
    }
  }, [store, uiStore])

  const ctx: Ctx = { store, ui: uiStore }
  return (
    <main className="app" data-planet={active}>
      <a
        href="#grid"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault()
          document.querySelector<HTMLElement>('.grid-canvas')?.focus()
        }}
      >
        Skip to the grid
      </a>
      <TopBar store={store} snap={snap} planet={active} onHelp={() => uiStore.set({ helpOpen: true })}>
        <PlanetTabs snap={snap} active={active} ui={uiStore} />
      </TopBar>
      <HintBar ctx={ctx} snap={snap} hintsOff={ui.hintsOff} />
      <div className="workspace">
        <GridCanvas store={store} ui={uiStore} className={snap.state.shield.lockdown ? 'is-lockdown' : undefined} />
        <aside className="side">
          <ShieldLedger store={store} snap={snap} planetName={store.defs.planets[active].name} />
          <Inspector ctx={ctx} snap={snap} selectedId={ui.selectedId} planet={active} />
          <SidePanel ctx={ctx} snap={snap} ui={ui} planet={active} />
        </aside>
      </div>
      <EndOverlay ctx={ctx} snap={snap} />
      <HelpOverlay ctx={ctx} ui={ui} />
      <Toast toast={ui.toast} />
    </main>
  )
}
