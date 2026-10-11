import { Fragment, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import type { MappedRadarEvent, RadarEvent, ScaleProfile, SegmentKey, TimelineSegment, ViewMode } from '../models/types'
import { addDays, formatDisplayDays, formatLead, formatRange, toDateText } from '../utils/dates'
import { DEFAULT_TIMELINE_WIDTH, mapEventsToTimeflow } from '../utils/timeflowMapper'

const TRACK_HEIGHT = 32
const BAR_HEIGHT = 8
export const COLOR_WAIT = '#C86AD7'
export const COLOR_DURATION = '#45B97C'
const BAR_SHADOW_IDLE = '0 1px 2px rgba(15, 23, 42, 0.10), inset 0 0 0 0.5px rgba(255,255,255,0.18)'
const BAR_SHADOW_HOVER = '0 6px 14px rgba(15, 23, 42, 0.16), inset 0 0 0 0.5px rgba(255,255,255,0.22)'

export function useElementWidth(defaultWidth = DEFAULT_TIMELINE_WIDTH, refreshKey: unknown = null) {
  const ref = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(defaultWidth)
  useEffect(() => {
    const node = ref.current
    if (!node) return
    let frameId = 0
    const update = () => {
      frameId = 0
      const nextWidth = Math.round(node.getBoundingClientRect().width)
      if (nextWidth > 0) setWidth(previous => previous === nextWidth ? previous : nextWidth)
    }
    update()
    const observer = new ResizeObserver(() => {
      if (frameId) cancelAnimationFrame(frameId)
      frameId = requestAnimationFrame(update)
    })
    observer.observe(node)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      if (frameId) cancelAnimationFrame(frameId)
    }
  }, [refreshKey])
  return [ref, width] as const
}

function buildAxisBackground(profile: ScaleProfile) {
  if (profile.mode === 'week') return `linear-gradient(90deg, rgba(216,166,239,0.24) 0px, rgba(216,166,239,0.24) ${profile.nearWidth}px, rgba(143,178,255,0.24) ${profile.nearWidth}px, rgba(143,178,255,0.24) ${profile.totalWidth}px)`
  return `linear-gradient(90deg, rgba(242,163,138,0.24) 0px, rgba(242,163,138,0.24) ${profile.dayWidth}px, rgba(216,166,239,0.24) ${profile.dayWidth}px, rgba(216,166,239,0.24) ${profile.dayWidth + profile.weekWidth}px, rgba(143,178,255,0.24) ${profile.dayWidth + profile.weekWidth}px, rgba(143,178,255,0.24) ${profile.totalWidth}px)`
}

export function buildBarStyle({ left, width, color, isSelected = false, isHovered = false }: { left: number; width: number; color: string; isSelected?: boolean; isHovered?: boolean }): CSSProperties {
  return {
    position: 'absolute', left, top: (TRACK_HEIGHT - BAR_HEIGHT) / 2, width: Math.max(0, width), height: BAR_HEIGHT,
    background: color, borderRadius: 999,
    boxShadow: isSelected ? BAR_SHADOW_HOVER : isHovered ? '0 3px 8px rgba(15, 23, 42, 0.12), inset 0 0 0 0.5px rgba(255,255,255,0.2)' : BAR_SHADOW_IDLE,
    transition: 'box-shadow 160ms ease, transform 160ms ease, opacity 160ms ease, filter 160ms ease',
    transform: isSelected ? 'translateY(-1.5px) scaleY(1.06)' : isHovered ? 'translateY(-0.5px) scaleY(1.02)' : 'translateY(0) scaleY(1)',
    opacity: 1, filter: isSelected ? 'saturate(1.05) brightness(1.03)' : isHovered ? 'brightness(1.02)' : 'none',
  }
}

