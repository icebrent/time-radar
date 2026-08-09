import { describe, expect, it } from 'vitest'
import { DATA_KEY, LEGACY_GOOGLE_KEY, LEGACY_ICS_KEY, LEGACY_MANUAL_KEY, isTimeRadarData, loadData, parseTimeRadarImport, replaceData } from './storage'

function memoryStorage(seed: Record<string, string> = {}): Storage {
  const data = new Map(Object.entries(seed))
  return {
    get length() { return data.size },
    clear: () => data.clear(),
    getItem: key => data.get(key) ?? null,
    key: index => [...data.keys()][index] ?? null,
    removeItem: key => { data.delete(key) },
    setItem: (key, value) => { data.set(key, String(value)) },
  }
}

const legacyEvent = { id: 'legacy', title: '旧事件', start: '2026-08-10T00:00:00.000Z', end: '2026-08-11T00:00:00.000Z', displayEnd: '2026-08-10T00:00:00.000Z', isAllDay: true, source: 'manual' }

describe('versioned Time Radar storage', () => {
  it('migrates all legacy keys into schema v1 without losing events or the ICS URL', () => {
    const target = memoryStorage({
      [LEGACY_MANUAL_KEY]: JSON.stringify([legacyEvent]),
      [LEGACY_GOOGLE_KEY]: JSON.stringify([{ ...legacyEvent, id: 'google', source: 'google' }]),
      [LEGACY_ICS_KEY]: ' https://calendar.google.com/calendar/ical/example/basic.ics ',
    })

    const data = loadData(target)
    expect(data).toMatchObject({ schemaVersion: 1, settings: { icsUrl: 'https://calendar.google.com/calendar/ical/example/basic.ics' } })
    expect(data.manualEvents.map(event => event.id)).toEqual(['legacy'])
    expect(data.googleEvents.map(event => event.id)).toEqual(['google'])
    expect(target.getItem(DATA_KEY)).not.toBeNull()
    expect(target.getItem(LEGACY_MANUAL_KEY)).toBeNull()
    expect(target.getItem(LEGACY_GOOGLE_KEY)).toBeNull()
    expect(target.getItem(LEGACY_ICS_KEY)).toBeNull()
  })

  it('falls back safely when stored JSON is invalid and rejects incompatible imports', () => {
    const target = memoryStorage({ [DATA_KEY]: '{broken' })
    expect(loadData(target)).toEqual({ schemaVersion: 1, manualEvents: [], googleEvents: [], settings: { icsUrl: '' } })
    expect(isTimeRadarData({ schemaVersion: 2 })).toBe(false)
    expect(replaceData({ schemaVersion: 2 }, target)).toBe(false)
  })

  it('parses and validates an import before any replacement is requested', () => {
    expect(parseTimeRadarImport('{broken')).toEqual({ ok: false, reason: 'json' })
    expect(parseTimeRadarImport(JSON.stringify({ schemaVersion: 2 }))).toEqual({ ok: false, reason: 'schema' })
    expect(parseTimeRadarImport(JSON.stringify({ schemaVersion: 1, manualEvents: [], googleEvents: [], settings: { icsUrl: '' } }))).toEqual({ ok: true, data: { schemaVersion: 1, manualEvents: [], googleEvents: [], settings: { icsUrl: '' } } })
  })
})
