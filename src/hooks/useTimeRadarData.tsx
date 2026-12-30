import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { RadarEvent, TimeRadarData, ToastKind, ToastMessage } from '../models/types'
import { fetchGoogleCalendarIcs } from '../integrations/googleCalendarIcs'
import { ARCHIVE_KEYS, DATA_KEY, emptyData, hydrateEvent, isTimeRadarData, toStoredEvent } from '../services/storage'
import { checkArchive, needsMigration, readArchive, withWriteLock, writeArchive, type WriteMode } from '../services/guardedStorage'
import { CalendarFailure, validateCalendarInput } from '../domain/calendarUrl'

interface TimeRadarContextValue {
  data: TimeRadarData
  events: RadarEvent[]
  manualEvents: RadarEvent[]
  loading: boolean
  error: string
  storageError: string
  privacyEpoch: number
  canEdit: boolean
  blocked: boolean
  recoveryText: string | null
  cleanupPending: boolean
  hasLoaded: boolean
  hasSavedData: boolean
  toast?: ToastMessage
  dismissToast: () => void
  showToast: (message: string, kind?: ToastKind) => void
  saveManualEvent: (event: RadarEvent) => Promise<boolean>
  deleteManualEvent: (id: string) => Promise<boolean>
  loadCalendar: (url: string) => Promise<boolean>
  clearCalendar: () => Promise<boolean>
  importData: (value: unknown) => Promise<boolean>
  clearAll: () => Promise<boolean>
}

const Context = createContext<TimeRadarContextValue | null>(null)
const sortByStart = (events: RadarEvent[]) => [...events].sort((a, b) => a.start.getTime() - b.start.getTime())
type Block = 'denied' | 'conflict'
type Change = (current: TimeRadarData) => TimeRadarData | null

