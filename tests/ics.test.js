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
    await expect(fetchCalendar(new URL('https://calendar.google.com/calendar/ical/example/public/basic.ics'), vi.fn().mockResolvedValue(new Response('', { status: 302, headers: { location: 'https://example.com/a.ics' } })))).rejects.toThrow('Only Google Calendar')
    await expect(fetchCalendar(new URL('https://calendar.google.com/calendar/ical/example/public/basic.ics'), vi.fn().mockResolvedValue(new Response('BEGIN:VCALENDAR', { headers: { 'content-length': String(2 * 1024 * 1024 + 1) } })))).rejects.toThrow('too large')
    await expect(fetchCalendar(new URL('https://calendar.google.com/calendar/ical/example/public/basic.ics'), vi.fn().mockResolvedValue(new Response(new Uint8Array(2 * 1024 * 1024 + 1))))).rejects.toThrow('too large')
    await expect(fetchCalendar(new URL('https://calendar.google.com/calendar/ical/example/public/basic.ics'), vi.fn().mockResolvedValue(new Response('<html>login</html>')))).rejects.toThrow('not an ICS calendar')
  })

  it('follows at most a bounded redirect when the destination remains allowed', async () => {
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(new Response('', { status: 302, headers: { location: '/calendar/ical/example/basic.ics' } }))
      .mockResolvedValueOnce(new Response('BEGIN:VCALENDAR\nEND:VCALENDAR'))
    await expect(fetchCalendar(new URL('https://calendar.google.com/calendar/ical/example/public/basic.ics'), fetchImpl)).resolves.toContain('BEGIN:VCALENDAR')
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})

describe('ICS request privacy', () => {
  const url = 'https://calendar.google.com/calendar/ical/example/basic.ics'
  const request = { method: 'POST', headers: { host: 'radar.example', origin: 'https://radar.example', 'content-type': 'application/json; charset=utf-8' }, body: { url } }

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

  it('rejects missing or foreign browser origins before contacting Google', async () => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    for (const patch of [{ origin: undefined }, { origin: 'https://other.example' }, { 'sec-fetch-site': 'cross-site' }]) {
      const result = await call({ ...request, headers: { ...request.headers, ...patch } })
      expect(result.status).toHaveBeenCalledWith(403)
      expect(result.setHeader).toHaveBeenCalledWith('Cross-Origin-Resource-Policy', 'same-origin')
    }
    expect(upstream).not.toHaveBeenCalled()
  })

  it('bounds the request and rejects extra fields and query strings', async () => {
    const upstream = vi.fn()
    vi.stubGlobal('fetch', upstream)
    for (const req of [
      { ...request, body: { url, extra: true } },
      { ...request, url: '/api/ics?anything' },
      { ...request, body: { url: 'https://calendar.google.com/calendar/' } },
    ]) expect((await call(req)).status).toHaveBeenCalledWith(400)
    expect((await call({ ...request, headers: { ...request.headers, 'content-length': '8193' } })).status).toHaveBeenCalledWith(413)
    expect((await call({ ...request, body: { url: 'x'.repeat(8193) } })).status).toHaveBeenCalledWith(413)
    expect(upstream).not.toHaveBeenCalled()
  })

  it('limits each client independently and restores access after the window', async () => {
    const upstream = vi.fn(async () => new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR'))
    vi.stubGlobal('fetch', upstream)
    const client = { ...request, socket: { remoteAddress: '192.0.2.30' } }
    const now = Date.now()
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now)
    try {
      for (let i = 0; i < 30; i++) expect((await call(client)).status).toHaveBeenCalledWith(200)
      const limited = await call(client)
      expect(limited.status).toHaveBeenCalledWith(429)
      expect(limited.setHeader).toHaveBeenCalledWith('Retry-After', '60')
      expect(upstream).toHaveBeenCalledTimes(30)
      expect((await call({ ...client, socket: { remoteAddress: '192.0.2.31' } })).status).toHaveBeenCalledWith(200)
      clock.mockReturnValue(now + 60000)
      expect((await call(client)).status).toHaveBeenCalledWith(200)
    } finally { clock.mockRestore() }
  })

  it('rejects a same-host redirect outside calendar feeds and limits redirect count', async () => {
    const redirect = vi.fn(async () => Response.redirect('https://calendar.google.com/calendar/'))
    await expect(fetchCalendar(new URL(url), redirect)).rejects.toThrow()
    expect(redirect).toHaveBeenCalledTimes(1)
    const loop = vi.fn(async () => Response.redirect(url))
    await expect(fetchCalendar(new URL(url), loop)).rejects.toThrow('redirect')
    expect(loop).toHaveBeenCalledTimes(4)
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