function PrecisionLayer({ profile }: { profile: ScaleProfile }) {
  const grid = Array.from({ length: profile.primaryDivisions - 1 }, (_, index) => ({ left: ((index + 1) / profile.primaryDivisions) * profile.nearWidth }))
  return <>
    <div style={{ position: 'absolute', inset: '0 auto 0 0', width: profile.nearWidth, height: TRACK_HEIGHT, background: profile.mode === 'week' ? 'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.16) 100%)' : 'linear-gradient(180deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.20) 100%)', boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.38), inset 0 -1px 0 rgba(120,138,170,0.08)', borderRadius: '999px 0 0 999px', pointerEvents: 'none' }} />
    {grid.map(line => <Fragment key={line.left}><div style={{ position: 'absolute', left: line.left - 1, top: 5, width: 1, height: TRACK_HEIGHT - 10, background: 'rgba(255,255,255,0.76)', pointerEvents: 'none' }} /><div style={{ position: 'absolute', left: line.left, top: 5, width: 1, height: TRACK_HEIGHT - 10, background: 'rgba(100,118,150,0.24)', pointerEvents: 'none' }} /></Fragment>)}
    <div style={{ position: 'absolute', left: profile.nearWidth - 1, top: 4, width: 2, height: TRACK_HEIGHT - 8, background: 'linear-gradient(180deg, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.28) 100%)', boxShadow: '1px 0 0 rgba(100,118,150,0.16)', pointerEvents: 'none' }} />
  </>
}

export function TooltipBubble({ segment, title, lines, trackWidth }: { segment: TimelineSegment; title: string; lines: string[]; trackWidth: number }) {
  const center = segment.left + segment.width / 2
  const style: CSSProperties = center < 90 ? { left: 12, transform: 'translateX(0)' } : center > trackWidth - 90 ? { left: trackWidth - 12, transform: 'translateX(-100%)' } : { left: center, transform: 'translateX(-50%)' }
  return <div className="timeline-tooltip" style={style}><div className="timeline-tooltip-title" lang="ja">{title}</div>{lines.map(line => <div key={line} className="timeline-tooltip-line">{line}</div>)}</div>
}

export function TimelineTrack({ children, profile, tooltip, onPointerLeave, onBackgroundActivate }: { children: ReactNode; profile: ScaleProfile; tooltip?: ReactNode; onPointerLeave: () => void; onBackgroundActivate: () => void }) {
  const handleTrackClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('.timeline-bar-btn')) return
    onBackgroundActivate()
  }
  return <div className="timeline-wrap" style={{ width: '100%', height: TRACK_HEIGHT, background: buildAxisBackground(profile), position: 'relative', borderRadius: 999, overflow: 'visible', boxShadow: 'inset 0 0 0 1px rgba(148, 163, 184, 0.12)' }} onMouseLeave={onPointerLeave} onClick={handleTrackClick}><div className="timeline-track-surface"><PrecisionLayer profile={profile} />{children}</div>{tooltip}</div>
}

export function EventBar({ item, segmentKey, segment, color, isSelected, isHovered, onActivate, onHover, onHoverEnd }: { item: MappedRadarEvent; segmentKey: SegmentKey; segment: TimelineSegment | null; color: string; isSelected: boolean; isHovered: boolean; onActivate: () => void; onHover: () => void; onHoverEnd: () => void }) {
  if (!segment) return null
  return <button type="button" className={`timeline-bar-btn ${isSelected ? 'selected' : ''}`} style={buildBarStyle({ left: segment.left, width: segment.width, color, isSelected, isHovered })} onMouseEnter={event => { event.stopPropagation(); onHover() }} onMouseLeave={event => { event.stopPropagation(); onHoverEnd() }} onClick={event => { event.stopPropagation(); onActivate() }} aria-label={`${item.title} ${segmentKey === 'wait' ? '等待时间段' : '事件持续时间段'}`} aria-pressed={isSelected} />
}

export function buildLegendExample(today: Date, mode: ViewMode, width: number) {
  const event: RadarEvent = mode === 'week'
    ? { id: 'legend-demo', title: '示例事件', start: addDays(today, 7), displayEnd: addDays(today, 20), end: addDays(today, 21), isAllDay: true, source: 'manual' }
    : { id: 'legend-demo', title: '示例事件', start: addDays(today, 2), displayEnd: addDays(today, 5), end: addDays(today, 6), isAllDay: true, source: 'manual' }
  return mapEventsToTimeflow([event], today, mode, width)[0] ?? null
}

export const waitTooltipLines = (item: MappedRadarEvent) => [`距离开始还有 ${formatLead(item.startLeadDays)}`, `开始日期 ${toDateText(item.start)}`]
export const durationTooltipLines = (item: MappedRadarEvent) => [...(item.displayDurationDays ? [`持续时间 ${formatDisplayDays(item.displayDurationDays)}`] : []), `日期 ${formatRange(item.start, item.displayEnd)}`]
