import { X } from 'lucide-react'
import { useEffect, useState, type MouseEvent } from 'react'
import { createManualEventPayload, validateManualEvent } from '../domain/manualEvents'
import { useTimeRadarData } from '../hooks/useTimeRadarData'
import type { RadarEvent } from '../models/types'
import { toDateText } from '../utils/dates'
import { Button } from './ui'

export function QuickAddSheet({ open, editingEvent, onClose }: { open: boolean; editingEvent?: RadarEvent; onClose: () => void }) {
  const { saveManualEvent } = useTimeRadarData()
  const [title, setTitle] = useState('')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [error, setError] = useState('')

  const reset = () => { setTitle(''); setStartDate(''); setEndDate(''); setError('') }
  useEffect(() => {
    if (!open) return
    setTitle(editingEvent?.title ?? '')
    setStartDate(editingEvent?.rawStartInput ?? (editingEvent ? toDateText(editingEvent.start) : ''))
    setEndDate(editingEvent?.rawEndInput ?? (editingEvent ? toDateText(editingEvent.displayEnd) : ''))
    setError('')
  }, [editingEvent, open])

  const close = () => { reset(); onClose() }
  const save = () => {
    const input = { title, startDate, endDate }
    const validation = validateManualEvent(input)
    if (!validation.ok) { setError(validation.message); return }
    saveManualEvent(createManualEventPayload(input, editingEvent?.id))
    close()
  }
  const stop = (event: MouseEvent) => event.stopPropagation()

  return <div className={`sheet-overlay ${open ? 'open' : ''}`} onClick={event => { stop(event); close() }} aria-hidden={!open}><div className={`quick-sheet ${open ? 'open' : ''}`} onClick={stop}><div className="sheet-grabber" /><div className="sheet-head"><div><div className="sheet-title">{editingEvent ? '编辑事件' : '添加事件'}</div><div className="sheet-subtitle">快速添加仅包含日期的本地事件。</div></div><button className="sheet-close-btn" onClick={close} aria-label="关闭添加事件面板"><X size={20} /></button></div><div className="sheet-body"><div className="sheet-field"><label className="field-label" htmlFor="manual-title">事件名称</label><input id="manual-title" className="ics-input sheet-input" type="text" value={title} onChange={event => setTitle(event.target.value)} placeholder="事件名称" /></div><div className="sheet-two-col"><div className="sheet-field"><label className="field-label" htmlFor="manual-start">开始日期</label><input id="manual-start" className="ics-input sheet-input" type="date" value={startDate} onChange={event => setStartDate(event.target.value)} /></div><div className="sheet-field"><label className="field-label" htmlFor="manual-end">结束日期</label><input id="manual-end" className="ics-input sheet-input" type="date" value={endDate} onChange={event => setEndDate(event.target.value)} /></div></div>{editingEvent && <div className="status-card">正在编辑所选手动事件</div>}{error && <div className="status-card error">{error}</div>}<div className="sheet-actions"><Button className="sheet-btn-primary" onClick={save}>{editingEvent ? '保存更改' : '添加事件'}</Button><Button variant="secondary" className="sheet-btn-secondary" onClick={close}>{editingEvent ? '取消编辑' : '取消'}</Button></div></div></div></div>
}
