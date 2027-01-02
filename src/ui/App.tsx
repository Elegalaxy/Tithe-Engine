import { useEffect, useRef, useState } from 'react'
import { linesReceived } from '../content/assessors.ts'
import { handleHotkey, confirmAction } from './actions.ts'
import AlertsPanel from './AlertsPanel.tsx'
import { shownAlerts, unmuted } from './alerts.ts'
import type { Ctx } from './actions.ts'
import GridCanvas from './canvas/GridCanvas.tsx'
import { bootBrowser } from './boot.ts'
import { debugLog } from './debug.ts'
import EndOverlay from './EndOverlay.tsx'
import { endVisible } from './endView.ts'
import HelpOverlay from './HelpOverlay.tsx'
import HintBar from './HintBar.tsx'
import TipStrip from './TipStrip.tsx'
import { interpretKey, spaceAction } from './hotkeys.ts'
import { spotlightTarget } from './guide.ts'
import Inspector from './Inspector.tsx'
import MarksToggle from './MarksToggle.tsx'
import { startLoop } from './loop.ts'
import PlanetTabs from './PlanetTabs.tsx'
import ShieldLedger from './ShieldLedger.tsx'
import SaveNotice from './SaveNotice.tsx'
import SettingsMenu from './SettingsMenu.tsx'
import SidePanel from './SidePanel.tsx'
import { useSnapshot } from './store.ts'
import Toast from './Toast.tsx'
import { pickToast } from './toasts.ts'
import TopBar from './TopBar.tsx'
import TurnButton from './TurnButton.tsx'
import { useUi } from './uiState.ts'
import { useMediaQuery } from './useMediaQuery.ts'
import WelcomeBack from './WelcomeBack.tsx'
import ZoomToggle from './ZoomToggle.tsx'

function isTextField(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)
}

function inDialog(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('dialog') !== null
}

function isGrid(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.classList.contains('grid-canvas')
}

function focusGrid(): void {
  document.querySelector<HTMLCanvasElement>('.grid-canvas')?.focus()
}

export default function App() {
  // Boot reads the URL, the save and the clock once (dev params `?layout`, `?shield`, `?planet` skip the save).
  const [{ store, ui: uiStore, session }] = useState(bootBrowser)
  const snap = useSnapshot(store)
  const ui = useUi(uiStore)
  // Matches the single-column breakpoint in styles.css.
  const phone = useMediaQuery('(max-width: 767px)')
  // A locked planet is never shown (e.g. after a state swap).
  const active = snap.state.planets[ui.activePlanet].unlocked ? ui.activePlanet : 'ember'

  // A new Assessors' line arrives as a ledger notice, held back while a modal would cover it.
  const lines = linesReceived(snap.state)
  const linesShown = useRef(lines.length)
  const covered = endVisible(snap.state) || ui.welcome !== null
  const lineText = lines[lines.length - 1]?.text
  useEffect(() => {
    if (covered) return
    if (lines.length > linesShown.current && lineText !== undefined) uiStore.showToast(lineText, 'info', 'ledger')
    linesShown.current = lines.length
  }, [lines.length, lineText, covered, uiStore])

  useEffect(() => {
    debugLog('[ui]', 'app mounted')
    const stop = startLoop(store)
    // Event toasts: one per batch of ticks (the highest priority; the Assessors' notices win).
    const stopEvents = store.subscribeEvents((events) => {
      const t = pickToast(events, store.defs)
      if (t !== null) uiStore.showToast(t.text, t.tone, t.voice)
    })
    const ctx: Ctx = { store, ui: uiStore }
    // Buttons keep native Space/Enter activation. Elsewhere Space pauses, or places if a tool
    // is active on the focused grid. Text fields and selects keep their own keys.
    const onKeyDown = (e: KeyboardEvent): void => {
      if (isTextField(e.target)) return
      // A modal dialog (help, end receipt) owns the keys: Space, Enter and Esc act on its own controls.
      if (inDialog(e.target)) return
      const onGrid = isGrid(e.target)
      if (e.code === 'Space') {
        const onButton = e.target instanceof Element && e.target.closest('button') !== null
        const action = spaceAction(onGrid, uiStore.get().tool !== null, onButton)
        if (action === 'native') return
        e.preventDefault()
        if (e.repeat) return
        if (action === 'place') confirmAction(ctx)
        else store.togglePause()
        return
      }
      const action = interpretKey(e)
      if (action === null) return
      // Enter on a focused button or link is that control's own activation.
      if (action.type === 'confirm' && !onGrid) return
      if (handleHotkey(ctx, action, onGrid)) e.preventDefault()
    }
    window.addEventListener('keydown', onKeyDown)
    // Autosave, and hidden-tab catch-up (D9).
    const stopSession = session.start()
    const onVisibility = (): void => (document.visibilityState === 'hidden' ? session.onHidden() : session.onVisible())
    const onPageHide = (): void => session.onHidden()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onPageHide)
    return () => {
      stop()
      stopEvents()
      stopSession()
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onPageHide)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [store, uiStore, session])

  const ctx: Ctx = { store, ui: uiStore }
  const gridTools = (
    <>
      <div className="view-row">
        <ZoomToggle ctx={ctx} ui={ui} />
        <MarksToggle ctx={ctx} ui={ui} />
        <TurnButton ctx={ctx} ui={ui} />
      </div>
      <AlertsPanel ctx={ctx} snap={snap} ui={ui} />
    </>
  )
  return (
    <main className="app" data-planet={active}>
      <a
        href="#grid"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault()
          focusGrid()
        }}
      >
        Skip to the grid
      </a>
      <TopBar store={store} snap={snap} planet={active} onHelp={() => uiStore.set({ helpOpen: true })}
        onSettings={() => uiStore.set({ settingsOpen: true })}
        saveFailure={ui.save.failure}
      >
        <PlanetTabs snap={snap} active={active} ui={uiStore} alerts={unmuted(shownAlerts(ui.alerts), ui.mutedAlerts)} />
      </TopBar>
      <HintBar ctx={ctx} snap={snap} hintsOff={ui.hintsOff} planet={active} />
      <TipStrip ctx={ctx} snap={snap} hintsOff={ui.hintsOff} tipsSeen={ui.tipsSeen} />
      <div className="workspace">
        <GridCanvas store={store} ui={uiStore} className={snap.state.shield.lockdown ? 'is-lockdown' : undefined} />
        {/* Outside the grid frame, where showing it cannot move or resize the canvas: under
            the grid on phones, at the top of the side column otherwise. */}
        {phone && gridTools}
        <Inspector
          ctx={ctx}
          snap={snap}
          selectedId={ui.selectedId}
          focusRequest={ui.inspectorRequest}
          planet={active}
          spot={spotlightTarget(snap.state, ui, ui.hintsOff)}
          onClose={focusGrid}
        />
        <aside className="side">
          {!phone && gridTools}
          <ShieldLedger store={store} snap={snap} planetName={store.defs.planets[active].name} />
          <SidePanel ctx={ctx} snap={snap} ui={ui} planet={active} />
        </aside>
      </div>
      <EndOverlay ctx={ctx} snap={snap} />
      <HelpOverlay ctx={ctx} ui={ui} />
      <SettingsMenu store={store} uiStore={uiStore} session={session} ui={ui} />
      <WelcomeBack store={store} uiStore={uiStore} snap={snap} ui={ui} />
      <SaveNotice store={store} session={session} ui={ui} />
      <Toast toast={ui.toast} />
    </main>
  )
}
