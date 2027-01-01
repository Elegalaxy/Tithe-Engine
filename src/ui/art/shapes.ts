// Icon shapes (UI_DESIGN section 4): SVG path strings in a 24-unit box, filled with the
// even-odd rule (holes are sub-paths inside a shape). One set serves HTML icons (`Icon.tsx`)
// and the canvas (`Path2D`, scaled by tile / 24 in Step 18b-2). Pure data, no DOM.

const CIRCLE = 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z'
const BRACKETS =
  'M3 3h7v2.5H5.5V10H3z M21 3v7h-2.5V5.5H14V3z M3 21v-7h2.5v4.5H10V21z M21 21h-7v-2.5h4.5V14H21z'
const DIAMOND_RING = 'M12 1.5l10.5 10.5L12 22.5 1.5 12z M12 4.5l7.5 7.5-7.5 7.5L4.5 12z'
const BARRED = 'M3 3h18v18H3z M5 5v14h14V5z M7 7h2v10H7z M11 7h2v10h-2z M15 7h2v10h-2z'
const TRAY = 'M4 19h16v3H4z'

export const SHAPES = {
  // items
  coal: 'M7 3l9 1 5 7-2 8-8 3-7-5-1-8z',
  ore: 'M12 2l9 5v10l-9 5-9-5V7z M12 4.3L5 8.2v7.6l7 3.9 7-3.9V8.2z M11.2 11.6L6 8.6l.8-1.4 5.2 3 5.2-3 .8 1.4-5.2 3V19h-1.6z',
  spores:
    'M12 4.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M7.5 12a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z M16.5 12a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z',
  ingot: 'M7 6h10l5 12H2z M8.2 8h7.6l3.4 8H4.8z',
  cloth:
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z M7 8h10v1.6H7z M7 11.2h10v1.6H7z M7 14.4h10v1.6H7z',
  resin:
    'M8 3h8l5 7-3 9-7 2-7-7z M9.500 6L7 11.500l3.500 2.500 1.200-6z M13.500 16l4-3-1.500 4.500z',
  fuel: 'M12 2c4 5 7 8.5 7 12.5a7 7 0 0 1-14 0C5 10.5 8 7 12 2z M11.2 9h1.6v8h-1.6z',
  seal: 'M12 1.5l10.5 10.5L12 22.5 1.5 12z M12 4.5l7.5 7.5-7.5 7.5L4.5 12z M12 9l3 3-3 3-3-3z',
  censer:
    'M9 1.500h6V4H9z M12 4.500l9 9-9 9-9-9z M8 12h1.800v3H8z M11.100 11h1.800v5h-1.800z M14.200 12H16v3h-1.800z',
  salt: 'M8 3h8v8H8z M9.500 4.500h5V6h-5z M3 13h8v8H3z M4.500 14.500h5V16h-5z M13 13h8v8h-8z M14.500 14.500h5V16h-5z',
  shroud: 'M8 2l4 3 4-3v6l-4-2.500L8 8z M5 9h14l2 12H3z M7 11h2l7 8h-2z',
  reliquary: 'M12 1.500l9 6.500H3z M4 9.500h16V19H4z M12 11l3 3.200-3 3.200-3-3.200z M5 20h3v2.500H5z M16 20h3v2.500h-3z',

  // buildings
  belt: 'M3 9h11V5l7 7-7 7v-4H3z',
  splitter: 'M2 10.5h5l4-4h5V4l6 4-6 4 6 4-6 4v-2.5h-5l-4-4H2z',
  merger: 'M2 5h6l4 4h4V6.5l6 5.5-6 5.5V15h-4l-4 4H2v-3h5l3-4-3-4H2z',
  filter: 'M3 4h18l-7 8.5V20l-4-2v-5.5z',
  intake: `M10 2h4v8h4l-6 7-6-7h4z ${TRAY}`,
  dispenser: `M12 2l6 7h-4v8h-4V9H6z ${TRAY}`,
  altar: 'M3 3h18v18H3z M5 5v14h14V5z M12 7.5l4.5 4.5-4.5 4.5L7.5 12z',
  harness:
    'M6 5h12a3 3 0 0 1 3 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a3 3 0 0 1 3-3z M9.5 1.5h5V5h-5z M12 9a4 4.5 0 1 0 0 9 4 4.5 0 0 0 0-9z',

  // species
  mole: 'M12 4c3 0 5 2 5 5 0 1-.3 1.7-.8 2.4C18.7 12.2 20 14 20 16.5 20 19 16.5 21 12 21S4 19 4 16.5c0-2.5 1.3-4.3 3.8-5.1C7.3 10.7 7 10 7 9c0-3 2-5 5-5z M9.5 8.2a.9.9 0 1 0 1.8 0 .9.9 0 1 0-1.8 0z M12.7 8.2a.9.9 0 1 0 1.8 0 .9.9 0 1 0-1.8 0z',
  beetle:
    'M12 6c4 0 7 3.5 7 8s-3 8-7 8-7-3.5-7-8 3-8 7-8z M11.2 7.5h1.6V21h-1.6z M8.5 5a3.5 3.5 0 0 1 7 0z M2 9h3v1.5H2z M2 13.5h3V15H2z M2 18h3v1.5H2z M19 9h3v1.5h-3z M19 13.5h3V15h-3z M19 18h3v1.5h-3z',
  grub: 'M12 18a2.8 2.8 0 1 0 0 5.600 2.8 2.8 0 0 0 0-5.600z M12 12.400a2.600 2.600 0 1 0 0 5.200 2.600 2.600 0 0 0 0-5.200z M12 7.400a2.400 2.400 0 1 0 0 4.800 2.400 2.400 0 0 0 0-4.800z M12 2.800a2.200 2.200 0 1 0 0 4.400 2.200 2.200 0 0 0 0-4.400z',
  moth: 'M11 11C8 5 4 4 2 5c0 4 2 8 6 9l3-1z M13 11c3-6 7-7 9-6 0 4-2 8-6 9l-3-1z M12 6c.8 0 1 1 1 3v10c0 1.500-.5 3-1 3s-1-1.500-1-3V9c0-2 .2-3 1-3z',
  snail: 'M10 5a7 7 0 1 0 0 14 7 7 0 1 0 0-14z M10 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 1 0 0-7z M10 10.800a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 1 0 0-2.400z M2 20h16l2-2V8h2.500v11L20 22H2z M21.200 4.400a1.600 1.600 0 1 0 0 3.200 1.600 1.600 0 1 0 0-3.200z',
  spider:
    'M12 9a5 5 0 1 0 0 10 5 5 0 1 0 0-10z M12 4a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 1 0 0-4.600z M3 4l1.600-.6 4 7-1 .8z M1.500 10.500l.8-1.400 4.800 3-.3 1.500z M1.500 18l4.800-3 .6 1.400-4.600 3z M4 21.500l3.200-4.300 1.200 1-2.800 4.300z M21 4l-1.600-.6-4 7 1 .8z M22.500 10.500l-.8-1.400-4.800 3 .3 1.500z M22.500 18l-4.800-3-.6 1.400 4.600 3z M20 21.500l-3.200-4.300-1.200 1 2.800 4.300z',

  // status
  ok: 'M3 12.5l2.5-2.500 4 4 9-9L21 7.500 9.500 19z',
  blocked: `${CIRCLE} M6.5 10.500h11v3h-11z`,
  dormant: 'M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9z',
  noRecipe:
    `${CIRCLE} M8.500 9.500C8.500 7.500 10 6.500 12 6.500s3.500 1 3.500 3c0 2-2.500 2.300-2.500 4h-2c0-2.500 2.500-2.800 2.500-4 0-.8-.6-1.300-1.500-1.300S10.500 8.700 10.500 9.500z M11 15.500h2v2h-2z`,
  empty: 'M12 4a7 8 0 1 0 0 16 7 8 0 0 0 0-16z M12 6a5 6 0 1 1 0 12 5 6 0 0 1 0-12z',
  hungry: 'M2 9h20a10 10 0 0 1-20 0z M5 11h14a7 7 0 0 1-14 0z',
  wellFed: 'M12 2c4 5 7 8 7 12a7 7 0 0 1-14 0c0-4 3-7 7-12z M12 13a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5z',

  // actions
  undo: 'M9 4L3 10l6 6v-4h6a3 3 0 0 1 0 6h-4v3h4a6 6 0 0 0 0-12H9z',
  redo: 'M15 4l6 6-6 6v-4H9a3 3 0 0 0 0 6h4v3H9a6 6 0 0 1 0-12h6z',
  rotate: 'M12 5V1L7 6l5 5V7a5 5 0 1 1-5 5H4a8 8 0 1 0 8-8z',
  remove:
    'M5.500 3.500L12 10l6.500-6.500 2 2L14 12l6.500 6.500-2 2L12 14l-6.500 6.500-2-2L10 12 3.500 5.500z',
  pause: 'M6 4h4v16H6z M14 4h4v16h-4z',
  play: 'M7 4l13 8-13 8z',
  lock: 'M5 10h14v11H5z M7.500 10V7a4.500 4.500 0 0 1 9 0v3H14V7a2 2 0 0 0-4 0v3z M11 14h2v4h-2z',
  close:
    'M5.500 3.500L12 10l6.500-6.500 2 2L14 12l6.500 6.500-2 2L12 14l-6.500 6.500-2-2L10 12 3.500 5.500z',
  plus: 'M10.500 4h3v6.500H20v3h-6.500V20h-3v-6.500H4v-3h6.500z',
  minus: 'M4 10.500h16v3H4z',
  topUp: `M10.500 2h3v4.500H18v3h-4.500V14h-3V9.500H6v-3h4.500z ${TRAY}`,
  rig: `${BRACKETS} M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z`,
  unrig: `${BRACKETS} M8 10.800h8v2.400H8z`,
  retire: 'M4 4h8v2.500H6.500v11H12V20H4z M14 7l5 5-5 5v-3.500H9v-3h5z',
  breed:
    'M12 21l-8-7.500C1.500 11 2 7 5.500 5.500 8 4.500 10.500 5.500 12 8c1.500-2.500 4-3.500 6.500-2.500C22 7 22.500 11 20 13.500z',
  burrow: 'M2 20v-6a10 10 0 0 1 20 0v6z M7 20v-5a5 5 0 0 1 10 0v5z',
  trap: 'M3 6h18v14H3z M5 8v10h14V8z M8 8h1.500v10H8z M11.250 8h1.500v10h-1.500z M14.500 8H16v10h-1.500z M9 3h6v3H9z',
  egg: 'M12 2c4 0 7 6 7 11a7 7 0 0 1-14 0c0-5 3-11 7-11z',

  // systems
  ship: 'M12 2c3 3 4 7 4 11l3 3v3l-4-1.500L12 22l-3-4.500L5 19v-3l3-3c0-4 1-8 4-11z M12 8a1.800 1.800 0 1 0 0 3.600 1.800 1.800 0 0 0 0-3.600z',
  shield: 'M12 2l8 3v6c0 5-3.500 9-8 11-4.500-2-8-6-8-11V5z',
  essence: 'M12 2l2.500 7.500L22 12l-7.500 2.500L12 22l-2.500-7.500L2 12l7.500-2.500z',
  tribute: 'M5 3h14v18H5z M8 7h8v1.500H8z M8 11h8v1.500H8z M8 15h5v1.500H8z',
  clock: `${CIRCLE} M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16z M11 7h2v5.500l3 2-1 1.500-4-2.800z`,
  warning: 'M12 2L23 21H1z M11 9h2v6h-2z M11 16.500h2v2h-2z',
  save: 'M4 3h13l3 3v15H4z M7 5v5h9V5z M7 13h10v6H7z',
  info: `${CIRCLE} M11 10.500h2V17h-2z M11 7h2v2h-2z`,

  // ledger stamps
  grace: 'M6 2h12v3.500L13.500 12 18 18.500V22H6v-3.500L10.500 12 6 5.500z',
  standing: DIAMOND_RING,
  notice: `${DIAMOND_RING} M12 4.500L4.500 12 12 19.500z`,
  levy: 'M12 1l3 11-3 3-3-3z M7 15h10v2.500H7z M10.800 17.500h2.400V23h-2.400z',
  lockdown: BARRED,

  // planets
  planetEmber: 'M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-2 1-3.500 2-4.500 0 2 1 2.500 2 2.500 0-4-1-6 2-10z',
  planetMire:
    'M12 3a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z M6.500 12a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z M17.500 12a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7z',
  planetRime: 'M12 2l8.700 5v10L12 22l-8.700-5V7z M12 6L6.800 9v6l5.200 3 5.200-3V9z M12 9l3 3-3 3-3-3z',
} as const satisfies Record<string, string>

export type IconName = keyof typeof SHAPES

/** Icon for an item id; unknown ids get the question mark. */
export function itemIconName(id: string): IconName {
  switch (id) {
    case 'coal':
    case 'ore':
    case 'spores':
    case 'ingot':
    case 'cloth':
    case 'fuel':
    case 'seal':
    case 'resin':
    case 'censer':
    case 'salt':
    case 'shroud':
    case 'reliquary':
      return id
    default:
      return 'noRecipe'
  }
}
