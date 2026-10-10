import { describe, expect, it } from 'vitest'
import { validateCalendarInput } from './calendarUrl'

describe('calendar field validation', () => {
  it('accepts the proxy-supported Google Calendar HTTPS source', () => {
    expect(validateCalendarInput(' https://calendar.google.com/calendar/ical/example/basic.ics ')).toBe('')
  })
  it.each(['', 'not a url', 'http://calendar.google.com/test.ics', 'https://example.com/test.ics', 'https://user:pass@calendar.google.com/test.ics', 'https://calendar.google.com:8443/test.ics'])('rejects unsupported input before starting a request: %s', value => {
    expect(validateCalendarInput(value)).not.toBe('')
  })
})
