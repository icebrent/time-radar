import { X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { ToastMessage } from '../models/types'
import { useOverlayPresence } from '../hooks/useOverlayPresence'

export function Toast({ toast, onDismiss }: { toast: ToastMessage; onDismiss: () => void }) {
  const [open, setOpen] = useState(true)
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const [hidden, setHidden] = useState(document.hidden)
  const remaining = useRef(5000)
  const { present, exiting } = useOverlayPresence(open)

  useEffect(() => {
    const changed = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', changed)
    return () => document.removeEventListener('visibilitychange', changed)
  }, [])
  useEffect(() => {
    if (!open || hovered || focused || hidden) return
    const started = Date.now()
    const timer = window.setTimeout(() => setOpen(false), remaining.current)
    return () => { window.clearTimeout(timer); remaining.current = Math.max(0, remaining.current - (Date.now() - started)) }
  }, [open, hovered, focused, hidden])
  useEffect(() => { if (!present) onDismiss() }, [onDismiss, present])

  if (!present) return null
  return <div className={`toast toast--${toast.kind} ${exiting ? 'exiting' : ''}`} role={toast.kind === 'error' ? 'alert' : 'status'} aria-live={toast.kind === 'error' ? 'assertive' : 'polite'} aria-atomic="true" onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)} onFocusCapture={() => setFocused(true)} onBlurCapture={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false) }}>
    <span>{toast.message}</span><button type="button" disabled={exiting} onClick={() => setOpen(false)} aria-label="关闭提示"><X size={17} /></button>
  </div>
}
