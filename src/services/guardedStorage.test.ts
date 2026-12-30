import { describe, expect, it, vi } from 'vitest'
import { checkArchive, needsMigration, readArchive, writeArchive } from './guardedStorage'
import { DATA_KEY, emptyData, LEGACY_GOOGLE_KEY, LEGACY_ICS_KEY, LEGACY_MANUAL_KEY } from './storage'
import { decodeBackup, encodeBackup } from './backup'

const url = 'https://calendar.google.com/calendar/ical/example/basic.ics'
const connected = { ...emptyData(), settings: { icsUrl: url } }
const legacy = { [LEGACY_ICS_KEY]: url, [LEGACY_GOOGLE_KEY]: '[]', [LEGACY_MANUAL_KEY]: '[]' }
function memory(seed: Record<string, string> = {}) {
  const values = new Map(Object.entries(seed))
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  } as Storage
}

describe('archive safety', () => {
  it.each(['edit', 'calendar', 'sync', 'restore', 'reset', 'migrate'] as const)('compares the snapshot before %s', mode => {
    const target = memory({ [DATA_KEY]: JSON.stringify(connected) })
    const base = readArchive(target)
    expect(writeArchive(base, emptyData(), 'reset', target).ok).toBe(true)
    expect(writeArchive(base, connected, mode, target)).toMatchObject({ reason: 'conflict' })
    expect(readArchive(target).data).toEqual(emptyData())
  })

  it('invalidates identical restores without leaking local revisions into backups', async () => {
    const target = memory()
    writeArchive(readArchive(target), connected, 'restore', target)
    const base = readArchive(target)
    expect(writeArchive(base, connected, 'sync', target).ok).toBe(true)
    expect(checkArchive(base, target)).toBeUndefined()
    expect(writeArchive(base, connected, 'restore', target).ok).toBe(true)
    expect(checkArchive(base, target)).toBe('conflict')
    const saved = await decodeBackup(await encodeBackup(readArchive(target).data))
    expect(saved.data).toEqual(connected)
  })

  it('detects deletion and late legacy writes', () => {
    const target = memory({ [DATA_KEY]: JSON.stringify(connected) })
    const base = readArchive(target)
    target.removeItem(DATA_KEY)
    expect(checkArchive(base, target)).toBe('conflict')
    const blank = readArchive(target)
    target.setItem(LEGACY_ICS_KEY, url)
    expect(checkArchive(blank, target)).toBe('conflict')
  })

  it.each(['', '{broken', '{"schemaVersion":2}'])('protects damaged v1 over legacy keys (%s)', raw => {
    const target = memory({ ...legacy, [DATA_KEY]: raw })
    const base = readArchive(target)
    expect(base.damaged).toBe(true)
    expect(needsMigration(base)).toBe(false)
    expect(writeArchive(base, emptyData(), 'edit', target)).toMatchObject({ reason: 'damaged' })
    expect(target.getItem(DATA_KEY)).toBe(raw)
    expect(writeArchive(base, emptyData(), 'restore', target).ok).toBe(true)
    for (const key of Object.keys(legacy)) expect(target.getItem(key)).toBeNull()
  })

  it('does not partially migrate invalid legacy records', () => {
    const target = memory({ ...legacy, [LEGACY_MANUAL_KEY]: '[{}]' })
    const base = readArchive(target)
    expect(base.damaged).toBe(true)
    expect(writeArchive(base, emptyData(), 'migrate', target)).toMatchObject({ reason: 'damaged' })
    expect(target.getItem(DATA_KEY)).toBeNull()
    expect(target.getItem(LEGACY_MANUAL_KEY)).toBe('[{}]')
  })

  it('does not clean up before durable migration', () => {
    const target = memory(legacy)
    const base = readArchive(target)
    expect(needsMigration(base)).toBe(true)
    vi.spyOn(target, 'setItem').mockImplementationOnce(() => { throw Error('full') })
    expect(writeArchive(base, base.data, 'migrate', target)).toMatchObject({ reason: 'write' })
    for (const [key, value] of Object.entries(legacy)) expect(target.getItem(key)).toBe(value)
    expect(writeArchive(base, base.data, 'migrate', target).ok).toBe(true)
    expect(readArchive(target).data).toEqual(connected)
    for (const key of Object.keys(legacy)) expect(target.getItem(key)).toBeNull()
  })

  it('removes calendar remnants without deleting legacy manual records', () => {
    const target = memory({ ...legacy, [DATA_KEY]: JSON.stringify(connected) })
    expect(writeArchive(readArchive(target), emptyData(), 'calendar', target).ok).toBe(true)
    expect(target.getItem(LEGACY_ICS_KEY)).toBeNull()
    expect(target.getItem(LEGACY_GOOGLE_KEY)).toBeNull()
    expect(target.getItem(LEGACY_MANUAL_KEY)).toBe('[]')
  })

  it('keeps a durable empty record and warns on partial cleanup', () => {
    const target = memory({ ...legacy, [DATA_KEY]: JSON.stringify(connected) })
    vi.spyOn(target, 'removeItem').mockImplementationOnce(() => { throw Error('denied') })
    const result = writeArchive(readArchive(target), emptyData(), 'reset', target)
    expect(result).toMatchObject({ ok: true, archive: { cleanupPending: true } })
    expect(readArchive(target)).toMatchObject({ data: emptyData(), cleanupPending: true })
    expect(writeArchive(readArchive(target), emptyData(), 'reset', target)).toMatchObject({ ok: true, archive: { cleanupPending: false } })
    target.removeItem(DATA_KEY)
    expect(readArchive(target).data).toEqual(emptyData())
  })

  it('refuses destructive recovery when reading fails initially or just before a write', () => {
    const target = memory({ [DATA_KEY]: JSON.stringify(connected) })
    const base = readArchive(target)
    const read = vi.spyOn(target, 'getItem').mockImplementation(() => { throw Error('denied') })
    const denied = readArchive(target)
    expect(writeArchive(base, emptyData(), 'reset', target)).toMatchObject({ reason: 'denied' })
    read.mockRestore()
    expect(writeArchive(denied, emptyData(), 'restore', target)).toMatchObject({ reason: 'denied' })
    expect(readArchive(target).data).toEqual(connected)
  })
})
