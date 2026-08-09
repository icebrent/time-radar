import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { RadarEvent, TimeRadarData, ToastKind, ToastMessage } from '../models/types'
import { fetchGoogleCalendarIcs } from '../integrations/googleCalendarIcs'
import { emptyData, hydrateEvent, isTimeRadarData, loadData, normalizeData, saveData, toStoredEvent } from '../services/storage'

interface TimeRadarContextValue {
  data: TimeRadarData
  events: RadarEvent[]
  manualEvents: RadarEvent[]
  loading: boolean
  error: string
  hasLoaded: boolean
  toast?: ToastMessage
  dismissToast: () => void
  showToast: (message: string, kind?: ToastKind) => void
  saveManualEvent: (event: RadarEvent) => void
  deleteManualEvent: (id: string) => void
  loadCalendar: (url: string) => boolean
  clearCalendar: () => void
  importData: (value: unknown) => boolean
  clearAll: () => void
}

const Context = createContext<TimeRadarContextValue | null>(null)
const sortByStart = (events: RadarEvent[]) => [...events].sort((a, b) => a.start.getTime() - b.start.getTime())

export function TimeRadarDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<TimeRadarData>(loadData)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [hasLoaded, setHasLoaded] = useState(false)
  const [toast, setToast] = useState<ToastMessage>()
  const first = useRef(true)

  useEffect(() => {
    if (first.current) { first.current = false; return }
    saveData(data)
  }, [data])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(undefined), 5000)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    const url = data.settings.icsUrl
    if (!url) return
    let alive = true
    const sync = async () => {
      try {
        setLoading(true)
        setError('')
        const events = await fetchGoogleCalendarIcs(url)
        if (!alive) return
        setData(previous => ({ ...previous, googleEvents: events.map(event => toStoredEvent({ ...event, source: 'google' })) }))
        setHasLoaded(true)
      } catch (reason) {
        if (!alive) return
        setError(reason instanceof Error ? reason.message : '日历加载失败')
        setHasLoaded(true)
      } finally {
        if (alive) setLoading(false)
      }
    }
    void sync()
    return () => { alive = false }
  }, [data.settings.icsUrl])

  const manualEvents = useMemo(() => sortByStart(data.manualEvents.map(hydrateEvent)), [data.manualEvents])
  const events = useMemo(() => sortByStart([...manualEvents, ...data.googleEvents.map(hydrateEvent)]), [data.googleEvents, manualEvents])
  const showToast = useCallback((message: string, kind: ToastKind = 'success') => setToast({ id: crypto.randomUUID(), message, kind }), [])

  const saveManualEvent = (event: RadarEvent) => {
    setData(previous => {
      const current = previous.manualEvents.map(hydrateEvent)
      const exists = current.some(candidate => candidate.id === event.id)
      const next = exists ? current.map(candidate => candidate.id === event.id ? { ...event, source: 'manual' as const } : candidate) : [...current, { ...event, source: 'manual' as const }]
      return { ...previous, manualEvents: sortByStart(next).map(toStoredEvent) }
    })
    showToast('手动事件已保存')
  }

  const deleteManualEvent = (id: string) => {
    setData(previous => ({ ...previous, manualEvents: previous.manualEvents.filter(event => event.id !== id) }))
    showToast('手动事件已删除', 'info')
  }

  const loadCalendar = (url: string) => {
    const trimmed = url.trim()
    setError('')
    if (!trimmed) { setError('请输入 ICS 地址'); return false }
    setData(previous => ({ ...previous, settings: { icsUrl: trimmed } }))
    return true
  }

  const clearCalendar = () => {
    setData(previous => ({ ...previous, googleEvents: [], settings: { icsUrl: '' } }))
    setError('')
    setHasLoaded(false)
    showToast('ICS 数据源已清除', 'info')
  }

  const importData = (value: unknown) => {
    if (!isTimeRadarData(value)) { showToast('导入失败：不是有效的 Time Radar 数据', 'error'); return false }
    setData(normalizeData(value))
    setHasLoaded(false)
    setError('')
    showToast('数据导入成功')
    return true
  }

  const clearAll = () => {
    setData(emptyData())
    setHasLoaded(false)
    setError('')
    showToast('全部本地数据已清空', 'info')
  }

  const value = useMemo<TimeRadarContextValue>(() => ({ data, events, manualEvents, loading, error, hasLoaded, toast, dismissToast: () => setToast(undefined), showToast, saveManualEvent, deleteManualEvent, loadCalendar, clearCalendar, importData, clearAll }), [data, error, events, hasLoaded, loading, manualEvents, showToast, toast])
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function useTimeRadarData() {
  const value = useContext(Context)
  if (!value) throw new Error('useTimeRadarData must be used inside TimeRadarDataProvider')
  return value
}
