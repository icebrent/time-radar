import { afterEach, describe, expect, it, vi } from 'vitest'
import handler, { fetchCalendar, validateCalendarUrl } from '../api/ics.js'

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
})

describe('ICS request privacy', () => {
  const url = 'https://calendar.google.com/calendar/ical/example/basic.ics'
  const request = { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, body: { url } }

  afterEach(() => vi.unstubAllGlobals())

  async function call(req) {
    const send = vi.fn()
    const status = vi.fn(() => ({ send }))
    const setHeader = vi.fn()
    await handler(req, { status, setHeader })
    expect(setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store')
    return { status, send, setHeader }
  }

  it('only accepts the URL in a JSON POST body', async () => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    const legacy = await call({ method: 'GET', query: { url } })
    expect(legacy.status).toHaveBeenCalledWith(405)
    expect(legacy.setHeader).toHaveBeenCalledWith('Allow', 'POST')
    expect((await call({ ...request, headers: {} })).status).toHaveBeenCalledWith(415)
    for (const body of [undefined, {}, { url: [url] }, { url: 'https://example.com/calendar.ics' }]) {
      const result = await call({ ...request, body, query: { url } })
      expect(result.status).toHaveBeenCalledWith(400)
      expect(result.send).toHaveBeenCalledWith('Invalid calendar URL')
    }
    expect(upstream).not.toHaveBeenCalled()
  })

  it('does not return upstream errors containing the subscription', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Failed: ' + url)))
    const result = await call(request)
    expect(result.status).toHaveBeenCalledWith(502)
    expect(result.send).toHaveBeenCalledWith('Calendar fetch failed')
  })

  it('serves a synthetic calendar from a valid POST', async () => {
    const text = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR'
    const upstream = vi.fn().mockResolvedValue(new Response(text))
    vi.stubGlobal('fetch', upstream)
    const result = await call(request)
    expect(upstream.mock.calls[0][0].href).toBe(url)
    expect(result.status).toHaveBeenCalledWith(200)
    expect(result.setHeader).toHaveBeenCalledWith('Content-Type', 'text/calendar; charset=utf-8')
    expect(result.send).toHaveBeenCalledWith(text)
  })
})
