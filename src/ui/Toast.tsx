// Toast: one short message at the bottom of the screen (reject reasons, placed / removed /
// undone feedback). The live region is always mounted so screen readers announce changes; it
// is not interactive and clears itself after a few seconds. Fixed overlay: it never shifts layout.

import type { Toast as ToastData } from './uiState.ts'

export default function Toast({ toast }: { toast: ToastData | null }) {
  return (
    <div className="toast-host" role="status" aria-live="polite">
      {toast !== null && (
        <p key={toast.id} className={`toast toast-${toast.tone}`}>
          <span aria-hidden="true">{toast.tone === 'bad' ? '⚠' : 'ℹ'}</span> {toast.text}
        </p>
      )}
    </div>
  )
}
