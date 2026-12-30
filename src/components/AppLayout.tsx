import { Clock3, Plus, Radar, Settings } from 'lucide-react'
import type { ReactNode } from 'react'
import type { MainPage } from '../models/types'
import { useTimeRadarData } from '../hooks/useTimeRadarData'
import { Toast } from './Toast'

export function AppLayout({ page, onNavigate, onAdd, children }: { page: MainPage; onNavigate: (page: MainPage) => void; onAdd: () => void; children: ReactNode }) {
  const { toast, dismissToast, storageError, blocked, cleanupPending } = useTimeRadarData()
  return <div className="app-layout"><div className="app-rail"><aside className="app-brand" aria-label="Time Radar"><span className="app-brand-icon"><Clock3 size={24} strokeWidth={1.8} aria-hidden="true" /></span><span className="app-brand-text"><strong><span>Time</span>{' '}<span>Radar</span></strong></span></aside><nav className="app-nav" aria-label="主导航"><button type="button" className={`app-nav-btn ${page === 'radar' ? 'active' : ''}`} onClick={() => onNavigate('radar')} aria-current={page === 'radar' ? 'page' : undefined}><span className="app-nav-icon"><Radar size={22} /></span><span>首页</span></button><button type="button" className="app-nav-btn app-nav-add" onClick={onAdd} aria-label="添加事件"><span className="app-nav-icon"><Plus size={26} /></span><span>添加</span></button><button type="button" className={`app-nav-btn ${page === 'settings' ? 'active' : ''}`} onClick={() => onNavigate('settings')} aria-current={page === 'settings' ? 'page' : undefined}><span className="app-nav-icon"><Settings size={22} /></span><span>设置</span></button></nav></div><main className="app-main"><div className={`app-page ${page === 'settings' ? 'app-page--settings' : ''}`}>{storageError && <div className="status-card error storage-status" role="alert">{storageError}
    {blocked && <button type="button" className="mini-btn" onClick={() => window.location.reload()}>重新载入</button>}
  </div>}
  {cleanupPending && <div className="status-card error storage-status" role="alert">仍有旧版数据。请先备份，确认需要保留的内容后再导入或清空。不要直接删除当前存档。</div>}
  {children}</div></main>{toast && <Toast key={toast.id} toast={toast} onDismiss={dismissToast} />}</div>
}
