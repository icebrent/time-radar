// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import type { RadarEvent } from './models/types'
import { TimeRadarDataProvider } from './hooks/useTimeRadarData'
import { fetchGoogleCalendarIcs } from './integrations/googleCalendarIcs'
import { DATA_KEY, emptyData } from './services/storage'
import * as backupService from './services/backup'
import { encodeBackup } from './services/backup'
import { Toast } from './components/Toast'

vi.mock('./integrations/googleCalendarIcs', () => ({ fetchGoogleCalendarIcs: vi.fn() }))
const fetchCalendar = vi.mocked(fetchGoogleCalendarIcs)
const url = 'https://calendar.google.com/calendar/ical/example/basic.ics'
const event = { id: 'example', title: '保留的事件', start: '2026-10-15T00:00:00.000Z', end: '2026-10-16T00:00:00.000Z', displayEnd: '2026-10-15T00:00:00.000Z', isAllDay: true, source: 'manual' as const }
const backup = { ...emptyData(), manualEvents: [event] }
const mount = () => render(<TimeRadarDataProvider><App /></TimeRadarDataProvider>)
const settings = () => fireEvent.click(screen.getByRole('button', { name: '设置' }))
const upload = (text: () => Promise<string>) => fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [{ size: 100, stream: () => new ReadableStream({ async start(controller) { try { controller.enqueue(new TextEncoder().encode(await text())); controller.close() } catch (error) { controller.error(error) } } }) }] } })

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('navigator', Object.assign(Object.create(window.navigator), {
    locks: { request: async (_name: string, work: () => unknown) => work() },
  }))
  // jsdom Blob lacks stream(); exercise the actual browser compatibility path.
  vi.stubGlobal('CompressionStream', undefined)
  vi.stubGlobal('DecompressionStream', undefined)
  fetchCalendar.mockReset()
  fetchCalendar.mockResolvedValue([])
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  window.scrollTo = vi.fn()
  vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{ width: 100, height: 40 }] as unknown as DOMRectList)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('Radar conformance workflows', () => {
  it('discards late sync after another tab clears storage even without a storage event', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...backup, settings: { icsUrl: url } }))
    let resolve!: (events: RadarEvent[]) => void
    fetchCalendar.mockReturnValue(new Promise(done => { resolve = done }))
    mount()
    localStorage.setItem(DATA_KEY, JSON.stringify(emptyData()))
    await act(async () => { resolve([]) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!)).toEqual(emptyData())
    expect(screen.getByRole('button', { name: '重新载入' })).toBeTruthy()
  })

  it('cancels in-flight work and stops retries on an external change', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...backup, settings: { icsUrl: url } }))
    fetchCalendar.mockReturnValue(new Promise(() => {}))
    mount(); settings()
    const signal = fetchCalendar.mock.calls[0][1]
    localStorage.removeItem(DATA_KEY)
    act(() => { window.dispatchEvent(new StorageEvent('storage', { key: DATA_KEY })) })
    expect(signal?.aborted).toBe(true)
    expect(screen.getByRole('button', { name: '加载日历' }).hasAttribute('disabled')).toBe(true)
    expect(screen.getByRole('button', { name: '清空所有数据' }).hasAttribute('disabled')).toBe(true)
    expect(fetchCalendar).toHaveBeenCalledTimes(1)
  })

  it('checks again when a queued restore gets the lock', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify(emptyData()))
    mount(); settings()
    upload(async () => encodeBackup(backup))
    await screen.findByRole('dialog')
    let release!: () => void
    const gate = new Promise<void>(resolve => { release = resolve })
    Object.assign(navigator.locks, {
      request: async (_name: string, work: () => unknown) => { await gate; return work() },
    })
    fireEvent.click(screen.getByRole('button', { name: '覆盖并导入' }))
    const newer = JSON.stringify({ ...emptyData(), revision: 'updated' })
    localStorage.setItem(DATA_KEY, newer)
    await act(async () => { release() })
    expect(localStorage.getItem(DATA_KEY)).toBe(newer)
    expect(screen.getByRole('button', { name: '重新载入' })).toBeTruthy()
    expect(screen.queryByText('数据导入成功')).toBeNull()
  })

  it('disables recovery and reset after read denial', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw Error('denied') })
    const write = vi.spyOn(Storage.prototype, 'setItem')
    mount(); settings()
    for (const name of ['选择备份文件', '导出备份', '清空所有数据', '清除 ICS']) {
      expect(screen.getByRole('button', { name }).hasAttribute('disabled')).toBe(true)
    }
    expect(write).not.toHaveBeenCalled()
  })

  it('keeps a saved subscription out of the input until revealed and masks it again on exit', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...backup, settings: { icsUrl: url } }))
    mount(); settings()
    const input = screen.getByLabelText('日历 ICS 地址') as HTMLInputElement
    expect(input.value).toBe('')
    expect(input.type).toBe('password')
    fireEvent.click(screen.getByRole('button', { name: '显示 ICS 地址' }))
    expect(input.value).toBe(url)
    fireEvent(window, new Event('pagehide'))
    expect(input.value).toBe('')
    fireEvent.click(screen.getByRole('button', { name: '显示 ICS 地址' }))
    fireEvent.click(screen.getByRole('button', { name: '首页' }))
    expect(screen.queryByLabelText('日历 ICS 地址')).toBeNull()
    settings()
    expect((screen.getByLabelText('日历 ICS 地址') as HTMLInputElement).value).toBe('')
    await waitFor(() => expect(fetchCalendar).toHaveBeenCalledTimes(1))
  })

  it('keeps unsupported old addresses exportable but never starts an upstream request', () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...backup, settings: { icsUrl: 'https://calendar.google.com/calendar/old' } }))
    mount(); settings()
    expect(screen.getAllByText(/已暂停同步/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: '导出备份' }).hasAttribute('disabled')).toBe(false)
    expect(fetchCalendar).not.toHaveBeenCalled()
  })

  it('discards in-flight exports, pasted codes and revealed addresses on clear', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...backup, settings: { icsUrl: url } }))
    const download = vi.spyOn(backupService, 'downloadBackup').mockImplementation(() => {})
    let finish!: (value: Uint8Array<ArrayBuffer>) => void
    vi.spyOn(backupService, 'createBackupFile').mockReturnValueOnce(new Promise(done => { finish = done }))
    mount(); settings()
    fireEvent.change(screen.getByLabelText('恢复备份'), { target: { value: 'B1T.fixture' } })
    fireEvent.click(screen.getByRole('button', { name: '显示 ICS 地址' }))
    fireEvent.click(screen.getByRole('button', { name: '导出备份' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '清除 ICS' })) })
    await act(async () => { finish(new Uint8Array([1, 2])) })
    expect(download).not.toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: '复制备份码' })).toBeNull()
    expect((screen.getByLabelText('恢复备份') as HTMLTextAreaElement).value).toBe('')
    expect((screen.getByLabelText('日历 ICS 地址') as HTMLInputElement).value).toBe('')
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).settings.icsUrl).toBe('')
  })

  it('clears a previous export when loading a different calendar', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...backup, settings: { icsUrl: url } }))
    vi.spyOn(backupService, 'downloadBackup').mockImplementation(() => {})
    mount(); settings()
    fireEvent.click(screen.getByRole('button', { name: '导出备份' }))
    await screen.findByLabelText('最近导出的 B1T 迁移码')
    const other = 'https://calendar.google.com/calendar/ical/other/public/basic.ics'
    fireEvent.change(screen.getByLabelText('日历 ICS 地址'), { target: { value: other } })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '加载日历' })) })
    expect(screen.queryByLabelText('最近导出的 B1T 迁移码')).toBeNull()
    expect(screen.queryByRole('button', { name: '复制备份码' })).toBeNull()
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).settings.icsUrl).toBe(other)
  })

  it('removes a stale export after deleting a manual event', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify(backup))
    vi.spyOn(backupService, 'downloadBackup').mockImplementation(() => {})
    mount(); settings()
    fireEvent.click(screen.getByRole('button', { name: '导出备份' }))
    await screen.findByLabelText('最近导出的 B1T 迁移码')
    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '删除事件' })) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).manualEvents).toHaveLength(0)
    expect(screen.queryByLabelText('最近导出的 B1T 迁移码')).toBeNull()
  })

  it('focuses an invalid migration code and imports a validated code only after confirmation', async () => {
    mount(); settings()
    const input = screen.getByLabelText('恢复备份')
    fireEvent.change(input, { target: { value: 'B1G.invalid' } })
    fireEvent.click(screen.getByRole('button', { name: '检查并恢复' }))
    await screen.findByText(/仅支持 Time Radar/)
    expect(document.activeElement).toBe(input)
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(localStorage.getItem(DATA_KEY)).toBeNull()
    fireEvent.change(input, { target: { value: await encodeBackup(backup) } })
    fireEvent.click(screen.getByRole('button', { name: '检查并恢复' }))
    await screen.findByRole('dialog')
    expect(screen.getByText(/将导入 1 个手动事件/)).toBeTruthy()
    expect(localStorage.getItem(DATA_KEY)).toBeNull()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '覆盖并导入' })) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!)).toEqual({ ...backup, revision: expect.any(String) })
  })

  it('imports a code text file through FileReader when Blob.stream is unavailable', async () => {
    mount(); settings()
    const file = new File([await encodeBackup(backup)], 'backup.txt', { type: 'text/plain' })
    fireEvent.change(document.querySelector('input[type=file]')!, { target: { files: [file] } })
    await screen.findByRole('dialog')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '覆盖并导入' })) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!)).toEqual({ ...backup, revision: expect.any(String) })
  })

  it('distinguishes a first visit from a saved but empty dataset', () => {
    mount()
    expect(screen.getByRole('heading', { name: '添加第一个事件' })).toBeTruthy()
    cleanup()
    localStorage.setItem(DATA_KEY, JSON.stringify(emptyData()))
    mount()
    expect(screen.getByRole('heading', { name: '暂无即将开始或正在进行的事件' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: '添加第一个事件' })).toBeNull()
  })
  it('labels and focuses invalid ICS input without requesting a calendar', () => {
    mount(); settings()
    const input = screen.getByLabelText('日历 ICS 地址')
    fireEvent.change(input, { target: { value: 'https://example.com/test.ics' } })
    fireEvent.click(screen.getByRole('button', { name: '加载日历' }))
    expect(input.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(input)
    expect(fetchCalendar).not.toHaveBeenCalled()
  })

  it('keeps a manual draft and existing data when storage fails, then permits a retry', async () => {
    mount()
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: '添加事件' }))
    await act(async () => { fireEvent.click(screen.getByRole('dialog').querySelector('.sheet-btn-primary')!) })
    expect(screen.getByText('请输入事件名称')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('事件名称'), { target: { value: '新事件' } })
    fireEvent.change(screen.getByLabelText('开始日期'), { target: { value: '2026-10-15' } })
    fireEvent.change(screen.getByLabelText('结束日期'), { target: { value: '2026-10-16' } })
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Quota exceeded', 'QuotaExceededError') })
    await act(async () => { fireEvent.click(screen.getByRole('dialog').querySelector('.sheet-btn-primary')!) })
    expect(screen.getByLabelText('事件名称').getAttribute('value')).toBe('新事件')
    expect(localStorage.getItem(DATA_KEY)).toBeNull()
    expect(screen.queryByText('手动事件已保存')).toBeNull()
    expect(screen.queryByText('请输入事件名称')).toBeNull()
    expect(screen.getAllByText(/保存失败/).length).toBeGreaterThan(0)
    write.mockRestore()
    await act(async () => { fireEvent.click(screen.getByRole('dialog').querySelector('.sheet-btn-primary')!) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).manualEvents[0].title).toBe('新事件')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('手动事件已保存')).toBeTruthy()
  })

  it('validates before import confirmation and only closes after a successful durable replacement', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify(emptyData()))
    mount(); settings()
    upload(async () => '{broken')
    await screen.findByText(/仅支持 Time Radar/)
    expect(screen.queryByRole('dialog')).toBeNull()
    upload(async () => encodeBackup(backup))
    await screen.findByRole('dialog')
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).manualEvents).toEqual([])
    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    upload(async () => encodeBackup(backup))
    await screen.findByRole('dialog')
    const write = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Storage denied') })
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '覆盖并导入' })) })
    expect(screen.getByRole('dialog')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).manualEvents).toEqual([])
    expect(screen.queryByText('数据导入成功')).toBeNull()
    write.mockRestore()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '覆盖并导入' })) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).manualEvents[0].title).toBe(event.title)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((document.querySelector('input[type=file]') as HTMLInputElement).value).toBe('')
  })

  it('shows an actionable file-read error', async () => {
    mount(); settings()
    upload(async () => { throw new Error('Cannot read') })
    await screen.findByText(/无法读取文件/)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('preserves corrupt stored data until explicit recovery', async () => {
    localStorage.setItem(DATA_KEY, '{broken')
    mount(); settings()
    expect(screen.getByText(/读取本地数据失败/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '导出备份' }).hasAttribute('disabled')).toBe(true)
    upload(async () => encodeBackup(backup))
    await screen.findByRole('dialog')
    expect(localStorage.getItem(DATA_KEY)).toBe('{broken')
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '覆盖并导入' })) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!).manualEvents).toHaveLength(1)
    expect(screen.queryByText(/读取本地数据失败/)).toBeNull()
  })

  it('labels a failed-sync snapshot and can retry the same URL without invalidating the field', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...emptyData(), settings: { icsUrl: url }, googleEvents: [{ ...event, source: 'google' }] }))
    fetchCalendar.mockRejectedValueOnce(new Error('Network unavailable')).mockResolvedValue([])
    mount()
    await waitFor(() => expect(screen.getAllByText(/日历加载失败，请检查地址/).length).toBeGreaterThan(0))
    expect(screen.queryByText(/Network unavailable/)).toBeNull()
    expect(screen.getByText(/正在显示已保存的日历快照/)).toBeTruthy()
    settings()
    expect(screen.getByLabelText('日历 ICS 地址').hasAttribute('aria-invalid')).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: '加载日历' }))
    await waitFor(() => expect(fetchCalendar).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(JSON.parse(localStorage.getItem(DATA_KEY)!).googleEvents).toEqual([]))
    fireEvent.click(screen.getByRole('button', { name: '首页' }))
    expect(screen.queryByText(/正在显示已保存的日历快照/)).toBeNull()
    expect(screen.getByText('暂无即将开始或正在进行的事件')).toBeTruthy()
  })

  it('does not restore an in-flight calendar after clearing all data', async () => {
    localStorage.setItem(DATA_KEY, JSON.stringify({ ...emptyData(), settings: { icsUrl: url } }))
    let resolve!: (events: Awaited<ReturnType<typeof fetchGoogleCalendarIcs>>) => void
    fetchCalendar.mockReturnValue(new Promise(done => { resolve = done }))
    mount(); settings()
    fireEvent.click(screen.getByRole('button', { name: '清空所有数据' }))
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: '全部清空' })) })
    await act(async () => { resolve([{ ...event, start: new Date(event.start), end: new Date(event.end), displayEnd: new Date(event.displayEnd), source: 'google' }]) })
    expect(JSON.parse(localStorage.getItem(DATA_KEY)!)).toEqual({ ...emptyData(), revision: expect.any(String) })
  })

  it('contains focus in the top dialog and restores the sheet opener after dismissal', () => {
    mount()
    const opener = within(screen.getByRole('navigation')).getByRole('button', { name: '添加事件' })
    opener.focus(); fireEvent.click(opener)
    const title = screen.getByLabelText('事件名称')
    fireEvent.change(title, { target: { value: '未保存内容' } })
    const sheetClose = screen.getByRole('button', { name: '关闭添加事件面板' })
    sheetClose.focus(); fireEvent.click(sheetClose)
    const top = screen.getByRole('dialog', { name: '放弃未保存的更改？' })
    expect(top.contains(document.activeElement)).toBe(true)
    opener.focus()
    expect(top.contains(document.activeElement)).toBe(true)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: '关闭添加事件面板' }))
    expect(document.body.style.overflow).toBe('hidden')
    fireEvent.keyDown(document, { key: 'Escape' })
    fireEvent.click(screen.getByRole('button', { name: '放弃更改' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
    expect(document.body.style.overflow).toBe('')
  })

  it('tracks the visible viewport when a keyboard reduces the available sheet space', () => {
    const visual = Object.assign(new EventTarget(), { height: 740, offsetTop: 0 })
    vi.stubGlobal('visualViewport', visual)
    mount()
    fireEvent.click(within(screen.getByRole('navigation')).getByRole('button', { name: '添加事件' }))
    act(() => { visual.height = 360; visual.offsetTop = 12; visual.dispatchEvent(new Event('resize')) })
    const overlay = document.querySelector<HTMLElement>('.sheet-overlay')!
    expect(overlay.style.height).toBe('360px')
    expect(overlay.style.top).toBe('12px')
  })

  it('retains a closing sheet for its exit motion and then restores the opener', () => {
    vi.useFakeTimers()
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    mount()
    const opener = within(screen.getByRole('navigation')).getByRole('button', { name: '添加事件' })
    opener.focus(); fireEvent.click(opener)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.querySelector('.sheet-overlay.exiting')).toBeTruthy()
    expect(document.body.style.overflow).toBe('hidden')
    act(() => vi.advanceTimersByTime(220))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
    expect(document.body.style.overflow).toBe('')
  })
})

describe('Toast reading lifecycle', () => {
  it('pauses on pointer and keyboard focus and resumes with the remaining time', () => {
    vi.useFakeTimers()
    const dismiss = vi.fn()
    render(<Toast toast={{ id: 'test', kind: 'info', message: '需要阅读的提示' }} onDismiss={dismiss} />)
    const toast = screen.getByRole('status')
    act(() => vi.advanceTimersByTime(2000))
    fireEvent.mouseEnter(toast)
    act(() => vi.advanceTimersByTime(6000))
    expect(dismiss).not.toHaveBeenCalled()
    fireEvent.focus(screen.getByRole('button', { name: '关闭提示' }))
    fireEvent.mouseLeave(toast)
    act(() => vi.advanceTimersByTime(6000))
    expect(dismiss).not.toHaveBeenCalled()
    fireEvent.blur(screen.getByRole('button', { name: '关闭提示' }), { relatedTarget: document.body })
    act(() => vi.advanceTimersByTime(3000))
    expect(dismiss).toHaveBeenCalledTimes(1)
  })
})
