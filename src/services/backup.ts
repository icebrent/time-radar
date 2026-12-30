import { Gunzip, gzipSync } from 'fflate'
import type { TimeRadarData } from '../models/types'
import { isTimeRadarData } from './storage'

// Keep the shared application identifiers together to prevent prefix collisions.
export const BACKUP_APPS = { 'item-radar': 'I', 'garden-radar': 'G', 'time-radar': 'T', 'ai-homework': 'H', 'pokemon-sleep-simulator': 'P' } as const
export const MAX_CODE_LENGTH = 7_000_000
export const MAX_JSON_BYTES = 5 * 1024 * 1024
export const MAX_GZIP_BYTES = Math.floor((MAX_CODE_LENGTH - 4) * 3 / 4)
const prefix = `B1${BACKUP_APPS['time-radar']}.`
export class BackupError extends Error {}
const invalid = () => new BackupError('备份损坏或格式无效，请重新导出 Time Radar 备份。')
const tooLarge = () => new BackupError('备份超过容量限制（迁移码 7,000,000 字符，数据 5 MiB）。')

export interface BackupEnvelope {
  format: 'AULOS_BACKUP'
  version: 1
  app: 'time-radar'
  schemaVersion: 1
  exportedAt: string
  data: TimeRadarData
}

export function validateEnvelope(value: unknown): BackupEnvelope {
  if (!value || typeof value !== 'object') throw invalid()
  const envelope = value as BackupEnvelope
  if (envelope.format !== 'AULOS_BACKUP' || envelope.version !== 1) throw new BackupError('不支持的备份封装版本。')
  if (envelope.app !== 'time-radar') throw new BackupError('此备份不属于 Time Radar。')
  if (envelope.schemaVersion !== 1 || !isTimeRadarData(envelope.data)) throw new BackupError('备份数据 schema 不兼容或事件数据无效。')
  if (typeof envelope.exportedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(envelope.exportedAt)
    || !Number.isFinite(Date.parse(envelope.exportedAt)) || new Date(envelope.exportedAt).toISOString() !== envelope.exportedAt) throw invalid()
  return envelope
}

async function collect(stream: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let length = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      length += value.length
      if (length > limit) throw tooLarge()
      chunks.push(value)
    }
  } catch (error) { await reader.cancel().catch(() => {}); throw error }
  finally { reader.releaseLock() }
  const output = new Uint8Array(length)
  let offset = 0
  for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length }
  return output
}

export async function compressGzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (bytes.length > MAX_JSON_BYTES) throw tooLarge()
  const compressed = typeof CompressionStream === 'function'
    ? await collect(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip')), MAX_GZIP_BYTES)
    : new Uint8Array(gzipSync(bytes))
  if (compressed.length > MAX_GZIP_BYTES) throw tooLarge()
  return compressed
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let crc = index
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0)
  return crc >>> 0
})

