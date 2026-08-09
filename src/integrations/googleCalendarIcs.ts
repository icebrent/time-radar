import ICAL from 'ical.js';
import type { RadarEvent } from '../models/types'

const DAY_MS = 24 * 60 * 60 * 1000;

function toStartOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * DAY_MS);
}

function normalizeEndDate(startDate: Date, endDate: Date, isDateOnly: boolean) {
  const start = toStartOfDay(startDate);
  const end = toStartOfDay(endDate);

  // 全天事件：Google ICS 常见为排他结束，直接保留
  if (isDateOnly) {
    return end;
  }

  // 定时事件：同一天内的事件也按“当天全天”处理
  // 内部 end 统一保持排他结束
  if (end <= start) {
    return addDays(start, 1);
  }

  return end;
}

function buildDisplayEnd(startDate: Date, normalizedEndDate: Date) {
  // 界面显示统一用“最后一天”
  const displayEnd = addDays(normalizedEndDate, -1);
  return displayEnd < startDate ? startDate : displayEnd;
}

export async function fetchGoogleCalendarIcs(icsUrl: string): Promise<RadarEvent[]> {
  if (!icsUrl) {
    throw new Error('请先输入 ICS 地址');
  }
  
  const proxyUrl = `/api/ics?url=${encodeURIComponent(icsUrl)}`;
  const res = await fetch(proxyUrl);

  if (!res.ok) {
    throw new Error(`ICS 拉取失败：${res.status}`);
  }

  const text = await res.text();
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
      const end = normalizeEndDate(rawStart, rawEnd, event.startDate.isDate);
      const displayEnd = buildDisplayEnd(start, end);

      return {
        id: event.uid || `ics-${index}`,
        title: event.summary || '未命名事件',
        start,
        end, // 内部：排他结束
        displayEnd, // 显示：最后一天
        isAllDay: event.startDate.isDate,
        source: 'google' as const,
      };
    })
    .filter((event): event is NonNullable<typeof event> => event !== null);

  return events;
}
