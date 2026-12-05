// Toast: one short message at the bottom of the screen (reject reasons, removed / undone
// feedback, later the Assessors' notices). The live region is always mounted so screen readers
// announce changes; it is not interactive and clears itself (3.2 s, ledger voice 6 s). Fixed
// overlay: it never shifts layout. Game voice = chitin plate with a tone bar and icon; ledger
// voice = the Assessors' plate (ink on near-black, hairline double rules, small-caps header).

import type { IconName } from './art/shapes.ts'
import Icon from './Icon.tsx'
import type { Toast as ToastData } from './uiState.ts'

const TONE_ICON: Record<ToastData['tone'], IconName> = { bad: 'warning', info: 'info', good: 'ok' }

export default function Toast({ toast }: { toast: ToastData | null }) {
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {toast !== null && (
        <p key={toast.id} className={`toast toast-${toast.tone} toast-${toast.voice}`}>
          {toast.voice === 'ledger' ? (
            <>
              <span className="toast-head">Assessors&apos; notice</span>
              <span className="toast-text">{toast.text}</span>
            </>
          ) : (
            <>
              <Icon name={TONE_ICON[toast.tone]} size={16} />
              <span className="toast-text">{toast.text}</span>
            </>
          )}
        </p>
      )}
    </div>
  )
}
