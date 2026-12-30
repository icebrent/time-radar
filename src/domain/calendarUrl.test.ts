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

it.each([
  'calendar/ical/ja.japanese%23holiday%40group.v.calendar.google.com/public/basic.ics',
  'calendar/ical/example%40example.invalid/private-fake_token/basic.ics',
  'calendar/ical/example/public/full.ics',
])('accepts supported feed formats: %s', path => {
  expect(validateCalendarInput('https://calendar.google.com/' + path)).toBe('')
})

it.each([
  'calendar/', 'calendar/ical/id/public/basic.ics?key=fixture', 'calendar/ical/id/public/basic.ics#fragment',
  'calendar/ical/id%2Fother/public/basic.ics', 'calendar/ical/id/other/basic.ics', 'calendar/ical/id/public/list.html',
  'calendar/ical/' + 'x'.repeat(2048) + '/basic.ics',
])('rejects unsupported input %#', path => {
  expect(validateCalendarInput('https://calendar.google.com/' + path)).not.toBe('')
})