export function TimeRadarDataProvider({ children }: { children: ReactNode }) {
  const [archive, setArchive] = useState(() => readArchive())
  const archiveRef = useRef(archive)
  const { data } = archive
  const [blocked, setBlocked] = useState<Block | undefined>(archive.raw ? undefined : 'denied')
  const stopped = useRef(blocked)
  const [writeError, setWriteError] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [hasLoaded, setHasLoaded] = useState(false)
  const [privacyEpoch, setPrivacyEpoch] = useState(0)
  const syncVersion = useRef(0)
  const controller = useRef<AbortController>()
  const [toast, setToast] = useState<ToastMessage>()
  const showToast = useCallback((message: string, kind: ToastKind = 'success') => setToast({ id: crypto.randomUUID(), message, kind }), [])

  const invalidateSync = useCallback(() => {
    syncVersion.current += 1
    controller.current?.abort()
    setLoading(false)
    setError('')
    setHasLoaded(false)
  }, [])

  const stop = useCallback((reason: Block) => {
    stopped.current = reason
    setBlocked(reason)
    invalidateSync()
  }, [invalidateSync])

  const check = useCallback(() => {
    if (stopped.current) return false
    const issue = checkArchive(archiveRef.current)
    if (issue) stop(issue)
    return !issue
  }, [stop])

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || ARCHIVE_KEYS.some(key => key === event.key)) check()
    }
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', check)
    check()
    return () => {
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', check)
    }
  }, [check])

  const persist = useCallback(async (mode: WriteMode, change: Change) => {
    const failed = () => {
      const message = '保存失败，原有数据未替换。请检查浏览器存储权限和可用空间后重试。'
      setWriteError(message)
      showToast(message, 'error')
      return false
    }
    if (stopped.current) return false
    try {
      return await withWriteLock(() => {
        if (stopped.current) return false
        const base = archiveRef.current
        const next = change(base.data)
        if (!next) return false
        const result = writeArchive(base, next, mode)
        if (!result.ok) {
          if (result.reason === 'write') return failed()
          if (result.reason === 'damaged') showToast('请先在设置中恢复损坏的存档。', 'error')
          else stop(result.reason)
          return false
        }
        if (mode === 'calendar' || mode === 'restore' || mode === 'reset') {
          invalidateSync()
          setPrivacyEpoch(epoch => epoch + 1)
        }
        archiveRef.current = result.archive
        setArchive(result.archive)
        setWriteError('')
        return true
      })
    } catch { return failed() }
  }, [invalidateSync, showToast, stop])

  const legacy = needsMigration(archive)
  useEffect(() => {
    if (legacy) void persist('migrate', data => needsMigration(archiveRef.current) ? data : null)
  }, [legacy, persist])

  useEffect(() => {
    const url = data.settings.icsUrl
    if (!url || blocked || legacy || !check()) return
    if (validateCalendarInput(url)) {
      setError('已暂停同步。请在设置中更新 Google 日历 ICS 地址，已有数据仍保留。')
      return
    }
    const version = ++syncVersion.current
    const request = new AbortController()
    controller.current = request
    const active = () => !request.signal.aborted && version === syncVersion.current
    const sync = async () => {
      try {
        setLoading(true)
        setError('')
        const events = await fetchGoogleCalendarIcs(url, request.signal)
        if (!active()) return
        const googleEvents = events.map(event => toStoredEvent({ ...event, source: 'google' }))
        // Check again inside the lock, after any pending clear/import, and
        // merge only the snapshot into the latest manual edits from this tab.
        const saved = await persist('sync', latest =>
          active() && latest.settings.icsUrl === url ? { ...latest, googleEvents } : null)
        if (active() && !saved) setError('日历已读取，但快照保存失败。请检查浏览器存储后重新加载。')
      } catch (reason) {
        if (active()) setError(reason instanceof CalendarFailure ? reason.message : '日历加载失败，请检查地址和网络后重试。')
      } finally {
        if (active()) { setHasLoaded(true); setLoading(false) }
      }
    }
    void sync()
    return () => request.abort()
  }, [data.settings.icsUrl, blocked, legacy, check, persist, privacyEpoch])

  const storageError = blocked === 'denied' ? '无法读取本地存档，已禁止写入、导入和清空。请检查存储权限后重新载入。'
    : blocked === 'conflict' ? '其他页面已更改存档，本页已停止同步和写入。请先保留未保存的输入，再重新载入。'
    : archive.damaged ? '读取本地数据失败，已保护异常存档。请在设置中下载原始数据，再确认导入或清空。'
    : writeError
  const hasSavedData = !archive.raw || archive.raw[DATA_KEY] !== null || legacy || archive.damaged
  const canEdit = !archive.damaged && !blocked
  const recoveryText = useMemo(() => archive.damaged && archive.raw && !blocked
    ? JSON.stringify(archive.raw, null, 2)
    : null, [archive, blocked])

  const manualEvents = useMemo(() => sortByStart(data.manualEvents.map(hydrateEvent)), [data.manualEvents])
  const events = useMemo(() => sortByStart([...manualEvents, ...data.googleEvents.map(hydrateEvent)]), [data.googleEvents, manualEvents])

  const saveManualEvent = async (event: RadarEvent) => {
    const stored = toStoredEvent({ ...event, source: 'manual' })
    const saved = await persist('edit', latest => ({
      ...latest,
      manualEvents: latest.manualEvents.some(item => item.id === event.id)
        ? latest.manualEvents.map(item => item.id === event.id ? stored : item)
        : [...latest.manualEvents, stored],
    }))
    if (saved) showToast('手动事件已保存')
    return saved
  }

  const deleteManualEvent = async (id: string) => {
    const saved = await persist('edit', latest => ({
      ...latest, manualEvents: latest.manualEvents.filter(event => event.id !== id),
    }))
    if (saved) showToast('手动事件已删除', 'info')
    return saved
  }

  const loadCalendar = async (url: string) => {
    const trimmed = url.trim()
    if (validateCalendarInput(trimmed)) return false
    const saved = await persist('calendar', latest => ({
      ...latest, googleEvents: trimmed === latest.settings.icsUrl ? latest.googleEvents : [], settings: { icsUrl: trimmed },
    }))
    return saved
  }

  const clearCalendar = async () => {
    const saved = await persist('calendar', latest => ({ ...latest, googleEvents: [], settings: { icsUrl: '' } }))
    if (saved) showToast('ICS 数据源已清除', 'info')
    return saved
  }

  const importData = async (value: unknown) => {
    if (!isTimeRadarData(value)) { showToast('导入失败：不是有效的 Time Radar 数据', 'error'); return false }
    if (!await persist('restore', () => value)) return false
    showToast('数据导入成功')
    return true
  }

  const clearAll = async () => {
    if (!await persist('reset', emptyData)) return false
    showToast('当前存档已清空', 'info')
    return true
  }

  return <Context.Provider value={{
    data, events, manualEvents, loading, error, storageError, canEdit, hasLoaded, hasSavedData,
    privacyEpoch, blocked: !!blocked, recoveryText, cleanupPending: archive.cleanupPending,
    toast, dismissToast: () => setToast(undefined), showToast, saveManualEvent, deleteManualEvent,
    loadCalendar, clearCalendar, importData, clearAll,
  }}>{children}</Context.Provider>
}

export function useTimeRadarData() {
  const value = useContext(Context)
  if (!value) throw new Error('useTimeRadarData must be used inside TimeRadarDataProvider')
  return value
}
