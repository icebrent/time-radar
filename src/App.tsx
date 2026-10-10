import { useState } from 'react'
import './App.css'
import { AppLayout } from './components/AppLayout'
import { QuickAddSheet } from './components/QuickAddSheet'
import type { MainPage, RadarEvent } from './models/types'
import { RadarPage } from './pages/RadarPage'
import { SettingsPage } from './pages/SettingsPage'
import { scrollPageToTop } from './utils/motion'

export default function App() {
  const [page, setPage] = useState<MainPage>('radar')
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [editingEvent, setEditingEvent] = useState<RadarEvent>()

  const openAdd = () => { setEditingEvent(undefined); setQuickAddOpen(true) }
  const openEdit = (event: RadarEvent) => { setEditingEvent(event); setQuickAddOpen(true); scrollPageToTop() }
  const closeSheet = () => { setQuickAddOpen(false) }
  const navigate = (next: MainPage) => { setPage(next); scrollPageToTop() }
  return <AppLayout page={page} onNavigate={navigate} onAdd={openAdd}><div hidden={page !== 'radar'}><RadarPage onAdd={openAdd} onSettings={() => navigate('settings')} /></div><div hidden={page !== 'settings'}><SettingsPage onAdd={openAdd} onEdit={openEdit} /></div><QuickAddSheet open={quickAddOpen} editingEvent={editingEvent} onClose={closeSheet} /></AppLayout>
}
