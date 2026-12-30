import { CalendarFailure, validateCalendarInput } from '../domain/calendarUrl'
import { toDateText } from '../utils/dates'
import ICAL from 'ical.js';
import type { RadarEvent } from '../models/types'

function toStartOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function normalizeEndDate(start: Date, endDate: Date, isDateOnly: boolean) {
  const end = toStartOfDay(endDate);

  // 全天事件：Google ICS 常见为排他结束，直接保留
  if (isDateOnly) {
    return end;
  }

  // 定时事件至少占用开始当天。
  if (end <= start) {
    return addDays(start, 1);
  }

  // 定时事件在当天开始后结束时，占用结束当天。
  return endDate.getTime() === end.getTime() ? end : addDays(end, 1);
}

function buildDisplayEnd(startDate: Date, normalizedEndDate: Date) {
  // 界面显示统一用“最后一天”
  const displayEnd = addDays(normalizedEndDate, -1);
  return displayEnd < startDate ? startDate : displayEnd;
}

export async function fetchGoogleCalendarIcs(icsUrl: string, signal?: AbortSignal): Promise<RadarEvent[]> {
  if (validateCalendarInput(icsUrl)) throw new CalendarFailure('input')
  let text: string
  try {
    const res = await fetch('/api/ics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: icsUrl }),
      ...(signal ? { signal } : {}),
      cache: 'no-store',
      redirect: 'error',
    })
    if (!res.ok) throw new CalendarFailure(res.status === 429 ? 'rate' : 'proxy')
    text = await res.text()
  } catch (error) {
    if (error instanceof CalendarFailure) throw error
    throw new CalendarFailure('network')
  }
  try {
    return parseCalendar(text)
  } catch {
    // Parser exceptions can include the offending line of a private event.
    throw new CalendarFailure('parse')
  }
}

function parseCalendar(text: string): RadarEvent[] {
  const jcalData = ICAL.parse(text);
  const comp = new ICAL.Component(jcalData);
  const vevents = comp.getAllSubcomponents('vevent');

  const events = vevents
    .map((vevent, index) => {
      const event = new ICAL.Event(vevent);

      const rawStart = event.startDate?.toJSDate();
      const rawEnd = event.endDate?.toJSDate();

      if (!rawStart || !rawEnd) return null;

      const start = toStartOfDay(rawStart);
      const end = normalizeEndDate(start, rawEnd, event.startDate.isDate);
      const displayEnd = buildDisplayEnd(start, end);

      return {
        id: event.uid || `ics-${index}`,
        title: event.summary || '未命名事件',
        start,
        end, // 内部：排他结束
        displayEnd, // 显示：最后一天
        isAllDay: event.startDate.isDate,
        ...(event.startDate.isDate ? {
          rawStartInput: toDateText(start),
          rawEndInput: toDateText(displayEnd),
        } : {}),
        source: 'google' as const,
      };
    })
    .filter((event): event is NonNullable<typeof event> => event !== null);

  return events;
}
