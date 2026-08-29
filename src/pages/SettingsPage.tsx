import { Download, FileUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Button, ConfirmDialog, EmptyState } from '../components/ui'
import { useTimeRadarData } from '../hooks/useTimeRadarData'
import type { RadarEvent, TimeRadarData } from '../models/types'
import { downloadData, parseTimeRadarImport } from '../services/storage'
import { toDateText } from '../utils/dates'

export function SettingsPage({ onAdd, onEdit }: { onAdd: () => void; onEdit: (event: RadarEvent) => void }) {
  const app = useTimeRadarData()
  const [icsInput, setIcsInput] = useState(app.data.settings.icsUrl)
  const [deleting, setDeleting] = useState<RadarEvent>()
  const [clearing, setClearing] = useState(false)
  const [pendingImport, setPendingImport] = useState<TimeRadarData>()
  const fileRef = useRef<HTMLInputElement>(null)
  const icsRef = useRef<HTMLInputElement>(null)
  useEffect(() => setIcsInput(app.data.settings.icsUrl), [app.data.settings.icsUrl])

  const importFile = async (file?: File) => {
    if (!file) return
    const parsed = parseTimeRadarImport(await file.text())
    if (!parsed.ok) app.showToast(parsed.reason === 'json' ? '导入失败：不是有效的 JSON 文件' : '导入失败：schema 与 Time Radar 不兼容', 'error')
    else setPendingImport(parsed.data)
    if (fileRef.current) fileRef.current.value = ''
  }

  return <div className="settings-shell"><header className="settings-page-header"><span className="settings-eyebrow">PREFERENCES</span><h1>设置</h1><p>管理日历数据源、本地事件与数据备份。</p></header>
    <section className="settings-card"><h2>谷歌日历 ICS</h2><p>地址会保存在当前浏览器中，并通过独立的服务端代理读取。</p><div className="settings-field-stack"><input ref={icsRef} className="ics-input settings-input" type="url" value={icsInput} onChange={event => setIcsInput(event.target.value)} placeholder="粘贴 https:// 开头的谷歌日历 ICS 地址" aria-invalid={app.error === '请输入 ICS 地址' || undefined} aria-describedby={app.error ? 'ics-error' : undefined} /><div className="settings-btn-row"><Button onClick={() => { if (!app.loadCalendar(icsInput)) icsRef.current?.focus() }} disabled={app.loading}>{app.loading ? '加载中...' : '加载日历'}</Button><Button variant="secondary" onClick={app.clearCalendar} disabled={app.loading}>清除 ICS</Button></div></div>{app.error && <div className="status-card error settings-status" id="ics-error">{app.error}</div>}{app.loading && <div className="status-card settings-status">正在同步谷歌日历...</div>}</section>
    <section className="settings-card"><div className="settings-section-top"><div><h2>手动事件</h2><p>{app.manualEvents.length} 个本地事件</p></div><Button variant="secondary" className="settings-add-btn" onClick={onAdd}><Plus size={17} />添加</Button></div>{app.manualEvents.length === 0 ? <EmptyState className="empty-manual" title="暂无手动事件" description="使用添加按钮建立第一个本地事件。" /> : <div className="manual-settings-list">{app.manualEvents.map(event => <div key={event.id} className="manual-item"><div className="manual-item-main"><div className="manual-item-title">{event.title}</div><div className="manual-item-meta"><span>{event.rawStartInput || toDateText(event.start)}</span><span className="meta-sep">→</span><span>{event.rawEndInput || toDateText(event.displayEnd)}</span></div></div><div className="manual-item-actions"><button className="mini-btn" onClick={() => onEdit(event)}>编辑</button><button className="mini-btn danger" onClick={() => setDeleting(event)}>删除</button></div></div>)}</div>}</section>
    <section className="settings-card"><h2>数据管理</h2><p>导出文件包含 schemaVersion、ICS 设置、手动事件和当前日历快照。</p><div className="settings-btn-row"><Button variant="secondary" onClick={() => downloadData(app.data)}><Download size={17} />导出 JSON</Button><Button variant="secondary" onClick={() => fileRef.current?.click()}><FileUp size={17} />导入 JSON</Button><input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={event => void importFile(event.target.files?.[0])} /></div></section>
    <section className="settings-card danger-zone"><h2>危险操作</h2><p>清空会删除当前浏览器中的全部 Time Radar 数据。</p><Button variant="danger" onClick={() => setClearing(true)}><Trash2 size={17} />清空全部数据</Button></section>
    {pendingImport && <ConfirmDialog title="导入并覆盖全部数据？" description={`这会原子替换当前 ICS 设置、${app.data.manualEvents.length} 个手动事件和 ${app.data.googleEvents.length} 个日历快照事件。取消不会修改现有数据。`} confirmText="覆盖并导入" danger onClose={() => setPendingImport(undefined)} onConfirm={() => { app.importData(pendingImport); setIcsInput(pendingImport.settings.icsUrl); setPendingImport(undefined) }} />}
    {deleting && <ConfirmDialog title={`删除“${deleting.title}”？`} description="该手动事件会从当前浏览器中永久删除。" confirmText="删除事件" danger onClose={() => setDeleting(undefined)} onConfirm={() => { app.deleteManualEvent(deleting.id); setDeleting(undefined) }} />}
    {clearing && <ConfirmDialog title="清空全部数据？" description="此操作无法撤销。建议先导出 JSON 备份。" confirmText="全部清空" danger onClose={() => setClearing(false)} onConfirm={() => { app.clearAll(); setIcsInput(''); setClearing(false) }} />}
  </div>
}
