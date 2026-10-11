import { CalendarClock } from 'lucide-react'
import { useCallback, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'
import { useOverlayPresence } from '../hooks/useOverlayPresence'
import { useVisualViewport } from '../hooks/useVisualViewport'

export function Button({ variant = 'primary', className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger'; children: ReactNode }) {
  return <button className={`series-button series-button--${variant} ${className}`} {...props}>{children}</button>
}

export function EmptyState({ title, description, icon, action, className = '' }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return <div className={`empty-state ${className}`}><span className="empty-state-icon">{icon ?? <CalendarClock size={24} aria-hidden="true" />}</span><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>
}

export function ConfirmDialog({ open = true, title, description, confirmText, danger = false, onClose, onConfirm }: { open?: boolean; title: ReactNode; description: string; confirmText: string; danger?: boolean; onClose: () => void; onConfirm: () => void }) {
  const { present, exiting } = useOverlayPresence(open)
  const viewport = useVisualViewport(present)
  const close = useCallback(onClose, [onClose])
  const { dialogRef, titleId } = useModalDialog(() => { if (open) close() }, undefined, present)
  if (!present) return null
  return <div className={`modal-backdrop ${exiting ? 'exiting' : ''}`} style={{ top: viewport.top, height: viewport.height, bottom: 'auto' }} role="presentation" onMouseDown={event => { if (open && event.target === event.currentTarget) close() }}><section ref={dialogRef} className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-modal-dialog><h3 id={titleId}>{title}</h3><p>{description}</p><div className="confirm-dialog-actions"><Button variant="secondary" disabled={exiting} onClick={close}>取消</Button><Button variant={danger ? 'danger' : 'primary'} disabled={exiting} onClick={onConfirm}>{confirmText}</Button></div></section></div>
}
