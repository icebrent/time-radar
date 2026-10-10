import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { RadarEvent, TimeRadarData, ToastKind, ToastMessage } from '../models/types'
import { fetchGoogleCalendarIcs } from '../integrations/googleCalendarIcs'
import { DATA_KEY, emptyData, hydrateEvent, isTimeRadarData, loadData, normalizeData, saveData, toStoredEvent } from '../services/storage'
import { validateCalendarInput } from '../domain/calendarUrl'

interface TimeRadarContextValue {
  data: TimeRadarData
  events: RadarEvent[]
  manualEvents: RadarEvent[]
  loading: boolean
  error: string
  storageError: string
  canExport: boolean
  hasLoaded: boolean
  hasSavedData: boolean
  toast?: ToastMessage
  dismissToast: () => void
  showToast: (message: string, kind?: ToastKind) => void
  saveManualEvent: (event: RadarEvent) => boolean
  deleteManualEvent: (id: string) => boolean
  loadCalendar: (url: string) => boolean
  clearCalendar: () => boolean
  importData: (value: unknown) => boolean
  clearAll: () => boolean
}

const Context = createContext<TimeRadarContextValue | null>(null)
const sortByStart = (events: RadarEvent[]) => [...events].sort((a, b) => a.start.getTime() - b.start.getTime())
const errorText = (reason: unknown) => reason instanceof Error ? reason.message : '浏览器存储不可用'

function readInitialData() {
  try { return { data: loadData(), hasSavedData: localStorage.getItem(DATA_KEY) !== null, error: '' } }
  catch (reason) { return { data: emptyData(), hasSavedData: true, error: `读取本地数据失败：${errorText(reason)}` } }
}

export function TimeRadarDataProvider({ children }: { children: ReactNode }) {
  const [initial] = useState(readInitialData)
  const [data, setData] = useState(initial.data)
  const dataRef = useRef(data)
  const readable = useRef(!initial.error)
  const [storageError, setStorageError] = useState(initial.error)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [hasLoaded, setHasLoaded] = useState(false)
  const [hasSavedData, setHasSavedData] = useState(initial.hasSavedData)
  const [syncAttempt, setSyncAttempt] = useState(0)
  const syncVersion = useRef(0)
  const [toast, setToast] = useState<ToastMessage>()
  const showToast = useCallback((message: string, kind: ToastKind = 'success') => setToast({ id: crypto.randomUUID(), message, kind }), [])

  const persist = useCallback((next: TimeRadarData, recovery = false) => {
    if (!readable.current && !recovery) {
      showToast('请先从备份导入恢复，或确认后清空无法读取的本地数据。', 'error')
      return false
    }
    try {
      const normalized = normalizeData(next)
      saveData(normalized)
      dataRef.current = normalized
      readable.current = true
      setData(normalized)
      setHasSavedData(true)
      setStorageError('')
      return true
    } catch (reason) {
      const message = `保存失败：${errorText(reason)}。原有数据未替换，请检查浏览器存储权限或可用空间后重试。`
      setStorageError(message)
      showToast(message, 'error')
      return false
    }
  }, [showToast])

  useEffect(() => {
    const url = data.settings.icsUrl
    const version = ++syncVersion.current
    if (!url) { setLoading(false); return }
    const validation = validateCalendarInput(url)
    if (validation) { setError(validation); setLoading(false); return }
    let alive = true
    const sync = async () => {
      try {
        setLoading(true)
        setError('')
        const events = await fetchGoogleCalendarIcs(url)
        if (!alive || version !== syncVersion.current) return
        if (!persist({ ...dataRef.current, googleEvents: events.map(event => toStoredEvent({ ...event, source: 'google' })) })) setError('日历已读取，但快照保存失败。请检查浏览器存储后重新加载。')
        setHasLoaded(true)
      } catch (reason) {
        if (!alive || version !== syncVersion.current) return
        setError(`${reason instanceof Error ? reason.message : '日历加载失败'}。请检查 ICS 地址和网络后重新加载。`)
        setHasLoaded(true)
      } finally {
        if (alive && version === syncVersion.current) setLoading(false)
      }
    }
    void sync()
    return () => { alive = false }
  }, [data.settings.icsUrl, persist, syncAttempt])

  const manualEvents = useMemo(() => sortByStart(data.manualEvents.map(hydrateEvent)), [data.manualEvents])
  const events = useMemo(() => sortByStart([...manualEvents, ...data.googleEvents.map(hydrateEvent)]), [data.googleEvents, manualEvents])

  const saveManualEvent = (event: RadarEvent) => {
    const current = dataRef.current
    const stored = toStoredEvent({ ...event, source: 'manual' })
    const next = current.manualEvents.some(candidate => candidate.id === event.id)
      ? current.manualEvents.map(candidate => candidate.id === event.id ? stored : candidate)
      : [...current.manualEvents, stored]
    if (!persist({ ...current, manualEvents: next })) return false
    showToast('手动事件已保存')
    return true
  }

  const deleteManualEvent = (id: string) => {
    const current = dataRef.current
    if (!persist({ ...current, manualEvents: current.manualEvents.filter(event => event.id !== id) })) return false
    showToast('手动事件已删除', 'info')
    return true
  }

  const loadCalendar = (url: string) => {
    const trimmed = url.trim()
    if (validateCalendarInput(trimmed)) return false
    const current = dataRef.current
    // A snapshot belongs to its source URL; never carry it to a different calendar.
    if (!persist({ ...current, googleEvents: trimmed === current.settings.icsUrl ? current.googleEvents : [], settings: { icsUrl: trimmed } })) return false
    syncVersion.current += 1
    setHasLoaded(false)
    setError('')
    setLoading(true)
    setSyncAttempt(attempt => attempt + 1)
    return true
  }

  const clearCalendar = () => {
    if (!persist({ ...dataRef.current, googleEvents: [], settings: { icsUrl: '' } })) return false
    syncVersion.current += 1
    setLoading(false)
    setError('')
    setHasLoaded(false)
    showToast('ICS 数据源已清除', 'info')
    return true
  }

  const importData = (value: unknown) => {
    if (!isTimeRadarData(value)) { showToast('导入失败：不是有效的 Time Radar 数据', 'error'); return false }
    if (!persist(value, true)) return false
    syncVersion.current += 1
    setHasLoaded(false)
    setError('')
    setSyncAttempt(attempt => attempt + 1)
    showToast('数据导入成功')
    return true
  }

  const clearAll = () => {
    if (!persist(emptyData(), true)) return false
    syncVersion.current += 1
    setLoading(false)
    setHasLoaded(false)
    setError('')
    showToast('全部本地数据已清空', 'info')
    return true
  }

  return <Context.Provider value={{ data, events, manualEvents, loading, error, storageError, canExport: readable.current, hasLoaded, hasSavedData, toast, dismissToast: () => setToast(undefined), showToast, saveManualEvent, deleteManualEvent, loadCalendar, clearCalendar, importData, clearAll }}>{children}</Context.Provider>
}

export function useTimeRadarData() {
  const value = useContext(Context)
  if (!value) throw new Error('useTimeRadarData must be used inside TimeRadarDataProvider')
  return value
}
