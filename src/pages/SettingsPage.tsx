import { Eye, EyeOff, Clipboard, Download, FileUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button, ConfirmDialog, EmptyState } from '../components/ui'
import { useTimeRadarData } from '../hooks/useTimeRadarData'
import { validateCalendarInput } from '../domain/calendarUrl'
import type { RadarEvent } from '../models/types'
import { BackupError, createBackupFile, decodeBackup, downloadBackup, toBackupCode, MAX_CODE_LENGTH, readBackupFile, type BackupEnvelope } from '../services/backup'
import { toDateText } from '../utils/dates'

type SettingsProps = { onAdd: () => void; onEdit: (event: RadarEvent) => void }

export function SettingsPage(props: SettingsProps) {
  const { privacyEpoch, blocked } = useTimeRadarData()
  // Drop sensitive drafts on source change, restore, reset or a stale tab.
  return <SettingsForm key={privacyEpoch + ':' + blocked} {...props} />
}

function SettingsForm({ onAdd, onEdit }: SettingsProps) {
  const app = useTimeRadarData()
  const savedUrl = app.blocked ? '' : app.data.settings.icsUrl
  const [draft, setDraft] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(false)
  const icsInput = draft ?? savedUrl
  const generation = useRef(0)
  const [fieldError, setFieldError] = useState('')
  const [deleting, setDeleting] = useState<RadarEvent>()
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [clearing, setClearing] = useState(false)
  const [pendingImport, setPendingImport] = useState<BackupEnvelope>()
  const [importOpen, setImportOpen] = useState(false)
  const [readingImport, setReadingImport] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [code, setCode] = useState('')
  const [exportedCode, setExportedCode] = useState('')
  const [backupError, setBackupError] = useState('')
  const codeRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const icsRef = useRef<HTMLInputElement>(null)
  useLayoutEffect(() => {
    const hide = () => setRevealed(false)
    window.addEventListener('pagehide', hide)
    document.addEventListener('visibilitychange', hide)
    return () => {
      generation.current++
      window.removeEventListener('pagehide', hide)
      document.removeEventListener('visibilitychange', hide)
    }
  }, [])

  // Manual edits and new snapshots also invalidate an older export.
  useLayoutEffect(() => {
    generation.current++
    setExportedCode('')
    setExporting(false)
  }, [app.data])

  useEffect(() => { if (backupError && !readingImport) codeRef.current?.focus() }, [backupError, readingImport])

  const downloadRecovery = () => {
    if (!app.recoveryText) return
    const url = URL.createObjectURL(new Blob([app.recoveryText], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'time-radar-recovery-' + Date.now() + '.txt'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  const importFile = async (file?: File) => {
    if (!file) return
    setReadingImport(true)
    setBackupError('')
    try {
      setPendingImport(await readBackupFile(file)); setImportOpen(true)
    } catch (error) {
      setBackupError(`导入失败：${error instanceof BackupError ? error.message : '无法读取备份文件，请重试。'}`)
    } finally {
      setReadingImport(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const loadCalendar = () => {
    const validation = validateCalendarInput(icsInput)
    setFieldError(validation)
    if (validation) { icsRef.current?.focus(); return }
    setRevealed(false)
    void app.loadCalendar(icsInput)
  }

  const importCode = async () => {
    setReadingImport(true); setBackupError('')
    try { setPendingImport(await decodeBackup(code)); setImportOpen(true) }
    catch (error) { setBackupError(`导入失败：${error instanceof BackupError ? error.message : '迁移码无效。'}`) }
    finally { setReadingImport(false) }
  }

  const exportData = async () => {
    const ticket = ++generation.current
    setExporting(true)
    setBackupError('')
    setExportedCode('')
    try {
      const bytes = await createBackupFile(app.data)
      if (generation.current !== ticket) return
      const backupCode = toBackupCode(bytes)
      downloadBackup(bytes)
      setExportedCode(backupCode)
      app.showToast('备份文件和迁移码已生成')
    } catch (error) {
      if (generation.current === ticket) setBackupError(error instanceof BackupError ? error.message : '导出失败，请重试。')
    } finally {
      if (generation.current === ticket) setExporting(false)
    }
  }

  const copyCode = async () => {
    try { await navigator.clipboard.writeText(exportedCode); app.showToast('迁移码已复制') }
    catch { setBackupError('复制失败，请在上方选中迁移码并手动复制。') }
  }

  return <div className="settings-shell">
    <header className="settings-page-header"><span className="settings-eyebrow">PREFERENCES</span><h1>设置</h1><p>管理日历数据源、本地事件与数据备份。</p></header>
    {app.recoveryText && <section className="settings-card">
      <h2>保留异常存档</h2>
      <p>原始数据可能包含私人地址和事件。请私下保存供排查，不能直接作为 B1T 导入。确认恢复或清空会替换异常存档。</p>
      <Button variant="secondary" onClick={downloadRecovery}>下载原始数据</Button>
    </section>}
    <section className="settings-card">
      <h2>谷歌日历 ICS</h2><p>地址会保存在当前浏览器中，并通过独立的服务端代理读取。</p>
      <div className="settings-field-stack">
        <label className="field-label" htmlFor="calendar-ics-url">日历 ICS 地址</label>
        <div className="ics-private-field">
          <input ref={icsRef} id="calendar-ics-url" className="ics-input settings-input"
            type={revealed ? 'text' : 'password'} inputMode="url" autoComplete="off"
            autoCapitalize="none" autoCorrect="off" spellCheck={false}
            value={revealed ? icsInput : draft ?? ''}
            onChange={event => { setDraft(event.target.value); setFieldError('') }}
            placeholder={savedUrl && draft === null ? '已保存 · 地址已隐藏' : '粘贴 Google 日历 ICS 地址'}
            aria-invalid={!!fieldError || undefined} aria-describedby={fieldError ? 'ics-field-error' : 'ics-url-hint'} />
          <button className="ics-reveal" type="button" onClick={() => setRevealed(value => !value)}
            aria-label={revealed ? '隐藏 ICS 地址' : '显示 ICS 地址'} aria-controls="calendar-ics-url">
            {revealed ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        </div>
        <p id="ics-url-hint" className="field-hint">可直接加载已保存地址，或粘贴新地址替换。请勿分享私人订阅链接。</p>
        {fieldError && <div className="status-card error" id="ics-field-error" role="alert">{fieldError}</div>}
        <div className="settings-btn-row"><Button onClick={loadCalendar} disabled={app.loading || !app.canEdit}>{app.loading ? '加载中...' : '加载日历'}</Button><Button variant="secondary" onClick={() => void app.clearCalendar()} disabled={!app.canEdit}>清除 ICS</Button></div>
      </div>
      {app.error && <div className="status-card error settings-status" role="alert">{app.error}</div>}
      {app.loading && <div className="status-card settings-status" role="status">正在同步谷歌日历...</div>}
    </section>
    <section className="settings-card"><div className="settings-section-top"><div><h2>手动事件</h2><p>{app.manualEvents.length} 个本地事件</p></div><Button variant="secondary" className="settings-add-btn" onClick={onAdd}><Plus size={17} />添加</Button></div>
      {app.manualEvents.length === 0 ? <EmptyState className="empty-manual" title="暂无手动事件" description="使用添加按钮建立第一个本地事件。" /> : <div className="manual-settings-list">{app.manualEvents.map(event => <div key={event.id} className="manual-item"><div className="manual-item-main"><div className="manual-item-title" lang="ja">{event.title}</div><div className="manual-item-meta"><span>{event.rawStartInput || toDateText(event.start)}</span><span className="meta-sep">→</span><span>{event.rawEndInput || toDateText(event.displayEnd)}</span></div></div><div className="manual-item-actions"><button className="mini-btn" onClick={() => onEdit(event)}>编辑</button><button className="mini-btn danger" onClick={() => { setDeleting(event); setDeleteOpen(true) }}>删除</button></div></div>)}</div>}
    </section>
    <section className="settings-card backup-panel" aria-labelledby="backup-title"><span className="data-section-eyebrow">LOCAL DATA</span><h2 id="backup-title">数据备份</h2><p>备份包含 ICS 设置、手动事件和当前日历快照。迁移码包含个人数据与私人日历地址，请勿公开分享。</p>
      <div className="backup-actions"><Button onClick={() => void exportData()} disabled={!app.canEdit || exporting || readingImport || importOpen}><Download size={17} />{exporting ? '生成中...' : '导出备份'}</Button>{exportedCode && <Button variant="secondary" onClick={() => void copyCode()}><Clipboard size={17} />复制备份码</Button>}</div>
      {exportedCode && <div className="backup-field"><label className="field-label" htmlFor="exported-backup-code">最近导出的 B1T 迁移码</label><textarea id="exported-backup-code" className="settings-input backup-code" readOnly value={exportedCode} rows={3} onFocus={event => event.target.select()} /><p className="field-hint">已同时下载为 .json.gz 备份文件。剪贴板不可用时可在这里手动复制。</p></div>}
      <div className="backup-divider" />
      <div className="backup-field">
        <label className="field-label" htmlFor="backup-code">恢复备份</label><textarea ref={codeRef} id="backup-code" className="settings-input backup-code" value={code} maxLength={MAX_CODE_LENGTH} rows={4} placeholder="粘贴 B1T 迁移码" disabled={readingImport || importOpen} aria-invalid={!!backupError || undefined} aria-describedby={backupError ? 'backup-error' : 'backup-hint'} spellCheck={false} autoComplete="off" onChange={event => { setCode(event.target.value); setBackupError('') }} />
        <p className="field-hint" id="backup-hint">读取与校验不会修改当前数据；确认恢复后才会覆盖。</p>
        {backupError && <div className="status-card error" id="backup-error" role="alert">{backupError}</div>}
      </div>
      <div className="backup-actions backup-restore-actions"><Button variant="secondary" onClick={() => void importCode()} disabled={app.blocked || !code.trim() || readingImport || importOpen || exporting}><FileUp size={17} />{readingImport ? '验证中...' : '检查并恢复'}</Button><Button variant="secondary" onClick={() => fileRef.current?.click()} disabled={app.blocked || readingImport || importOpen || exporting}><FileUp size={17} />选择备份文件</Button><input ref={fileRef} type="file" accept="application/gzip,.gz,text/plain,.txt" hidden onChange={event => void importFile(event.target.files?.[0])} /></div>
    </section>
    <section className="settings-card danger-zone"><span className="data-section-eyebrow">DANGER ZONE</span><h2>危险操作</h2><p>清空当前浏览器中的手动事件、日历快照与 ICS 设置。</p><Button variant="danger" disabled={app.blocked} onClick={() => setClearing(true)}><Trash2 size={17} />清空所有数据</Button></section>
    {pendingImport && <ConfirmDialog open={importOpen} title="导入并覆盖全部数据？" description={`备份时间：${new Date(pendingImport.exportedAt).toLocaleString('zh-CN')}。将导入 ${pendingImport.data.manualEvents.length} 个手动事件、${pendingImport.data.googleEvents.length} 个日历快照事件，${pendingImport.data.settings.icsUrl ? '包含' : '不包含'} ICS 地址，并覆盖当前全部数据。${pendingImport.data.settings.icsUrl ? (validateCalendarInput(pendingImport.data.settings.icsUrl) ? '地址不符合当前同步规则，导入后暂停同步。' : '确认后将立即通过本站代理同步日历。') : ''}取消不会修改现有数据。`} confirmText="覆盖并导入" danger onClose={() => { setImportOpen(false); setPendingImport(undefined) }} onConfirm={async () => { if (await app.importData(pendingImport.data)) { setImportOpen(false) } }} />}
    {deleting && <ConfirmDialog open={deleteOpen} title={<>删除“<span lang="ja">{deleting.title}</span>”？</>} description="该手动事件会从当前浏览器中永久删除。" confirmText="删除事件" danger onClose={() => setDeleteOpen(false)} onConfirm={async () => { if (await app.deleteManualEvent(deleting.id)) setDeleteOpen(false) }} />}
    <ConfirmDialog open={clearing} title="清空全部数据？" description="此操作无法撤销。建议先导出备份文件。" confirmText="全部清空" danger onClose={() => setClearing(false)} onConfirm={async () => { if (await app.clearAll()) { setClearing(false) } }} />
  </div>
}
