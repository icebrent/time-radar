import { Minus, Plus } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useState, type MouseEvent } from 'react'
import { useTimeRadarData } from '../hooks/useTimeRadarData'
import type { MappedRadarEvent, SegmentKey, SegmentSelection, ViewMode } from '../models/types'
import { formatDisplayDays, formatLead, formatRange, startOfToday } from '../utils/dates'
import { DEFAULT_TIMELINE_WIDTH, getScaleProfile, mapEventsToTimeflow } from '../utils/timeflowMapper'
import { buildBarStyle, buildLegendExample, COLOR_DURATION, COLOR_WAIT, durationTooltipLines, EventBar, TimelineTrack, TooltipBubble, useElementWidth, waitTooltipLines } from '../components/Timeline'
import { Button, EmptyState } from '../components/ui'

const MODE_LABELS: Record<ViewMode, string> = { day: '日', week: '周' }
const GROUP_ORDER = [
  ['within7', '7 天内'],
  ['thisMonth', '本月'],
  ['later', '更晚'],
  ['active', '进行中'],
] as const

export function RadarPage({ onAdd, onSettings }: { onAdd: () => void; onSettings: () => void }) {
  const { events, data, loading, error, storageError, hasLoaded, hasSavedData } = useTimeRadarData()
  const today = startOfToday()
  const [viewMode, setViewMode] = useState<ViewMode>('day')
  const [selected, setSelected] = useState<SegmentSelection | null>(null)
  const [hovered, setHovered] = useState<SegmentSelection | null>(null)
  const [expandedId, setExpandedId] = useState<string | null>(null)
  const [legendOpen, setLegendOpen] = useState(false)
  const [legendRef, legendWidth] = useElementWidth(DEFAULT_TIMELINE_WIDTH, legendOpen)
  const [listRef, listWidth] = useElementWidth()
  const legendProfile = useMemo(() => getScaleProfile(viewMode, legendWidth), [legendWidth, viewMode])
  const profile = useMemo(() => getScaleProfile(viewMode, listWidth), [listWidth, viewMode])
  const items = useMemo(() => mapEventsToTimeflow(events, today, viewMode, listWidth), [events, listWidth, today, viewMode])
  const legendExample = useMemo(() => buildLegendExample(today, viewMode, legendWidth), [legendWidth, today, viewMode])

  useEffect(() => { setSelected(null); setHovered(null) }, [viewMode])
  useLayoutEffect(() => {
    document.querySelectorAll<HTMLButtonElement>('.event-row .expand-btn').forEach((button, index) => {
      const contentId = `time-event-detail-${index}`
      const expanded = button.getAttribute('aria-label')?.startsWith('收起') ?? false
      button.setAttribute('aria-expanded', String(expanded))
      button.setAttribute('aria-controls', contentId)
      button.closest('.event-row')?.querySelector<HTMLElement>('.event-detail-block')?.setAttribute('id', contentId)
    })
  }, [expandedId, items])

  const groups = {
    within7: items.filter(item => !item.isActive && item.startLeadDays <= 7),
    thisMonth: items.filter(item => !item.isActive && item.startLeadDays > 7 && item.startLeadDays <= 30),
    later: items.filter(item => !item.isActive && item.startLeadDays > 30),
    active: items.filter(item => item.isActive),
  }
  const select = (id: string, segmentKey: SegmentKey) => setSelected({ id, segmentKey })
  const hover = (id: string, segmentKey: SegmentKey) => setHovered({ id, segmentKey })
  const clearHover = (id: string, segmentKey: SegmentKey) => setHovered(previous => previous?.id === id && previous.segmentKey === segmentKey ? null : previous)
  const clearSegments = () => { setSelected(null); setHovered(null) }
  const snapshotStale = data.googleEvents.length > 0 && (loading || !!error || !hasLoaded)
  const firstUse = !hasSavedData && events.length === 0 && !data.settings.icsUrl && !storageError
  const emptyTitle = storageError ? '本地数据需要处理' : error ? '日历加载失败，暂无可显示的事件' : firstUse ? '添加第一个事件' : '暂无即将开始或正在进行的事件'
  const emptyDescription = storageError ? '请在设置中检查存储，或从备份恢复数据。' : error ? '请在设置中检查日历地址并重新加载，也可以先添加手动事件。' : firstUse ? '添加手动事件，或在设置中连接谷歌日历。' : '当前已保存的数据中没有未来一年内的事件。'
  const tooltip = (item: MappedRadarEvent) => {
    if (!selected || selected.id !== item.id) return undefined
    const segment = selected.segmentKey === 'wait' ? item.waitSegment : item.durationSegment
    if (!segment) return undefined
    return <TooltipBubble segment={segment} title={item.title} lines={selected.segmentKey === 'wait' ? waitTooltipLines(item) : durationTooltipLines(item)} trackWidth={profile.totalWidth} />
  }
  const handleSurface = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element
    if (target.closest('.timeline-bar-btn') || target.closest('.timeline-tooltip')) return
    clearSegments()
  }

  return <div className="app-shell" onClick={handleSurface}><section className={`radar-hero ${legendOpen ? 'radar-hero--expanded' : ''}`} aria-labelledby="radar-page-title"><div className="radar-hero-summary"><div className="radar-hero-title"><span className="radar-eyebrow">Time Radar</span><h1 id="radar-page-title">现在值得关注</h1><p>查看近期事件的等待、持续和时间位置。</p></div><div className="radar-hero-controls"><div className="hero-mode-switch" role="tablist" aria-label="时间轴模式">{(['day', 'week'] as ViewMode[]).map(mode => <button key={mode} type="button" role="tab" className={viewMode === mode ? 'active' : ''} onClick={() => setViewMode(mode)} aria-selected={viewMode === mode}>{MODE_LABELS[mode]}</button>)}</div><button type="button" className="hero-toggle" onClick={() => setLegendOpen(open => !open)} aria-expanded={legendOpen} aria-controls="radar-legend" aria-label={legendOpen ? '收起图例' : '展开图例'}><span>图例</span>{legendOpen ? <Minus size={17} aria-hidden="true" /> : <Plus size={17} aria-hidden="true" />}</button></div></div>
    {legendOpen && <div className="radar-legend" id="radar-legend"><div className="legend-explain">紫色表示距离事件开始的等待时间，绿色表示事件占用的日期。在桌面端悬停可预览时间段，点击或轻触可固定显示详情。</div><div className="axis-demo-wrap"><div ref={legendRef} className="timeline-width-probe" /><TimelineTrack profile={legendProfile} onPointerLeave={() => setHovered(null)} onBackgroundActivate={clearSegments}>{legendExample?.waitSegment && <div style={buildBarStyle({ left: legendExample.waitSegment.left, width: legendExample.waitSegment.width, color: COLOR_WAIT })} />}{legendExample?.durationSegment && <div style={buildBarStyle({ left: legendExample.durationSegment.left, width: legendExample.durationSegment.width, color: COLOR_DURATION })} />}</TimelineTrack><div className="axis-ticks" style={{ width: '100%' }}>{legendProfile.axisTicks.map(tick => <div key={tick.label} className="tick" style={{ left: tick.left }}>{tick.label}</div>)}</div><div className="axis-rule-row">{legendProfile.pills.map(pill => <span key={pill.label} className={`rule-pill ${pill.kind}`}>{pill.label}</span>)}</div></div></div>}
    {(error || loading || snapshotStale) && <div className="top-status-stack">{error && <div className="status-card error" role="alert">{error}</div>}{loading && <div className="status-card" role="status">正在同步谷歌日历...</div>}{snapshotStale && <div className="status-card snapshot-status">正在显示已保存的日历快照，尚未确认最新状态。{error && <button type="button" onClick={onSettings}>前往设置重试</button>}</div>}</div>}</section>
    <section className={`list-card ${items.length > 0 ? 'populated' : 'empty'}`}>{items.length > 0 && <><div className="list-head compact"><div>事件</div><div>时间轴</div></div><div className="timeline-row-width-probe"><div ref={listRef} className="timeline-width-probe" /></div></>}<div className="group-wrap">{!loading && items.length === 0 && <EmptyState className="empty-tip" title={emptyTitle} description={emptyDescription} action={<Button variant="secondary" onClick={storageError || error ? onSettings : onAdd}>{storageError || error ? '前往设置' : '添加事件'}</Button>} />}{GROUP_ORDER.map(([key, label]) => { const list = groups[key]; if (!list.length) return null; return <div key={key} className="group-block"><div className="group-title">{label}</div><div className="row-list">{list.map(item => { const expanded = expandedId === item.id; const isSelected = (segmentKey: SegmentKey) => selected?.id === item.id && selected.segmentKey === segmentKey; const isHovered = (segmentKey: SegmentKey) => hovered?.id === item.id && hovered.segmentKey === segmentKey; return <div key={item.id} className={`event-row compact-row ${expanded ? 'expanded' : ''}`}><div className="event-top-row"><div className="title-row-inline compact-title-row"><div className="event-title compact-title" lang="ja">{item.title}</div><span className={`source-badge ${item.source === 'google' ? 'google' : ''}`}>{item.source === 'google' ? 'ICS' : '手动'}</span></div><button className="expand-btn" onClick={() => setExpandedId(expanded ? null : item.id)} aria-label={expanded ? '收起事件详情' : '展开事件详情'}>{expanded ? '▴' : '▾'}</button></div>{expanded && <div className="event-detail-block"><div className="detail-row"><span className="detail-pill lead">{item.isActive ? '已开始' : formatLead(item.startLeadDays)}</span><span className="detail-pill">{item.isAllDay ? '全天事件' : '定时事件'}</span>{!!item.displayDurationDays && <span className="detail-pill">{formatDisplayDays(item.displayDurationDays)}</span>}</div><div className="detail-date-line">{formatRange(item.start, item.displayEnd)}</div></div>}<div className="timeline-only-row"><TimelineTrack profile={profile} tooltip={tooltip(item)} onPointerLeave={() => setHovered(null)} onBackgroundActivate={clearSegments}><EventBar item={item} segmentKey="wait" segment={item.waitSegment} color={COLOR_WAIT} isSelected={isSelected('wait')} isHovered={isHovered('wait')} onActivate={() => select(item.id, 'wait')} onHover={() => hover(item.id, 'wait')} onHoverEnd={() => clearHover(item.id, 'wait')} /><EventBar item={item} segmentKey="duration" segment={item.durationSegment} color={COLOR_DURATION} isSelected={isSelected('duration')} isHovered={isHovered('duration')} onActivate={() => select(item.id, 'duration')} onHover={() => hover(item.id, 'duration')} onHoverEnd={() => clearHover(item.id, 'duration')} /></TimelineTrack></div></div>})}</div></div> })}</div></section></div>
}
