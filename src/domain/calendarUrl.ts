export function validateCalendarInput(value: string): string {
  if (!value.trim()) return '请输入 ICS 地址'
  let url: URL
  try { url = new URL(value.trim()) } catch { return '请输入完整的 Google Calendar HTTPS ICS 地址' }
  if (url.protocol !== 'https:' || url.hostname.toLowerCase() !== 'calendar.google.com') return '请使用 https://calendar.google.com 的 ICS 地址'
  if (url.username || url.password || url.port) return 'ICS 地址不能包含登录凭据或自定义端口'
  return ''
}
