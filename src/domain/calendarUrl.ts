import { calendarUrl, MAX_CALENDAR_URL } from '../../shared/calendarPolicy.js'

// Keep the V1 storage contract independent of stricter network rules.
export function validateStoredCalendarInput(value: string): string {
  if (!value.trim()) return '请输入 ICS 地址'
  let url: URL
  try { url = new URL(value.trim()) } catch { return '请输入完整的 Google Calendar HTTPS ICS 地址' }
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'calendar.google.com') return '请使用 https://calendar.google.com 的 ICS 地址'
  if (url.username || url.password || url.port) return 'ICS 地址不能包含登录凭据或自定义端口'
  return ''
}

export function validateCalendarInput(value: string): string {
  const error = validateStoredCalendarInput(value)
  if (error) return error
  if (value.length > MAX_CALENDAR_URL) return 'ICS 地址过长，请重新复制日历订阅地址'
  return calendarUrl(value) ? '' : '请使用 Google 日历的完整 ICS 订阅地址，不带查询参数或片段'
}

export class CalendarFailure extends Error {
  constructor(readonly kind: 'parse' | 'rate' | 'proxy' | 'input' | 'network') {
    super({
      parse: '日历内容无法解析，已保留上次快照。',
      rate: '日历同步过于频繁，请稍后重试。',
      proxy: '日历读取失败，请检查订阅地址后重试。',
      input: '日历地址不符合订阅格式，请重新复制 ICS 地址。',
      network: '日历加载失败，请检查网络后重新加载。',
    }[kind])
  }
}
