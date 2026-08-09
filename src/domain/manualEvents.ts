import type { ManualEventInput, RadarEvent } from '../models/types'
import { addDays } from '../utils/dates'

export function isManualEventDraftDirty(current: ManualEventInput, initial: ManualEventInput) {
  return current.title !== initial.title || current.startDate !== initial.startDate || current.endDate !== initial.endDate
}

export function createManualEventPayload(input: ManualEventInput, existingId?: string | null): RadarEvent {
  const start = new Date(`${input.startDate}T00:00:00`)
  const displayEnd = new Date(`${input.endDate}T00:00:00`)
  return {
    id: existingId || `manual-${Date.now()}`,
    title: input.title.trim(),
    start,
    end: addDays(displayEnd, 1),
    displayEnd,
    isAllDay: true,
    source: 'manual',
    rawStartInput: input.startDate,
    rawEndInput: input.endDate,
  }
}

export function validateManualEvent(input: ManualEventInput): { ok: true } | { ok: false; message: string } {
  const title = input.title.trim()
  if (!title) return { ok: false, message: '请输入事件名称' }
  if (title.length > 36) return { ok: false, message: '事件名称不能超过 36 个字符' }
  if (!input.startDate) return { ok: false, message: '请选择开始日期' }
  if (!input.endDate) return { ok: false, message: '请选择结束日期' }
  const start = new Date(`${input.startDate}T00:00:00`)
  const end = new Date(`${input.endDate}T00:00:00`)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return { ok: false, message: '日期无效' }
  if (end < start) return { ok: false, message: '结束日期不能早于开始日期' }
  return { ok: true }
}
