import { useState, type MouseEvent } from 'react'
import './App.css'
import { AppLayout } from './components/AppLayout'
import { QuickAddSheet } from './components/QuickAddSheet'
import type { MainPage, RadarEvent } from './models/types'
import { RadarPage } from './pages/RadarPage'
import { SettingsPage } from './pages/SettingsPage'

export default function App() {
  const [page, setPage] = useState<MainPage>('radar')
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<RadarEvent>()

  const openAdd = () => { setEditingEvent(undefined); setQuickAddOpen(true) }
  const openEdit = (event: RadarEvent) => { setEditingEvent(event); setQuickAddOpen(true); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const closeSheet = () => { setQuickAddOpen(false); setEditingEvent(undefined) }
  const navigate = (next: MainPage) => { setPage(next); window.scrollTo({ top: 0, behavior: 'smooth' }) }
  const handleMainClick = (event: MouseEvent<HTMLElement>) => {
    if ((event.target as Element).closest('.quick-sheet')) return
    if (quickAddOpen) closeSheet()
  }

  return <AppLayout page={page} onNavigate={navigate} onAdd={openAdd} onMainClick={handleMainClick}>{page === 'radar' ? <RadarPage /> : <SettingsPage onAdd={openAdd} onEdit={openEdit} />}<QuickAddSheet open={quickAddOpen} editingEvent={editingEvent} onClose={closeSheet} /></AppLayout>
}
