import { afterEach, describe, expect, it, vi } from 'vitest'
import { gzipSync } from 'fflate'
import { compressGzip, createBackupFile, decodeBackup, decompressGzip, encodeBackup, MAX_CODE_LENGTH, MAX_JSON_BYTES, readBackupFile } from './backup'
import { DATA_KEY, emptyData, loadData, replaceData } from './storage'

const event = { id: 'manual-1', title: '中文・日本語 🌸 "\\\n', start: '2026-10-15T00:00:00.000Z', end: '2026-10-17T00:00:00.000Z', displayEnd: '2026-10-16T00:00:00.000Z', isAllDay: true, source: 'manual' as const, rawStartInput: '2026-10-15', rawEndInput: '2026-10-16' }
const data = { ...emptyData(), manualEvents: [event], googleEvents: [{ ...event, id: 'google-1', source: 'google' as const }], settings: { icsUrl: 'https://calendar.google.com/calendar/ical/private/basic.ics' } }
const nativeCompression = globalThis.CompressionStream
const nativeDecompression = globalThis.DecompressionStream
const rawEnvelope = (patch: Record<string, unknown> = {}) => ({ format: 'AULOS_BACKUP', version: 1, app: 'time-radar', schemaVersion: 1, exportedAt: '2026-10-11T00:00:00.000Z', data, ...patch })
const zip = (value: unknown) => new Uint8Array(gzipSync(new TextEncoder().encode(JSON.stringify(value))))
afterEach(() => vi.unstubAllGlobals())

describe('Backup Format V1', () => {
  it('round trips complete business data through code and binary file without modifying the source', async () => {
    const before = JSON.stringify(data)
    const code = await encodeBackup(data)
    expect(code).toMatch(/^B1T\.[A-Za-z0-9_-]+$/)
    expect((await decodeBackup(code)).data).toEqual(data)
    expect((await decodeBackup(await createBackupFile(data))).data).toEqual(data)
    expect(JSON.stringify(data)).toBe(before)
  })

  it.each([false, true])('rejects damaged CRC, length and truncated gzip (fallback=%s)', async fallback => {
    if (fallback) vi.stubGlobal('DecompressionStream', undefined)
    const bytes = zip(rawEnvelope())
    for (const index of [bytes.length - 8, bytes.length - 4, 20]) {
      const damaged = bytes.slice(); damaged[index] ^= 1
      await expect(decodeBackup(damaged)).rejects.toThrow()
    }
    await expect(decodeBackup(bytes.slice(0, -1))).rejects.toThrow()
    const code = await encodeBackup(data)
    await expect(decodeBackup(code.slice(0, -2))).rejects.toThrow()
    await expect(decodeBackup(code.slice(0, 32) + (code[32] === 'A' ? 'B' : 'A') + code.slice(33))).rejects.toThrow()
  })

  it('rejects other apps, legacy data, invalid envelopes and unsupported schemas', async () => {
    const code = await encodeBackup(data)
    for (const prefix of ['B1I.', 'B1G.', 'B2T.', 'TR1.']) await expect(decodeBackup(prefix + code.slice(4))).rejects.toThrow()
    await expect(decodeBackup(JSON.stringify(data))).rejects.toThrow()
    for (const patch of [{ app: 'garden-radar' }, { version: 2 }, { format: 'OTHER' }, { schemaVersion: 2 }, { exportedAt: '2026-02-30T00:00:00.000Z' }, { data: { ...data, manualEvents: [{ ...event, end: event.start }] } }, { data: { ...data, settings: { icsUrl: 'https://evil.example/calendar' } } }]) {
      await expect(decodeBackup(zip(rawEnvelope(patch)))).rejects.toThrow()
    }
    await expect(decodeBackup(new Uint8Array(gzipSync(new TextEncoder().encode('{broken'))))).rejects.toThrow()
    await expect(decodeBackup(new Uint8Array(gzipSync(new Uint8Array([255]))))).rejects.toThrow()
  })

  it.each([false, true])('aborts excessive decompression even with a forged small ISIZE (fallback=%s)', async fallback => {
    if (fallback) vi.stubGlobal('DecompressionStream', undefined)
    const bytes = new Uint8Array(gzipSync(new Uint8Array(MAX_JSON_BYTES + 1).fill(65)))
    new DataView(bytes.buffer).setUint32(bytes.length - 4, 1, true)
    await expect(decompressGzip(bytes)).rejects.toThrow()
    await expect(decodeBackup('B1T.' + 'A'.repeat(MAX_CODE_LENGTH))).rejects.toThrow('容量')
    await expect(createBackupFile({ ...data, manualEvents: [{ ...event, title: '中'.repeat(MAX_JSON_BYTES / 2) }] })).rejects.toThrow('容量')
  })

  it('supports native and fallback gzip in both directions', async () => {
    const bytes = new TextEncoder().encode(JSON.stringify(rawEnvelope()))
    vi.stubGlobal('CompressionStream', nativeCompression)
    const nativeZip = await compressGzip(bytes)
    vi.stubGlobal('CompressionStream', undefined)
    vi.stubGlobal('DecompressionStream', undefined)
    expect(await decompressGzip(nativeZip)).toEqual(bytes)
    const fallbackZip = await compressGzip(bytes)
    vi.stubGlobal('DecompressionStream', nativeDecompression)
    expect(await decompressGzip(fallbackZip)).toEqual(bytes)
  })

  it('restores a large archive with Chinese and Japanese titles', async () => {
    const large = { ...data, manualEvents: Array.from({ length: 8000 }, (_, index) => ({ ...event, id: `manual-${index}` })) }
    expect((await decodeBackup(await encodeBackup(large))).data).toEqual(large)
  })

  it('identifies file content independently of its filename and limits reading', async () => {
    const file = (bytes: Uint8Array<ArrayBuffer>) => ({ size: bytes.length, stream: () => new ReadableStream({ start(controller) { controller.enqueue(bytes); controller.close() } }) }) as File
    expect((await readBackupFile(file(await createBackupFile(data)))).data).toEqual(data)
    const textFile = file(new TextEncoder().encode(await encodeBackup(data)))
    expect((await readBackupFile(textFile)).data).toEqual(data)
    await expect(readBackupFile({ size: MAX_CODE_LENGTH + 1 } as File)).rejects.toThrow('容量')
    await expect(readBackupFile({ size: 1, stream: () => new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(MAX_CODE_LENGTH + 1)) } }) } as File)).rejects.toThrow('容量')
  })

  it('leaves the saved archive unchanged when validation or durable replacement fails', async () => {
    let saved = JSON.stringify(emptyData())
    const target = { getItem: () => saved, setItem: () => { throw new Error('Quota exceeded') } } as unknown as Storage
    await expect(decodeBackup('B1G.invalid')).rejects.toThrow()
    expect(loadData(target)).toEqual(emptyData())
    const decoded = await decodeBackup(await encodeBackup(data))
    expect(() => replaceData(decoded.data, target)).toThrow('Quota')
    expect(saved).toBe(JSON.stringify(emptyData()))
    expect(DATA_KEY).toBe('time-radar:data:v1')
  })
})
