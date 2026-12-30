import type { RadarEvent, StoredRadarEvent, TimeRadarData } from '../models/types'
import { addDays, parseLocalDate } from '../utils/dates'
import { validateStoredCalendarInput } from '../domain/calendarUrl'

export const DATA_KEY = 'time-radar:data:v1'
export const LEGACY_MANUAL_KEY = 'timeflow-manual-events'
export const LEGACY_GOOGLE_KEY = 'timeflow-google-events'
export const LEGACY_ICS_KEY = 'timeflow-ics-url'

const emptyData = (): TimeRadarData => ({ schemaVersion: 1, manualEvents: [], googleEvents: [], settings: { icsUrl: '' } })
const storage = () => localStorage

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
  const dates = [event.start, event.end, event.displayEnd]
  return typeof event.id === 'string' && !!event.id.trim() && typeof event.title === 'string' && !!event.title.trim()
    && dates.every(date => typeof date === 'string' && Number.isFinite(Date.parse(date)) && new Date(date).toISOString() === date)
    && Date.parse(String(event.end)) > Date.parse(String(event.start))
    && Date.parse(String(event.displayEnd)) >= Date.parse(String(event.start))
    && Date.parse(String(event.displayEnd)) <= Date.parse(String(event.end))
    && event.source === source && typeof event.isAllDay === 'boolean'
    && (event.rawStartInput === undefined || typeof event.rawStartInput === 'string')
    && (event.rawEndInput === undefined || typeof event.rawEndInput === 'string')
    && !!normalizeStoredEvent(value, source)
}

export function toStoredEvent(event: RadarEvent): StoredRadarEvent {
  return { ...event, start: event.start.toISOString(), end: event.end.toISOString(), displayEnd: event.displayEnd.toISOString() }
}

export function hydrateEvent(event: StoredRadarEvent): RadarEvent {
  // Date-only inputs refer to calendar days in the reader's time zone.
  // Never infer a missing original time zone from a legacy timestamp.
  if (event.isAllDay) {
    const start = parseLocalDate(event.rawStartInput)
    const displayEnd = parseLocalDate(event.rawEndInput)
    if (start && displayEnd && start <= displayEnd) {
      return { ...event, start, displayEnd, end: addDays(displayEnd, 1) }
    }
  }
  return {
    ...event, rawStartInput: undefined, rawEndInput: undefined,
    start: new Date(event.start), end: new Date(event.end), displayEnd: new Date(event.displayEnd),
  }
}

export function isTimeRadarData(value: unknown): value is TimeRadarData {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<TimeRadarData>
  return data.schemaVersion === 1 && Array.isArray(data.manualEvents) && Array.isArray(data.googleEvents)
    && !!data.settings && typeof data.settings.icsUrl === 'string'
    && (!data.settings.icsUrl || !validateStoredCalendarInput(data.settings.icsUrl))
    && data.manualEvents.every(event => isStoredEvent(event, 'manual'))
    && data.googleEvents.every(event => isStoredEvent(event, 'google'))
    && new Set(data.manualEvents.map(event => event.id)).size === data.manualEvents.length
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

export const LEGACY_KEYS = [LEGACY_ICS_KEY, LEGACY_GOOGLE_KEY, LEGACY_MANUAL_KEY] as const
export const ARCHIVE_KEYS = [DATA_KEY, ...LEGACY_KEYS] as const
export type RawArchive = Record<typeof ARCHIVE_KEYS[number], string | null>

export function readRaw(target: Storage = storage()): RawArchive {
  return {
    [DATA_KEY]: target.getItem(DATA_KEY),
    [LEGACY_ICS_KEY]: target.getItem(LEGACY_ICS_KEY),
    [LEGACY_GOOGLE_KEY]: target.getItem(LEGACY_GOOGLE_KEY),
    [LEGACY_MANUAL_KEY]: target.getItem(LEGACY_MANUAL_KEY),
  }
}

function legacyEvents(raw: string | null, source: RadarEvent['source']) {
  if (raw === null) return []
  const rows: unknown = JSON.parse(raw)
  if (!Array.isArray(rows)) throw new Error('旧存档格式不兼容')
  return rows.map(row => {
    const event = normalizeStoredEvent(row, source)
    if (!event) throw new Error('旧事件格式不兼容')
    return event
  })
}

export function decodeArchive(raw: RawArchive): TimeRadarData {
  const current = raw[DATA_KEY]
  if (current !== null) {
    let parsed: unknown
    try { parsed = JSON.parse(current) } catch { throw new Error('本地数据不是有效 JSON，请从备份导入恢复，或确认后清空数据。') }
    if (!isTimeRadarData(parsed)) throw new Error('本地数据格式不兼容，请从 Time Radar 备份导入恢复。')
    return normalizeData(parsed)
  }

  const data: TimeRadarData = {
    schemaVersion: 1,
    manualEvents: legacyEvents(raw[LEGACY_MANUAL_KEY], 'manual'),
    googleEvents: legacyEvents(raw[LEGACY_GOOGLE_KEY], 'google'),
    settings: { icsUrl: raw[LEGACY_ICS_KEY]?.trim() ?? '' },
  }
  if (!isTimeRadarData(data)) throw new Error('旧存档内容不兼容')
  return data
}

// Compatibility API for the original eventStore. The React app uses guardedStorage.
export function loadData(target: Storage = storage()): TimeRadarData {
  const raw = readRaw(target)
  const data = decodeArchive(raw)
  if (raw[DATA_KEY] === null && LEGACY_KEYS.some(key => raw[key] !== null)) {
    saveData(data, target)
    for (const key of LEGACY_KEYS) target.removeItem(key)
  }
  return data
}

export function replaceData(value: unknown, target: Storage = storage()) {
  if (!isTimeRadarData(value)) return false
  saveData(normalizeData(value), target)
  return true
}

export function clearData(target: Storage = storage()) {
  for (const key of LEGACY_KEYS) target.removeItem(key)
  target.removeItem(DATA_KEY)
}

export { emptyData }
