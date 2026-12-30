import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatRange } from '../utils/dates'
import { mapEventsToTimeflow } from '../utils/timeflowMapper'
import { fetchGoogleCalendarIcs } from './googleCalendarIcs'

function importEvent(start: string, end: string) {
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Time Radar//ICS Test//EN',
    'BEGIN:VEVENT',
    'UID:example',
    start,
    end,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n')
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(ics)))
  return fetchGoogleCalendarIcs('https://calendar.google.com/calendar/ical/example/basic.ics')
}

afterEach(() => vi.unstubAllGlobals())

it('keeps the subscription out of the request URL and refuses redirects', async () => {
  const url = 'https://calendar.google.com/calendar/ical/example/basic.ics'
  await importEvent('DTSTART:20261122T130000', 'DTEND:20261122T140000')
  expect(fetch).toHaveBeenCalledWith('/api/ics', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
    cache: 'no-store',
    redirect: 'error',
  })
})

describe('Google Calendar ICS event dates', () => {
  it('includes the last occupied date of a cross-day timed event', async () => {
    const events = await importEvent('DTSTART:20261122T130000', 'DTEND:20261126T130000')
    const [event] = mapEventsToTimeflow(events, new Date(2026, 10, 22))

    expect(event.isAllDay).toBe(false)
    expect(event.displayDurationDays).toBe(5)
    expect(formatRange(event.start, event.displayEnd)).toBe('2026-11-22 → 2026-11-26')
    expect(mapEventsToTimeflow(events, new Date(2026, 10, 26))).toHaveLength(1)
    expect(mapEventsToTimeflow(events, new Date(2026, 10, 27))).toHaveLength(0)
  })

  it.each([
    ['a timed event ending at midnight', 'DTSTART:20261122T130000', 'DTEND:20261126T000000'],
    ['an all-day event', 'DTSTART;VALUE=DATE:20261122', 'DTEND;VALUE=DATE:20261126'],
  ])('preserves the exclusive end of %s', async (_name, start, end) => {
    const [event] = await importEvent(start, end)

    expect(event.end).toEqual(new Date(2026, 10, 26))
    expect(event.displayEnd).toEqual(new Date(2026, 10, 25))
  })

  it('keeps a timed event on a single day', async () => {
    const [event] = await importEvent('DTSTART:20261122T130000', 'DTEND:20261122T150000')

    expect(event.end).toEqual(new Date(2026, 10, 23))
    expect(event.displayEnd).toEqual(new Date(2026, 10, 22))
  })

  it('uses local day boundaries across the November clock-change weekend', async () => {
    const [event] = await importEvent('DTSTART:20261031T130000', 'DTEND:20261101T130000')

    expect(event.end).toEqual(new Date(2026, 10, 2))
    expect(event.displayEnd).toEqual(new Date(2026, 10, 1))
  })
})
