import { describe, expect, it } from 'vitest'
import { isManualEventDraftDirty } from './manualEvents'

describe('Quick Add draft closing', () => {
  const initial = { title: '年检', startDate: '2026-08-10', endDate: '2026-08-10' }
  it('only requires discard confirmation for meaningful field changes', () => {
    expect(isManualEventDraftDirty(initial, initial)).toBe(false)
    expect(isManualEventDraftDirty({ ...initial, title: '年检提醒' }, initial)).toBe(true)
    expect(isManualEventDraftDirty({ ...initial, endDate: '2026-08-11' }, initial)).toBe(true)
  })
})
