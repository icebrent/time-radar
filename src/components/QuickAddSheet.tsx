import { X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { createManualEventPayload, isManualEventDraftDirty, validateManualEvent } from '../domain/manualEvents'
import { useModalDialog } from '../hooks/useModalDialog'
import { useTimeRadarData } from '../hooks/useTimeRadarData'
import type { RadarEvent } from '../models/types'
import { toDateText } from '../utils/dates'
import { Button, ConfirmDialog } from './ui'
import { useOverlayPresence } from '../hooks/useOverlayPresence'
import { useVisualViewport } from '../hooks/useVisualViewport'

export function QuickAddSheet({ open, editingEvent, onClose }: { open: boolean; editingEvent?: RadarEvent; onClose: () => void }) {
  const { saveManualEvent, canEdit, storageError } = useTimeRadarData()
  const { present, exiting } = useOverlayPresence(open)
  const viewport = useVisualViewport(present)
  const [title, setTitle] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')
  const [discarding, setDiscarding] = useState(false)
  const titleRef = useRef<HTMLInputElement>(null)
  const startRef = useRef<HTMLInputElement>(null)
  const endRef = useRef<HTMLInputElement>(null)
  const initial = useMemo(() => ({
    title: editingEvent?.title ?? '',
    startDate: editingEvent?.rawStartInput ?? (editingEvent ? toDateText(editingEvent.start) : ''),
    endDate: editingEvent?.rawEndInput ?? (editingEvent ? toDateText(editingEvent.displayEnd) : ''),
  }), [editingEvent])

  useEffect(() => {
    if (!open) return
    setTitle(initial.title)
    setStartDate(initial.startDate)
    setEndDate(initial.endDate)
    setError('')
    setDiscarding(false)
  }, [initial, open])

  const dirty = isManualEventDraftDirty({ title, startDate, endDate }, initial)
  const close = useCallback(() => { setDiscarding(false); onClose() }, [onClose])
  const requestClose = useCallback(() => { if (!open) return; if (dirty) setDiscarding(true); else close() }, [close, dirty, open])
  const { dialogRef, titleId } = useModalDialog(requestClose, titleRef, present)

  const save = async () => {
    const input = { title, startDate, endDate }
    const validation = validateManualEvent(input)
    if (!validation.ok) {
      setError(validation.message)
      if (!title.trim() || title.trim().length > 36) titleRef.current?.focus()
      else if (!startDate || Number.isNaN(new Date(`${startDate}T00:00:00`).getTime())) startRef.current?.focus()
      else endRef.current?.focus()
      return
    }
    setError('')
    if (await saveManualEvent(createManualEventPayload(input, editingEvent?.id))) close()
  }
  const stop = (event: MouseEvent) => event.stopPropagation()

  if (!present) return null
  const invalidTitle = !!error && (!title.trim() || title.trim().length > 36)
  const invalidStart = !!error && !invalidTitle && (!startDate || Number.isNaN(new Date(`${startDate}T00:00:00`).getTime()))
  const invalidEnd = !!error && !invalidTitle && !invalidStart
  return <>
    <div className={`sheet-overlay open ${exiting ? 'exiting' : ''}`} style={{ top: viewport.top, height: viewport.height, bottom: 'auto' }} onMouseDown={event => { if (event.target === event.currentTarget) requestClose() }}>
      <section ref={dialogRef} className="quick-sheet open" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} data-modal-dialog onMouseDown={stop} {...(exiting || discarding ? { inert: '' } : {})}>
        <div className="sheet-grabber" />
        <div className="sheet-head"><div><h2 className="sheet-title" id={titleId}>{editingEvent ? '编辑事件' : '添加事件'}</h2><div className="sheet-subtitle">快速添加仅包含日期的本地事件。</div></div><button type="button" className="sheet-close-btn" onClick={requestClose} aria-label="关闭添加事件面板"><X size={20} /></button></div>
        <div className="sheet-body">
          <div className="sheet-field"><label className="field-label" htmlFor="manual-title">事件名称</label><input ref={titleRef} id="manual-title" lang="ja" className="ics-input sheet-input" type="text" value={title} maxLength={36} onChange={event => setTitle(event.target.value)} placeholder="事件名称" aria-invalid={invalidTitle || undefined} aria-describedby={invalidTitle ? 'manual-event-error' : undefined} /></div>
          <div className="sheet-two-col"><div className="sheet-field"><label className="field-label" htmlFor="manual-start">开始日期</label><input ref={startRef} id="manual-start" className="ics-input sheet-input" type="date" value={startDate} onChange={event => setStartDate(event.target.value)} aria-invalid={invalidStart || undefined} aria-describedby={invalidStart ? 'manual-event-error' : undefined} /></div><div className="sheet-field"><label className="field-label" htmlFor="manual-end">结束日期</label><input ref={endRef} id="manual-end" className="ics-input sheet-input" type="date" value={endDate} onChange={event => setEndDate(event.target.value)} aria-invalid={invalidEnd || undefined} aria-describedby={invalidEnd ? 'manual-event-error' : undefined} /></div></div>
          {editingEvent && <div className="status-card">正在编辑所选手动事件</div>}
          {error && <div className="status-card error" id="manual-event-error">{error}</div>}
          {!canEdit && <div role="alert" className="status-card error">{storageError}</div>}
          <div className="sheet-actions"><Button className="sheet-btn-primary" disabled={!canEdit} onClick={save}>{editingEvent ? '保存更改' : '添加事件'}</Button><Button variant="secondary" className="sheet-btn-secondary" onClick={requestClose}>{editingEvent ? '取消编辑' : '取消'}</Button></div>
        </div>
      </section>
    </div>
    <ConfirmDialog open={discarding} title="放弃未保存的更改？" description="关闭后，本次在快速添加中填写的内容不会保留。" confirmText="放弃更改" danger onClose={() => setDiscarding(false)} onConfirm={close} />
  </>
}
