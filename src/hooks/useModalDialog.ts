import { useEffect, useId, useRef, type RefObject } from 'react'

const focusableSelector = [
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[href]',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

let openModalCount = 0
let previousBodyOverflow = ''

export function useModalDialog<T extends HTMLElement = HTMLElement>(onClose: () => void, initialFocus?: RefObject<HTMLElement | null>, active = true) {
  const dialogRef = useRef<T>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const titleId = useId()

  useEffect(() => {
    if (!active) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    if (openModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow
      document.body.style.overflow = 'hidden'
    }
    openModalCount += 1

    const dialog = dialogRef.current
    const focusInitial = () => {
      const target = initialFocus?.current ?? dialog?.querySelector<HTMLElement>('[data-autofocus], input:not([disabled]), button:not([disabled])') ?? dialog
      target?.focus()
    }
    focusInitial()

    const keydown = (event: KeyboardEvent) => {
      const current = dialogRef.current
      if (!current) return
      const dialogs = [...document.querySelectorAll<HTMLElement>('[data-modal-dialog]')]
      if (dialogs.at(-1) !== current) return
      if (event.key === 'Escape') {
        event.preventDefault()
        onCloseRef.current()
        return
      }
      if (event.key !== 'Tab') return
      const focusable = [...current.querySelectorAll<HTMLElement>(focusableSelector)].filter(element => !element.hidden && element.getClientRects().length > 0)
      if (!focusable.length) { event.preventDefault(); current.focus(); return }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!current.contains(document.activeElement)) { event.preventDefault(); (event.shiftKey ? last : first).focus() }
      else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus() }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus() }
    }
    const containFocus = (event: FocusEvent) => {
      const current = dialogRef.current
      if (!current || [...document.querySelectorAll('[data-modal-dialog]')].at(-1) !== current) return
      if (event.target instanceof Node && !current.contains(event.target)) focusInitial()
    }
    document.addEventListener('keydown', keydown)
    document.addEventListener('focusin', containFocus)
    return () => {
      document.removeEventListener('keydown', keydown)
      document.removeEventListener('focusin', containFocus)
      openModalCount = Math.max(0, openModalCount - 1)
      if (openModalCount === 0) document.body.style.overflow = previousBodyOverflow
      const remaining = [...document.querySelectorAll<HTMLElement>('[data-modal-dialog]')].filter(element => element !== dialog).at(-1)
      if (opener?.isConnected && (!remaining || remaining.contains(opener))) opener.focus()
      else remaining?.querySelector<HTMLElement>(focusableSelector)?.focus()
    }
  }, [active, initialFocus])

  return { dialogRef, titleId }
}
