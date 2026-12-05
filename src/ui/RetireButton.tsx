// Retire with the two-step destructive confirm (UI_DESIGN section 4): the first press relabels the
// button "Confirm retire?" for 4 seconds, the second press retires. Disabled with the reason shown
// by the caller; it uses aria-disabled so the reason stays reachable.

import { useEffect, useRef, useState } from 'react'
import Icon from './Icon.tsx'

export const CONFIRM_MS = 4000

export default function RetireButton({
  essence,
  reason,
  onConfirm,
}: {
  essence: number
  reason: string | null
  onConfirm: () => void
}) {
  const [armed, setArmed] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current)
    },
    [],
  )
  const disabled = reason !== null
  const press = (): void => {
    if (disabled) return
    if (armed) {
      if (timer.current !== null) clearTimeout(timer.current)
      setArmed(false)
      onConfirm()
      return
    }
    setArmed(true)
    timer.current = setTimeout(() => setArmed(false), CONFIRM_MS)
  }
  return (
    <button
      type="button"
      className="btn btn-danger"
      aria-disabled={disabled}
      title={reason ?? undefined}
      onClick={press}
      onBlur={() => setArmed(false)}
    >
      <span className="btn-main">
        <Icon name="retire" /> {armed ? 'Confirm retire?' : 'Retire'}
      </span>
      <span className="btn-sub">
        +<span className="num">{essence}</span> essence
      </span>
    </button>
  )
}
