// Event toasts (plan Step 20), pure. `eventToast` turns one sim event into the toast text, tone and
// voice (copy.ts builds the strings); `pickToast` chooses the one worth showing from a batch, since
// only one toast is visible at a time and the newest replaces the last. The Assessors' events use
// the ledger voice and outrank the game ones, so a levy is never hidden by a "ship launched".

import type { Defs, SimEvent } from '../sim/types.ts'
import { levyTaken, lockdownLifted, lockdownOn, noticeOfArrears, finalNotice, shipLanded, tierComplete } from './copy.ts'
import { clockText } from './format.ts'
import { goodsName, noticeBelowPoints } from './ledger.ts'
import type { Toast } from './uiState.ts'

export type ToastSpec = { text: string; tone: Toast['tone']; voice: Toast['voice']; priority: number }

function planetName(defs: Defs, id: string): string {
  return defs.planets[id as keyof Defs['planets']]?.name ?? id
}

type Cut = Extract<SimEvent, { type: 'cut' }>

/** One levy takes from several stacks, so its toast lists all of them. */
function levyToast(cuts: readonly Cut[], defs: Defs): ToastSpec {
  const taken = cuts.map((c) => ({ qty: c.qty, name: defs.items[c.item]?.name ?? c.item }))
  const next = clockText(defs.tuning.shield.cutIntervalTicks)
  return { text: levyTaken(taken, planetName(defs, 'ember'), next), tone: 'bad', voice: 'ledger', priority: 7 }
}

/** Toast for one event, or null when the event has none. */
export function eventToast(event: SimEvent, defs: Defs): ToastSpec | null {
  const home = planetName(defs, 'ember')
  switch (event.type) {
    case 'tierComplete': {
      const tier = defs.tuning.tiers[event.tier - 1]
      const needed = tier?.needed ?? 0
      const goods = goodsName(defs, tier?.good ?? 'seal')
      return { text: tierComplete(event.tier, needed, event.tier + 1, tier?.bonusSlotsPerPlanet ?? 0, goods), tone: 'good', voice: 'ledger', priority: 9 }
    }
    case 'lockdown':
      return event.active
        ? { text: lockdownOn(defs.tuning.shield.lockdownEndsAtPoints), tone: 'bad', voice: 'ledger', priority: 8 }
        : { text: lockdownLifted(defs.tuning.shield.lockdownEndsAtPoints), tone: 'good', voice: 'ledger', priority: 8 }
    case 'cut':
      return levyToast([event], defs)
    case 'shieldWarning': {
      const first = event.atPoints >= noticeBelowPoints(defs)
      return {
        text: first ? noticeOfArrears(home, event.atPoints) : finalNotice(home, event.atPoints),
        tone: first ? 'info' : 'bad',
        voice: 'ledger',
        priority: 6,
      }
    }
    case 'shipLanded':
      return {
        text: event.at === 'mire' ? shipLanded(planetName(defs, 'mire')) : `The ship is back on ${home}. Cargo is in the stores.`,
        tone: 'good',
        voice: 'game',
        priority: 4,
      }
    case 'relief': {
      const item = (defs.items[event.item]?.name ?? event.item).toLowerCase()
      return { text: `Emergency ${item}: ${event.qty} arrived on ${planetName(defs, event.planet)}. No fed creature is working a ${item} deposit.`, tone: 'info', voice: 'game', priority: 5 }
    }
    case 'shipLaunched':
      return { text: `The ship has left ${planetName(defs, event.from)} for ${planetName(defs, event.from === 'ember' ? 'mire' : 'ember')}.`, tone: 'info', voice: 'game', priority: 3 }
    case 'hatched':
      return { text: `${defs.species[event.species]?.name ?? event.species} #${event.creatureId} hatched on ${planetName(defs, event.planet)}.`, tone: 'good', voice: 'game', priority: 2 }
    case 'caught':
      return { text: `${defs.species[event.species]?.name ?? event.species} #${event.creatureId} caught on ${planetName(defs, event.planet)}.`, tone: 'good', voice: 'game', priority: 1 }
    default:
      return null
  }
}

/** The toast to show for a batch of events: the highest priority, the latest among equals. */
export function pickToast(events: readonly SimEvent[], defs: Defs): ToastSpec | null {
  let best: ToastSpec | null = null
  for (const e of events) {
    // The cuts of one levy share a tick: show them as one toast.
    const t = e.type === 'cut' ? levyToast(events.filter((o): o is Cut => o.type === 'cut' && o.tick === e.tick), defs) : eventToast(e, defs)
    if (t !== null && (best === null || t.priority >= best.priority)) best = t
  }
  return best
}
