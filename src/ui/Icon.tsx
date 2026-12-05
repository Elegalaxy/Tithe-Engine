// <Icon name size title?>: an SVG from `art/shapes.ts` in currentColor. Decorative (hidden from
// screen readers) unless a title is given.

import { SHAPES } from './art/shapes.ts'
import type { IconName } from './art/shapes.ts'

export default function Icon({ name, size = 16, title }: { name: IconName; size?: number; title?: string }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      fillRule="evenodd"
      role={title === undefined ? undefined : 'img'}
      aria-hidden={title === undefined ? true : undefined}
      aria-label={title}
      focusable="false"
    >
      <path d={SHAPES[name]} />
    </svg>
  )
}