export async function decompressGzip(bytes: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  if (bytes.length > MAX_GZIP_BYTES) throw tooLarge()
  if (bytes.length < 18 || bytes[0] !== 31 || bytes[1] !== 139 || bytes[2] !== 8 || (bytes[3] & 0xe0)) throw invalid()
  const trailer = new DataView(bytes.buffer, bytes.byteOffset + bytes.length - 8, 8)
  if (trailer.getUint32(4, true) > MAX_JSON_BYTES) throw tooLarge()
  let output: Uint8Array<ArrayBuffer>
  if (typeof DecompressionStream === 'function') {
    try { output = await collect(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')), MAX_JSON_BYTES) }
    catch (error) { if (error instanceof BackupError) throw error; throw invalid() }
  } else {
    const chunks: Uint8Array[] = []
    let length = 0
    const gunzip = new Gunzip(chunk => {
      length += chunk.length
      if (length > MAX_JSON_BYTES) throw tooLarge()
      chunks.push(chunk)
    })
    // V1 exports a single gzip member; reject concatenated members consistently.
    gunzip.onmember = () => { throw invalid() }
    // Feed small chunks so a forged footer cannot cause unbounded allocation.
    for (let offset = 0; offset < bytes.length; offset += 128) gunzip.push(bytes.subarray(offset, offset + 128), offset + 128 >= bytes.length)
    output = new Uint8Array(length)
    let offset = 0
    for (const chunk of chunks) { output.set(chunk, offset); offset += chunk.length }
  }
  // fflate does not validate gzip trailers itself. Check both CRC32 and ISIZE.
  let crc = 0xffffffff
  for (const byte of output) crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255]
  if (((crc ^ 0xffffffff) >>> 0) !== trailer.getUint32(0, true) || output.length !== trailer.getUint32(4, true)) throw invalid()
  return output
}

export async function createBackupFile(data: TimeRadarData) {
  if (!isTimeRadarData(data)) throw new BackupError('当前数据无效，无法导出。')
  const envelope: BackupEnvelope = { format: 'AULOS_BACKUP', version: 1, app: 'time-radar', schemaVersion: 1, exportedAt: new Date().toISOString(), data }
  const json = JSON.stringify(envelope)
  if (json.length > MAX_JSON_BYTES) throw tooLarge()
  return compressGzip(new TextEncoder().encode(json))
}

export async function encodeBackup(data: TimeRadarData) {
  return toBackupCode(await createBackupFile(data))
}

export function toBackupCode(bytes: Uint8Array) {
  let binary = ''
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192))
  const code = prefix + btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  if (code.length > MAX_CODE_LENGTH) throw tooLarge()
  return code
}

export async function decodeBackup(input: string | Uint8Array<ArrayBuffer>): Promise<BackupEnvelope> {
  let bytes: Uint8Array<ArrayBuffer>
  if (typeof input === 'string') {
    if (input.length > MAX_CODE_LENGTH) throw tooLarge()
    const code = input.trim()
    if (!code.startsWith(prefix)) throw new BackupError('仅支持 Time Radar 的 B1T. 迁移码，不接受旧版备份或其他应用的备份。')
    const payload = code.slice(prefix.length)
    if (!/^[A-Za-z0-9_-]+$/.test(payload) || payload.length % 4 === 1) throw invalid()
    const binary = atob(payload.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - payload.length % 4) % 4))
    bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
    // Reject non-canonical pad bits as well as truncated/altered content.
    if (btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== payload) throw invalid()
  } else bytes = input
  const json = new TextDecoder('utf-8', { fatal: true }).decode(await decompressGzip(bytes))
  let parsed: unknown
  try { parsed = JSON.parse(json) } catch { throw invalid() }
  return validateEnvelope(parsed)
}

export async function readBackupFile(file: File) {
  if (file.size > MAX_CODE_LENGTH) throw tooLarge()
  let bytes: Uint8Array<ArrayBuffer>
  try {
    if (typeof file.stream === 'function') bytes = await collect(file.stream(), MAX_CODE_LENGTH)
    else {
      // Older mobile WebViews may lack Blob.stream()/arrayBuffer(). Size is
      // checked before FileReader allocates, independently of filename/MIME.
      bytes = new Uint8Array(await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result as ArrayBuffer)
        reader.onerror = () => reject(reader.error)
        reader.onabort = () => reject(new BackupError('文件读取已取消'))
        reader.readAsArrayBuffer(file)
      }))
    }
  }
  catch (error) { if (error instanceof BackupError) throw error; throw new BackupError('无法读取文件，请检查文件是否可访问后重新选择。') }
  return bytes[0] === 31 && bytes[1] === 139
    ? decodeBackup(bytes)
    : decodeBackup(new TextDecoder('utf-8', { fatal: true }).decode(bytes))
}

export function downloadBackup(bytes: Uint8Array<ArrayBuffer>) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/gzip' }))
  try {
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `time-radar-${new Date().toISOString().slice(0, 10)}.json.gz`
    anchor.click()
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000) }
}
