import { describe, expect, it, vi } from 'vitest'
import handler, { fetchCalendar, validateCalendarUrl } from './ics'

describe('ICS proxy boundary', () => {
  it('only accepts HTTPS Google Calendar URLs without credentials or ports', () => {
    expect(validateCalendarUrl('https://calendar.google.com/calendar/ical/example/basic.ics').hostname).toBe('calendar.google.com')
    for (const value of ['http://calendar.google.com/a.ics', 'https://example.com/a.ics', 'https://user:pass@calendar.google.com/a.ics', 'https://calendar.google.com:444/a.ics']) {
      expect(() => validateCalendarUrl(value)).toThrow()
    }
  })

  it('rejects unsafe redirects, oversized responses and non-calendar content', async () => {
    await expect(fetchCalendar(new URL('https://calendar.google.com/a.ics'), vi.fn().mockResolvedValue(new Response('', { status: 302, headers: { location: 'https://example.com/a.ics' } })))).rejects.toThrow('Only Google Calendar')
    await expect(fetchCalendar(new URL('https://calendar.google.com/a.ics'), vi.fn().mockResolvedValue(new Response('BEGIN:VCALENDAR', { headers: { 'content-length': String(2 * 1024 * 1024 + 1) } })))).rejects.toThrow('too large')
    await expect(fetchCalendar(new URL('https://calendar.google.com/a.ics'), vi.fn().mockResolvedValue(new Response(new Uint8Array(2 * 1024 * 1024 + 1))))).rejects.toThrow('too large')
    await expect(fetchCalendar(new URL('https://calendar.google.com/a.ics'), vi.fn().mockResolvedValue(new Response('<html>login</html>')))).rejects.toThrow('not an ICS calendar')
  })

  it('follows at most a bounded redirect when the destination remains allowed', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 302, headers: { location: '/calendar/ical/example/basic.ics' } }))
      .mockResolvedValueOnce(new Response('BEGIN:VCALENDAR\nEND:VCALENDAR'))
    await expect(fetchCalendar(new URL('https://calendar.google.com/start'), fetchImpl)).resolves.toContain('BEGIN:VCALENDAR')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })

  it('returns 400 before fetching a disallowed target', async () => {
    const send = vi.fn()
    const status = vi.fn(() => ({ send }))
    const setHeader = vi.fn()
    await handler({ method: 'GET', query: { url: 'https://127.0.0.1/private.ics' } }, { status, setHeader })
    expect(status).toHaveBeenCalledWith(400)
    expect(send).toHaveBeenCalledWith('Only Google Calendar ICS URLs are allowed')
  })
})
