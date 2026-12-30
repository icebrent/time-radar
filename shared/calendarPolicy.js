// One policy for new subscriptions, the browser sync client and every proxy hop.
// Stored archives are decoded separately so older data stays recoverable.
export const MAX_CALENDAR_URL = 2048

export function calendarUrl(value) {
  if (typeof value !== 'string' || value.length > MAX_CALENDAR_URL) return null
  const raw = value.trim()
  if (!/^https:\/\/calendar\.google\.com(?::443)?\/calendar\/ical\//i.test(raw)
    || /[\s\x00-\x1f\x7f\\?#]/.test(raw)) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.hostname !== 'calendar.google.com'
      || url.username || url.password || url.port || url.href.length > MAX_CALENDAR_URL) return null
    const path = raw.slice(raw.indexOf('/', 'https://'.length))
    if (path !== url.pathname) return null
    const match = /^\/calendar\/ical\/([^/]+)\/(?:(?:public|private-[A-Za-z0-9_-]+)\/)?(?:basic|full)\.ics$/.exec(path)
    if (!match) return null
    const id = decodeURIComponent(match[1])
    if (!id || id === '.' || id === '..' || /[\s\x00-\x1f\x7f\\/%?]/.test(id)) return null
    return url
  } catch { return null }
}
