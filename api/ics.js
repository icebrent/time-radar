const ALLOWED_HOSTS = new Set(['calendar.google.com'])
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024
const FETCH_TIMEOUT_MS = 10_000

export function validateCalendarUrl(value) {
  if (typeof value !== 'string' || !value.trim()) throw new Error('Missing url')
  let url
  try { url = new URL(value.trim()) } catch { throw new Error('Invalid url') }
  if (url.protocol !== 'https:') throw new Error('Only HTTPS calendar URLs are allowed')
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) throw new Error('Only Google Calendar ICS URLs are allowed')
  if (url.username || url.password || url.port) throw new Error('Calendar URL credentials and custom ports are not allowed')
  return url
}

export async function fetchCalendar(url, fetchImpl = fetch) {
  const signal = AbortSignal.timeout(FETCH_TIMEOUT_MS)
  let currentUrl = url
  let response
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    response = await fetchImpl(currentUrl, {
      headers: { 'User-Agent': 'Time-Radar-Calendar-Proxy/1.0', Accept: 'text/calendar,text/plain;q=0.9' },
      redirect: 'manual',
      signal,
    })
    if (response.status < 300 || response.status >= 400) break
    const location = response.headers.get('location')
    if (!location || redirects === 3) throw new Error('Calendar redirect is not allowed')
    currentUrl = validateCalendarUrl(new URL(location, currentUrl).href)
  }
  if (!response) throw new Error('Calendar fetch failed')
  if (!response.ok) throw new Error(`Calendar fetch failed: ${response.status}`)
  const declaredSize = Number(response.headers.get('content-length') || 0)
  if (declaredSize > MAX_RESPONSE_BYTES) throw new Error('Calendar response is too large')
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
  if (!text.includes('BEGIN:VCALENDAR')) throw new Error('Response is not an ICS calendar')
  return text
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST')
    return res.status(405).send('Method not allowed')
  }
  if (req.headers?.['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json') {
    return res.status(415).send('Expected JSON')
  }

  let url
  try {
    url = validateCalendarUrl(req.body?.url)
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
