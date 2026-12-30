import type { TimeRadarData } from '../models/types'
import {
  ARCHIVE_KEYS, DATA_KEY, LEGACY_GOOGLE_KEY, LEGACY_ICS_KEY, LEGACY_KEYS,
  decodeArchive, emptyData, isTimeRadarData, normalizeData, readRaw, type RawArchive,
} from './storage'

export interface Archive {
  raw: RawArchive | null
  data: TimeRadarData
  damaged: boolean
  cleanupPending: boolean
}

export function readArchive(target?: Storage): Archive {
  let raw: RawArchive
  try { raw = readRaw(target) }
  catch { return { raw: null, data: emptyData(), damaged: false, cleanupPending: false } }
  const cleanupPending = raw[DATA_KEY] !== null && LEGACY_KEYS.some(key => raw[key] !== null)
  try { return { raw, data: decodeArchive(raw), damaged: false, cleanupPending } }
  catch { return { raw, data: emptyData(), damaged: true, cleanupPending: false } }
}

export function needsMigration(archive: Archive) {
  const { raw } = archive
  return !archive.damaged && !!raw && raw[DATA_KEY] === null && LEGACY_KEYS.some(key => raw[key] !== null)
}

export function checkArchive(archive: Archive, target?: Storage) {
  const expected = archive.raw
  if (!expected) return 'denied'
  try {
    const raw = readRaw(target)
    if (ARCHIVE_KEYS.some(key => raw[key] !== expected[key])) return 'conflict'
  } catch { return 'denied' }
}

export type WriteMode = 'edit' | 'calendar' | 'sync' | 'migrate' | 'restore' | 'reset'
type Result = { ok: true; archive: Archive } | { ok: false; reason: 'denied' | 'conflict' | 'damaged' | 'write' }

// Run synchronously inside the lock. Keep the revision in the same atomic write as
// the data, including for a restore with identical contents. Never export it to B1T.
export function writeArchive(base: Archive, next: TimeRadarData, mode: WriteMode, target?: Storage): Result {
  const issue = checkArchive(base, target)
  if (issue) return { ok: false, reason: issue }
  if (base.damaged && mode !== 'restore' && mode !== 'reset') return { ok: false, reason: 'damaged' }
  if (!isTimeRadarData(next)) return { ok: false, reason: 'write' }
  const data = normalizeData(next)
  if (mode === 'sync' && JSON.stringify(data) === JSON.stringify(base.data)) return { ok: true, archive: base }

  const raw = { ...base.raw! }
  try {
    const value = JSON.stringify({ ...data, revision: crypto.randomUUID() })
    const storage = target ?? localStorage
    storage.setItem(DATA_KEY, value)
    raw[DATA_KEY] = value
  } catch { return { ok: false, reason: 'write' } }

  // The primary record is durable. Never remove it or roll it back if cleanup fails.
  const replaceAll = mode === 'restore' || mode === 'reset' || mode === 'migrate' || needsMigration(base)
  const keys = replaceAll ? LEGACY_KEYS : mode === 'calendar' ? [LEGACY_ICS_KEY, LEGACY_GOOGLE_KEY] as const : []
  let cleanupPending = base.cleanupPending
  for (const key of keys) {
    if (raw[key] === null) continue
    try {
      const storage = target ?? localStorage
      storage.removeItem(key)
      if (storage.getItem(key) === null) raw[key] = null
      else cleanupPending = true
    } catch { cleanupPending = true }
  }
  if (LEGACY_KEYS.every(key => raw[key] === null)) cleanupPending = false
  return { ok: true, archive: { raw, data, damaged: false, cleanupPending } }
}

// Older browsers can serialize the same synchronous check/write section with
// an exclusive IndexedDB transaction. No calendar or backup data enters this DB.
function withTransaction<T>(work: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('time-radar-write-lock', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('mutex')
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const db = open.result
      try {
        const tx = db.transaction('mutex', 'readwrite')
        tx.onabort = () => reject(tx.error)
        const request = tx.objectStore('mutex').get('lock')
        request.onsuccess = () => {
          try { resolve(work()) } catch (error) { reject(error) }
        }
      } catch (error) { reject(error) }
      finally { db.close() }
    }
  })
}

export function withWriteLock<T>(work: () => T): Promise<T> {
  if (navigator.locks) return navigator.locks.request(DATA_KEY, work)
  return withTransaction(work)
}
