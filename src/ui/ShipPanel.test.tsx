// Ship panel labels: Ember stock is the fuel reserve; loaded fuel is cargo and does not power the ship.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFS } from '../content/index.ts'
import { TIER3_UNLOCK } from '../content/release.ts'
import { createGame } from '../sim/game.ts'
import type { Ctx } from './actions.ts'
import ShipPanel from './ShipPanel.tsx'
import { createStore } from './store.ts'
import { createUiStore } from './uiState.ts'

describe('ShipPanel', () => {
  it('labels Ember stock as the fuel reserve and loaded fuel as cargo', () => {
    const state = createGame(DEFS, 'ship-panel')
    state.ship.repaired = true
    state.planets.ember.stock.fuel = 6
    state.ship.cargo.fuel = 2
    const store = createStore(DEFS, state)
    const ctx = { store, ui: createUiStore() } as Ctx
    const out = renderToStaticMarkup(<ShipPanel ctx={ctx} snap={store.getSnapshot()} />)
    expect(out).toContain('Ember stock fuel to leave')
    expect(out).toContain('Fuel cargo')
    expect(out).toContain('Loaded fuel is cargo. Cargo does not power the ship.')
    expect(out).not.toContain('Fuel to leave Ember')
  })

  it('shows the route choice only once Rime is charted', () => {
    const render = (tier: number): string => {
      const state = createGame(DEFS, 'ship-panel')
      state.ship.repaired = true
      state.tribute.tier = tier
      const store = createStore(DEFS, state)
      const ctx = { store, ui: createUiStore() } as Ctx
      return renderToStaticMarkup(<ShipPanel ctx={ctx} snap={store.getSnapshot()} />)
    }
    expect(render(2)).not.toContain('Ship route')
    const out = render(TIER3_UNLOCK)
    expect(out).toContain('Ship route')
    expect(out).toContain('Everything unloads at every stop. Rime sends on only what its manifest lists.')
  })
})
