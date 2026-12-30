import { createHmac, randomBytes } from 'node:crypto'
import { calendarUrl } from '../shared/calendarPolicy.js'

const MAX_REQUEST_BYTES = 8192
const WINDOW_MS = 60_000
const MAX_REQUESTS = 30
const MAX_CLIENTS = 2048
const salt = randomBytes(32)
const clients = new Map()

function sameOrigin(headers) {
  const { origin, host } = headers
  if (!host || !origin || (headers['sec-fetch-site'] && headers['sec-fetch-site'] !== 'same-origin')) return false
  if (origin === 'https://' + host) return true
  return /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(host) && origin === 'http://' + host
}

// Best-effort per live instance. No subscription or raw client IP in the counters.
function retryAfter(req) {
  const now = Date.now()
  for (const [id, entry] of clients) {
    if (entry.until > now) break
    clients.delete(id)
  }
  const ip = (process.env.VERCEL && req.headers['x-vercel-forwarded-for']) || req.socket?.remoteAddress || 'unknown'
  const id = createHmac('sha256', salt).update(String(ip)).digest('hex')
  let entry = clients.get(id)
  if (!entry) {
    if (clients.size >= MAX_CLIENTS) return 60
    entry = { count: 0, until: now + WINDOW_MS }
    clients.set(id, entry)
  }
  if (++entry.count > MAX_REQUESTS) return Math.ceil((entry.until - now) / 1000)
  return 0
}

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const FETCH_TIMEOUT_MS = 10_000

export function validateCalendarUrl(value) {
  const url = calendarUrl(value)
  if (!url) throw new Error('Only Google Calendar ICS URLs are allowed')
  return url
}

export async function fetchCalendar(url, fetchImpl = fetch) {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  let currentUrl = validateCalendarUrl(url.href)
  let response
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    response = await fetchImpl(currentUrl, {
      headers: { 'User-Agent': 'Time-Radar-Calendar-Proxy/1.0', Accept: 'text/calendar,text/plain;q=0.9' },
      redirect: 'manual',
      signal,
    })
    if (![301, 302, 303, 307, 308].includes(response.status)) break
    await response.body?.cancel()
    const location = response.headers.get('location')
    if (!location || redirects === 3) throw new Error('Calendar redirect is not allowed')
    currentUrl = validateCalendarUrl(new URL(location, currentUrl).href)
  }
  if (!response) throw new Error('Calendar fetch failed')
  if (!response.ok) {
    await response.body?.cancel()
    throw new Error('Calendar fetch failed')
  }
  const declaredSize = Number(response.headers.get('content-length') || 0)
  if (declaredSize > MAX_RESPONSE_BYTES) {
    await response.body?.cancel()
    throw new Error('Calendar response is too large')
  }
  if (!response.body) throw new Error('Calendar response is empty')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const chunks = []
  let received = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    received += value.byteLength
    if (received > MAX_RESPONSE_BYTES) {
      await reader.cancel()
      throw new Error('Calendar response is too large')
    }
    chunks.push(decoder.decode(value, { stream: true }))
  }
  const text = chunks.join('') + decoder.decode()
  if (!text.trim().startsWith('BEGIN:VCALENDAR') || !text.trim().endsWith('END:VCALENDAR')) throw new Error('Response is not an ICS calendar')
  return text
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).send('Method not allowed')
  }
  if (req.headers?.['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return res.status(415).send('Expected JSON')
  }

  const headers = req.headers
  if (!sameOrigin(headers)) return res.status(403).send('Same-origin request required')
  if (Number(headers['content-length']) > MAX_REQUEST_BYTES) return res.status(413).send('Request too large')
  const wait = retryAfter(req)
  if (wait) {
    res.setHeader('Retry-After', String(wait))
    return res.status(429).send('Too many requests')
  }

  let url
  try {
    const body = req.body
    if (req.url?.includes('?') || Object.keys(req.query ?? {}).length || !body
      || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'url')
      || typeof body.url !== 'string') return res.status(400).send('Invalid calendar URL')
    if (Buffer.byteLength(JSON.stringify(body)) > MAX_REQUEST_BYTES) return res.status(413).send('Request too large')
    url = validateCalendarUrl(body.url)
  } catch {
    return res.status(400).send('Invalid calendar URL')
  }

  try {
    const text = await fetchCalendar(url)
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
    return res.status(200).send(text)
  } catch {
    // Upstream errors may contain the private subscription URL.
    return res.status(502).send('Calendar fetch failed')
  }
}
