// Structural constants for the sim: tick rate and integer scales only.
// Every tunable number lives in src/content/tuning.ts (passed in as Defs.tuning).

/** GAME_DESIGN 4: fixed-tick simulation, 10 ticks per second at 1x. */
export const TICKS_PER_SECOND = 10
/** Plan section 4: one diet item fills 30000 feed units (4 items = a full 120000 meter). */
export const FEED_UNITS_PER_ITEM = 30000
/** Plan section 4: shield is stored in integer units, 1200 per displayed point. */
export const SHIELD_UNITS_PER_POINT = 1200
/** Plan section 4: percent scale for the integer work-rate product (hunger x harness x lockdown). */
export const PERCENT = 100
/** GAME_DESIGN 11: the shield meter runs 0 to 100 points. */
export const SHIELD_MAX_POINTS = 100
/** Intake stock limit: the largest allowed value and the one offered when it is switched on. */
export const MAX_INTAKE_LIMIT = 9999
export const DEFAULT_INTAKE_LIMIT = 40
