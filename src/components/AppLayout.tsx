import { Plus, Radar, Settings, X } from 'lucide-react'
import type { MouseEvent, ReactNode } from 'react'
import type { MainPage } from '../models/types'
import { useTimeRadarData } from '../hooks/useTimeRadarData'

export function AppLayout({ page, onNavigate, onAdd, onMainClick, children }: { page: MainPage; onNavigate: (page: MainPage) => void; onAdd: () => void; onMainClick: (event: MouseEvent<HTMLElement>) => void; children: ReactNode }) {
  const { toast, dismissToast } = useTimeRadarData()
  return <div className="app-layout"><main className="app-page" onClick={onMainClick}>{children}</main><nav className="app-nav" aria-label="主导航"><button type="button" className={`app-nav-btn ${page === 'radar' ? 'active' : ''}`} onClick={() => onNavigate('radar')} aria-current={page === 'radar' ? 'page' : undefined}><span className="app-nav-icon"><Radar size={22} /></span><span>雷达</span></button><button type="button" className="app-nav-btn app-nav-add" onClick={onAdd} aria-label="添加事件"><span className="app-nav-icon"><Plus size={26} /></span><span>添加</span></button><button type="button" className={`app-nav-btn ${page === 'settings' ? 'active' : ''}`} onClick={() => onNavigate('settings')} aria-current={page === 'settings' ? 'page' : undefined}><span className="app-nav-icon"><Settings size={22} /></span><span>设置</span></button></nav>{toast && <div className={`toast toast--${toast.kind}`} role="status"><span>{toast.message}</span><button onClick={dismissToast} aria-label="关闭提示"><X size={15} /></button></div>}</div>
}
