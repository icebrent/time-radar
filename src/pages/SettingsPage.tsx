import { Download, FileUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, ConfirmDialog, EmptyState } from '../components/ui'
import { useTimeRadarData } from '../hooks/useTimeRadarData'
import { validateCalendarInput } from '../domain/calendarUrl'
import type { RadarEvent, TimeRadarData } from '../models/types'
import { downloadData, parseTimeRadarImport } from '../services/storage'
import { toDateText } from '../utils/dates'

export function SettingsPage({ onAdd, onEdit }: { onAdd: () => void; onEdit: (event: RadarEvent) => void }) {
  const app = useTimeRadarData()
  const [icsInput, setIcsInput] = useState(app.data.settings.icsUrl)
  const [fieldError, setFieldError] = useState('')
  const [deleting, setDeleting] = useState<RadarEvent>()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [pendingImport, setPendingImport] = useState<TimeRadarData>()
  const [importOpen, setImportOpen] = useState(false)
  const [readingImport, setReadingImport] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)
  const icsRef = useRef<HTMLInputElement>(null)
  useEffect(() => setIcsInput(app.data.settings.icsUrl), [app.data.settings.icsUrl])

  const importFile = async (file?: File) => {
    if (!file) return
    setReadingImport(true)
    try {
      const parsed = parseTimeRadarImport(await file.text())
      if (!parsed.ok) app.showToast(parsed.reason === 'json' ? '导入失败：不是有效的 JSON 文件，请选择 Time Radar 导出的备份。' : '导入失败：schema 与 Time Radar 不兼容，请选择 schemaVersion: 1 的备份。', 'error')
      else { setPendingImport(parsed.data); setImportOpen(true) }
    } catch {
      app.showToast('导入失败：无法读取文件，请检查文件是否可访问后重新选择。', 'error')
    } finally {
      setReadingImport(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const loadCalendar = () => {
    const validation = validateCalendarInput(icsInput)
    setFieldError(validation)
    if (validation) { icsRef.current?.focus(); return }
    app.loadCalendar(icsInput)
  }

  const exportData = () => {
    try { downloadData(app.data) }
    catch { app.showToast('导出失败：无法创建下载文件，请重试。', 'error') }
  }

  return <div className="settings-shell">
    <header className="settings-page-header"><span className="settings-eyebrow">PREFERENCES</span><h1>设置</h1><p>管理日历数据源、本地事件与数据备份。</p></header>
    <section className="settings-card">
      <h2>谷歌日历 ICS</h2><p>地址会保存在当前浏览器中，并通过独立的服务端代理读取。</p>
      <div className="settings-field-stack">
        <label className="field-label" htmlFor="calendar-ics-url">日历 ICS 地址</label>
        <input ref={icsRef} id="calendar-ics-url" className="ics-input settings-input" type="url" value={icsInput} onChange={event => { setIcsInput(event.target.value); setFieldError('') }} placeholder="https://calendar.google.com/…/basic.ics" aria-invalid={!!fieldError || undefined} aria-describedby={fieldError ? 'ics-field-error' : 'ics-url-hint'} />
        <p id="ics-url-hint" className="field-hint">使用 Google Calendar 的 HTTPS ICS 地址，不含登录凭据或自定义端口。</p>
        {fieldError && <div className="status-card error" id="ics-field-error" role="alert">{fieldError}</div>}
        <div className="settings-btn-row"><Button onClick={loadCalendar} disabled={app.loading}>{app.loading ? '加载中...' : '加载日历'}</Button><Button variant="secondary" onClick={app.clearCalendar} disabled={app.loading}>清除 ICS</Button></div>
      </div>
      {app.error && <div className="status-card error settings-status" role="alert">{app.error}</div>}
      {app.loading && <div className="status-card settings-status" role="status">正在同步谷歌日历...</div>}
    </section>
    <section className="settings-card"><div className="settings-section-top"><div><h2>手动事件</h2><p>{app.manualEvents.length} 个本地事件</p></div><Button variant="secondary" className="settings-add-btn" onClick={onAdd}><Plus size={17} />添加</Button></div>
      {app.manualEvents.length === 0 ? <EmptyState className="empty-manual" title="暂无手动事件" description="使用添加按钮建立第一个本地事件。" /> : <div className="manual-settings-list">{app.manualEvents.map(event => <div key={event.id} className="manual-item"><div className="manual-item-main"><div className="manual-item-title" lang="ja">{event.title}</div><div className="manual-item-meta"><span>{event.rawStartInput || toDateText(event.start)}</span><span className="meta-sep">→</span><span>{event.rawEndInput || toDateText(event.displayEnd)}</span></div></div><div className="manual-item-actions"><button className="mini-btn" onClick={() => onEdit(event)}>编辑</button><button className="mini-btn danger" onClick={() => { setDeleting(event); setDeleteOpen(true) }}>删除</button></div></div>)}</div>}
    </section>
    <section className="settings-card"><h2>数据管理</h2><p>导出文件包含 schemaVersion、ICS 设置、手动事件和当前日历快照。</p><div className="settings-btn-row"><Button variant="secondary" onClick={exportData} disabled={!app.canExport}><Download size={17} />导出 JSON</Button><Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={readingImport || importOpen}><FileUp size={17} />{readingImport ? '读取中...' : '导入 JSON'}</Button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => void importFile(event.target.files?.[0])} /></div></section>
    <section className="settings-card danger-zone"><h2>危险操作</h2><p>清空会删除当前浏览器中的全部 Time Radar 数据。</p><Button variant="danger" onClick={() => setClearing(true)}><Trash2 size={17} />清空全部数据</Button></section>
    {pendingImport && <ConfirmDialog open={importOpen} title="导入并覆盖全部数据？" description={`这会原子替换当前 ICS 设置、${app.data.manualEvents.length} 个手动事件和 ${app.data.googleEvents.length} 个日历快照事件。取消不会修改现有数据。`} confirmText="覆盖并导入" danger onClose={() => setImportOpen(false)} onConfirm={() => { if (app.importData(pendingImport)) { setFieldError(''); setImportOpen(false) } }} />}
    {deleting && <ConfirmDialog open={deleteOpen} title={<>删除“<span lang="ja">{deleting.title}</span>”？</>} description="该手动事件会从当前浏览器中永久删除。" confirmText="删除事件" danger onClose={() => setDeleteOpen(false)} onConfirm={() => { if (app.deleteManualEvent(deleting.id)) setDeleteOpen(false) }} />}
    <ConfirmDialog open={clearing} title="清空全部数据？" description="此操作无法撤销。建议先导出 JSON 备份。" confirmText="全部清空" danger onClose={() => setClearing(false)} onConfirm={() => { if (app.clearAll()) { setFieldError(''); setClearing(false) } }} />
  </div>
}
