// Browser file helpers for the save UI (Step 21): copy text, download text as a file, read a chosen
// file as text. Thin DOM wrappers; every failure is reported as a boolean or an error value, never thrown.

import { MAX_SAVE_CHARS } from '../persist/save.ts'

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function downloadText(text: string, filename: string): boolean {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.append(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return true
  } catch {
    return false
  }
}

export async function readFileText(file: File): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  if (file.size > MAX_SAVE_CHARS * 2) return { ok: false, reason: 'that file is too large to be a save' }
  try {
    return { ok: true, text: await file.text() }
  } catch {
    return { ok: false, reason: 'the file could not be read' }
  }
}

/** File name for an exported save, e.g. `tithe-engine-save-2026-12-06.json`. */
export function saveFileName(now: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0')
  return `tithe-engine-save-${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}.json`
}
