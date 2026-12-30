import { describe, expect, it } from 'vitest'
import { createManualEventPayload, validateManualEvent } from '../domain/manualEvents'
import { formatRange, toDateText } from '../utils/dates'
import { mapEventsToTimeflow } from '../utils/timeflowMapper'
import { createBackupFile, decodeBackup, encodeBackup } from './backup'
import { emptyData, hydrateEvent, toStoredEvent } from './storage'

const tokyo = {
  id: 'fixture', title: '跨年', source: 'manual' as const, isAllDay: true,
  start: '2026-12-30T15:00:00.000Z', displayEnd: '2026-12-31T15:00:00.000Z',
  end: '2027-01-01T15:00:00.000Z', rawStartInput: '2026-12-31', rawEndInput: '2027-01-01',
}

describe('calendar days across devices', () => {
  it('restores both B1T forms by calendar date without mutating the stored timestamps', async () => {
    const original = { ...emptyData(), manualEvents: [tokyo], googleEvents: [{ ...tokyo, source: 'google' as const }] }
    for (const bytes of [await encodeBackup(original), await createBackupFile(original)]) {
      const { data } = await decodeBackup(bytes)
      for (const stored of [...data.googleEvents, ...data.manualEvents]) {
        const event = hydrateEvent(stored)
        expect(formatRange(event.start, event.displayEnd)).toBe('2026-12-31 → 2027-01-01')
        expect(event.end).toEqual(new Date(2027, 0, 2))
      }
      expect(data).toEqual(original)
    }
  })

  it.each([
    ['2026-03-08', '2026-03-09'], ['2026-11-01', '2026-11-02'], ['2028-02-29', '2028-03-01'],
  ])('counts %s as one calendar day even when clocks change', (startDate, exclusiveEnd) => {
    const event = createManualEventPayload({ title: 'fixture', startDate, endDate: startDate })
    for (const value of [event, hydrateEvent(toStoredEvent(event))]) {
      expect(toDateText(value.end)).toBe(exclusiveEnd)
      expect(value.end.getHours()).toBe(0)
      expect(mapEventsToTimeflow([value], value.start)[0].totalDisplayDays).toBe(1)
      expect(mapEventsToTimeflow([value], value.end)).toHaveLength(0)
    }
  })

  it('falls back to original instants for timed events and incomplete or invalid date pairs', () => {
    for (const patch of [{ isAllDay: false }, { rawEndInput: undefined }, { rawStartInput: '2026-02-30' }, { rawEndInput: '2026-12-29' }]) {
      const event = hydrateEvent({ ...tokyo, ...patch })
      expect(event.start.toISOString()).toBe(tokyo.start)
      expect(event.end.toISOString()).toBe(tokyo.end)
      expect(event.displayEnd.toISOString()).toBe(tokyo.displayEnd)
      expect(event.rawStartInput).toBeUndefined()
    }
    expect(validateManualEvent({ title: 'fixture', startDate: '2026-02-30', endDate: '2026-03-01' }).ok).toBe(false)
  })
})
