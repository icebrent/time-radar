import { CalendarClock } from 'lucide-react'
import { useCallback, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { useModalDialog } from '../hooks/useModalDialog'

export function Button({ variant = 'primary', className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger'; children: ReactNode }) {
  return <button className={`series-button series-button--${variant} ${className}`} {...props}>{children}</button>
}

export function EmptyState({ title, description, icon, action, className = '' }: { title: string; description?: string; icon?: ReactNode; action?: ReactNode; className?: string }) {
  return <div className={`empty-state ${className}`}><span className="empty-state-icon">{icon ?? <CalendarClock size={24} aria-hidden="true" />}</span><h3>{title}</h3>{description && <p>{description}</p>}{action}</div>
}

export function ConfirmDialog({ title, description, confirmText, danger = false, onClose, onConfirm }: { title: string; description: string; confirmText: string; danger?: boolean; onClose: () => void; onConfirm: () => void }) {
  const close = useCallback(onClose, [onClose])
  const { dialogRef, titleId } = useModalDialog(close)
  return <div className="modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) close() }}><section ref={dialogRef} className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-modal-dialog><h3 id={titleId}>{title}</h3><p>{description}</p><div className="confirm-dialog-actions"><Button variant="secondary" onClick={close}>取消</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmText}</Button></div></section></div>
}
