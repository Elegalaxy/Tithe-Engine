// Every behaviour-changing number that is not an item, species, recipe or planet definition.
// Each block names its GAME_DESIGN section. Most are PROVISIONAL (T) and are tuned in plan Step 24.

import { FEED_UNITS_PER_ITEM, TICKS_PER_SECOND } from '../sim/constants.ts'
import type { Tuning } from '../sim/types.ts'

const SECOND = TICKS_PER_SECOND
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE

export const TUNING: Tuning = {
  // GAME_DESIGN 5.1 and 5.2: meter holds 4 diet items; well-fed above 50%, x1.2; hungry x0.5.
  hunger: {
    feedMaxUnits: 4 * FEED_UNITS_PER_ITEM,
    wellFedAboveUnits: 2 * FEED_UNITS_PER_ITEM,
    wellFedPct: 120,
    hungryPct: 50,
    cycleSpeedBase: 9,
    yieldBonusPctPerPoint: 5,
  },
  // GAME_DESIGN 5.1: traits 1 to 10; wild speed and yield 1-4, wild appetite 4-7.
  traits: {
    min: 1,
    max: 10,
    wildSpeed: [1, 4],
    wildYield: [1, 4],
    wildAppetite: [4, 7],
  },
  // GAME_DESIGN 5.3: tier 1 x1.0 / 2 batches, tier 2 x1.5 / 4 batches, tier 3 x2.0 / 6 batches; costs per 5.3 table. Output cap per plan Step 7.
  harness: {
    outputPct: [100, 150, 200],
    inputBatches: [2, 4, 6],
    buildCost: {
      ember: { ore: 6, coal: 4 },
      mire: { ingot: 4 },
      rime: { cloth: 6 },
    },
    upgrades: [
      { cost: { ingot: 8, cloth: 4 }, essence: 5, completedTier: 1 },
      { cost: { censer: 4 }, essence: 10, completedTier: 3 },
    ],
    harvesterOutputCap: 2,
  },
  // GAME_DESIGN 5.4: +2 slots for 10, 20, 40 ingots; trough holds 10; pen drop every 20 s (D2, D11); coal relief every 20 s (D11, Step 24a); essence formula.
  pen: {
    slotBuyAmount: 2,
    slotBuyCosts: [10, 20, 40],
    troughCap: 10,
    penDropTicks: 20 * SECOND,
    reliefTicks: 20 * SECOND,
    reliefAmount: 8,
    essenceAppetiteBase: 11,
  },
  // GAME_DESIGN 6: 60 s per catch, 3 bait items, extra traps cost 5 ingots (D4).
  trap: {
    catchTicks: MINUTE,
    baitCost: 3,
    extraTrapCost: { ingot: 5 },
    // [PROVISIONAL] Rime has no ingots of its own; its extra traps cost cloth.
    extraTrapCostOn: { rime: { cloth: 5 } },
    // TB1 [PROVISIONAL]: a trap building holds up to 6 bait items (two arms' worth).
    bufferCap: 6,
  },
  // GAME_DESIGN 7: 8 essence, 90 s incubation, 35% chance of +-1 per trait (D12).
  breeding: {
    essenceCost: 8,
    incubationTicks: 90 * SECOND,
    mutationPct: 35,
    mutationStep: 1,
  },
  // GAME_DESIGN 8.1 and 8.3: belt holds 2 items, half-tile step every 3 ticks; dispenser every 3 ticks (plan Step 4).
  logistics: {
    beltCapacity: 2,
    beltStepTicks: 3,
    dispenserIntervalTicks: 3,
    // QoL plan D6 [PROVISIONAL]: hidden tiles between a Burrow mouth and its exit.
    burrowMaxHidden: 4,
  },
  // GAME_DESIGN 10 and D5: repair 40 ingot + 20 coal; 40 cargo; 120 s each way; leaves after 60 s; 4 fuel per trip.
  ship: {
    repairCost: { ingot: 40, coal: 20 },
    capacity: 40,
    travelTicks: 120 * SECOND,
    dockWaitTicks: 60 * SECOND,
    fuelPerTrip: 4,
    longRouteFuel: 6,
    fuelItem: 'fuel',
    defaultManifest: {
      ember: { coal: 10, ingot: 8 },
      mire: { cloth: 40 },
      rime: { resin: 15, cloth: 15, shroud: 15 },
    },
  },
  // GAME_DESIGN 11: shield 0-100, no drain before landing, 1 / 1.5 / 2 per minute by tier, +2 per seal,
  // warnings at 50 and 25, cut below 25 every 5 min taking 10%, lockdown at 0 (x0.5) until 10.
  shield: {
    enabled: true,
    startPoints: 100,
    // 1200 units = 1 point; 2 units/tick = 1 point per minute. Tier 3 (2/min) starts on the first
    // landing on Rime (shield.ts drainTier).
    drainUnitsPerTick: [2, 3, 4],
    sealShieldPoints: 2,
    warnAtPoints: [50, 25],
    cutBelowPoints: 25,
    cutIntervalTicks: 5 * MINUTE,
    cutPercent: 10,
    lockdownWorkPct: 50,
    lockdownEndsAtPoints: 10,
  },
  // GAME_DESIGN 11 tier table: tier 1 = 25 seals, +2 shield each, +2 pen slots per planet;
  // tier 2 = 30 censers, +3 shield each, then the hold takes 60 and both planets grow to 12 x 12;
  // tier 3 = 30 reliquaries, +4 shield each, then harness tier 3 is permitted.
  tiers: [
    { good: 'seal', needed: 25, shieldPerGood: 2, bonusSlotsPerPlanet: 2, harnessTier: 2 },
    { good: 'censer', needed: 30, shieldPerGood: 3, bonusSlotsPerPlanet: 0, shipCapacity: 60, expandGrid: true },
    { good: 'reliquary', needed: 30, shieldPerGood: 4, bonusSlotsPerPlanet: 0, harnessTier: 3 },
  ],
  // GAME_DESIGN 4 and D6, D7, D9: 8 h cap, first 2 h at 100% then 50%; shield 15% / 10% / 7.5% of online drain
  // by tier;
  // meters set to 30% after more than 2 h; rolling 10-minute flow window of 11 samples; hidden tab > 60 s.
  offline: {
    capTicks: 8 * HOUR,
    fullRateTicks: 2 * HOUR,
    overflowPct: 50,
    shieldDrainPermille: [150, 100, 75],
    hungryAfterTicks: 2 * HOUR,
    hungryMeterPct: 30,
    flowWindowTicks: 10 * MINUTE,
    flowSamples: 11,
    drainSlack: 2,
    hiddenCatchUpSeconds: 60,
  },
  // Plan Step 23: scripted-player journey defaults (GAME_DESIGN 12 pacing check).
  harnessTiers: {
    journeySeeds: 20,
    maxMinutes: 150,
  },
}
