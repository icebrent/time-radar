import type { RadarEvent, StoredRadarEvent, TimeRadarData } from '../models/types'

export const DATA_KEY = 'time-radar:data:v1'
export const LEGACY_MANUAL_KEY = 'timeflow-manual-events'
export const LEGACY_GOOGLE_KEY = 'timeflow-google-events'
export const LEGACY_ICS_KEY = 'timeflow-ics-url'

const emptyData = (): TimeRadarData => ({ schemaVersion: 1, manualEvents: [], googleEvents: [], settings: { icsUrl: '' } })
const storage = () => localStorage

function safeArray(value: string | null): unknown[] {
  if (!value) return []
  try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : [] } catch { return [] }
}

function normalizeStoredEvent(value: unknown, source: RadarEvent['source']): StoredRadarEvent | null {
  if (!value || typeof value !== 'object') return null
  const event = value as Record<string, unknown>
  const start = new Date(String(event.start ?? ''))
  const end = new Date(String(event.end ?? ''))
  const displayEnd = new Date(String(event.displayEnd ?? event.start ?? ''))
  if (typeof event.id !== 'string' || typeof event.title !== 'string' || [start, end, displayEnd].some(date => Number.isNaN(date.getTime()))) return null
  return {
    id: event.id,
    title: event.title,
    start: start.toISOString(),
    end: end.toISOString(),
    displayEnd: displayEnd.toISOString(),
    isAllDay: event.isAllDay !== false,
    source,
    rawStartInput: typeof event.rawStartInput === 'string' ? event.rawStartInput : undefined,
    rawEndInput: typeof event.rawEndInput === 'string' ? event.rawEndInput : undefined,
  }
}

function isStoredEvent(value: unknown, source: RadarEvent['source']) {
  if (!value || typeof value !== 'object') return false
  const event = value as Record<string, unknown>
  return event.source === source && typeof event.isAllDay === 'boolean'
    && (event.rawStartInput === undefined || typeof event.rawStartInput === 'string')
    && (event.rawEndInput === undefined || typeof event.rawEndInput === 'string')
    && !!normalizeStoredEvent(value, source)
}

export function toStoredEvent(event: RadarEvent): StoredRadarEvent {
  return { ...event, start: event.start.toISOString(), end: event.end.toISOString(), displayEnd: event.displayEnd.toISOString() }
}

export function hydrateEvent(event: StoredRadarEvent): RadarEvent {
  return { ...event, start: new Date(event.start), end: new Date(event.end), displayEnd: new Date(event.displayEnd) }
}

export function isTimeRadarData(value: unknown): value is TimeRadarData {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<TimeRadarData>
  return data.schemaVersion === 1 && Array.isArray(data.manualEvents) && Array.isArray(data.googleEvents)
    && !!data.settings && typeof data.settings.icsUrl === 'string'
    && data.manualEvents.every(event => isStoredEvent(event, 'manual'))
    && data.googleEvents.every(event => isStoredEvent(event, 'google'))
}

export function parseTimeRadarImport(text: string): { ok: true; data: TimeRadarData } | { ok: false; reason: 'json' | 'schema' } {
  let parsed: unknown
  try { parsed = JSON.parse(text) } catch { return { ok: false, reason: 'json' } }
  return isTimeRadarData(parsed) ? { ok: true, data: normalizeData(parsed) } : { ok: false, reason: 'schema' }
}

export function normalizeData(value: TimeRadarData): TimeRadarData {
  return {
    schemaVersion: 1,
    manualEvents: value.manualEvents.flatMap(event => normalizeStoredEvent(event, 'manual') ?? []),
    googleEvents: value.googleEvents.flatMap(event => normalizeStoredEvent(event, 'google') ?? []),
    settings: { icsUrl: value.settings.icsUrl.trim() },
  }
}

export function saveData(data: TimeRadarData, target: Storage = storage()) {
  target.setItem(DATA_KEY, JSON.stringify(normalizeData(data)))
}

export function loadData(target: Storage = storage()): TimeRadarData {
  const current = target.getItem(DATA_KEY)
  if (current) {
    let parsed: unknown
    try { parsed = JSON.parse(current) } catch { throw new Error('本地数据不是有效 JSON，请从备份导入恢复，或确认后清空数据。') }
    if (!isTimeRadarData(parsed)) throw new Error('本地数据格式不兼容，请从 Time Radar 备份导入恢复。')
    return normalizeData(parsed)
  }

  const data: TimeRadarData = {
    schemaVersion: 1,
    manualEvents: safeArray(target.getItem(LEGACY_MANUAL_KEY)).flatMap(event => normalizeStoredEvent(event, 'manual') ?? []),
    googleEvents: safeArray(target.getItem(LEGACY_GOOGLE_KEY)).flatMap(event => normalizeStoredEvent(event, 'google') ?? []),
    settings: { icsUrl: target.getItem(LEGACY_ICS_KEY)?.trim() ?? '' },
  }
  const hasLegacy = data.manualEvents.length > 0 || data.googleEvents.length > 0 || !!data.settings.icsUrl
  if (hasLegacy) {
    saveData(data, target)
    target.removeItem(LEGACY_MANUAL_KEY)
    target.removeItem(LEGACY_GOOGLE_KEY)
    target.removeItem(LEGACY_ICS_KEY)
  }
  return data
}

export function replaceData(value: unknown, target: Storage = storage()) {
  if (!isTimeRadarData(value)) return false
  saveData(normalizeData(value), target)
  return true
}

export function clearData(target: Storage = storage()) {
  target.removeItem(DATA_KEY)
  target.removeItem(LEGACY_MANUAL_KEY)
  target.removeItem(LEGACY_GOOGLE_KEY)
  target.removeItem(LEGACY_ICS_KEY)
}

export function downloadData(data: TimeRadarData) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = `time-radar-${new Date().toISOString().slice(0, 10)}.json`
  anchor.click()
  URL.revokeObjectURL(url)
}

export { emptyData }
