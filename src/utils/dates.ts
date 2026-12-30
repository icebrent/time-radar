export function startOfToday() {
  const now = new Date()
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

export function toDateText(date: Date) {
  const year = String(date.getFullYear()).padStart(4, '0')
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function parseLocalDate(value?: string): Date | undefined {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return
  const date = new Date(value + 'T00:00:00')
  // Reject rollover such as February 30, including in restored drafts.
  return toDateText(date) === value ? date : undefined
}

export function addDays(date: Date, days: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + days)
  return result
}

export function formatLead(days: number) {
  if (days < 0) return '已开始'
  if (days === 0) return '今天'
  if (days <= 14) return `${days}天`
  if (days <= 56) return `${Math.ceil(days / 7)}周`
  return `${Math.floor(days / 30)}个月`
}

export function formatDisplayDays(days: number) {
  if (days <= 0) return ''
  if (days <= 14) return `${days}天`
  if (days <= 56) return `${Math.ceil(days / 7)}周`
  return `${Math.floor(days / 30)}个月`
}

export function formatRange(start: Date, displayEnd: Date) {
  const startText = toDateText(start)
  const endText = toDateText(displayEnd)
  return startText === endText ? startText : `${startText} → ${endText}`
}
