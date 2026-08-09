import type { ButtonHTMLAttributes, ReactNode } from 'react'

export function Button({ variant = 'primary', className = '', children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger'; children: ReactNode }) {
  return <button className={`ics-btn ${variant === 'secondary' ? 'ghost' : ''} ${variant === 'danger' ? 'danger-button' : ''} ${className}`} {...props}>{children}</button>
}

export function EmptyState({ title, description, className = '' }: { title: string; description?: string; className?: string }) {
  return <div className={`empty-state ${className}`}><strong>{title}</strong>{description && <p>{description}</p>}</div>
}

export function ConfirmDialog({ title, description, confirmText, danger = false, onClose, onConfirm }: { title: string; description: string; confirmText: string; danger?: boolean; onClose: () => void; onConfirm: () => void }) {
  return <div className="modal-backdrop" role="presentation" onClick={onClose}><div className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={event => event.stopPropagation()}><h3 id="confirm-title">{title}</h3><p>{description}</p><div className="confirm-dialog-actions"><Button variant="secondary" onClick={onClose}>取消</Button><Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm}>{confirmText}</Button></div></div></div>
}
