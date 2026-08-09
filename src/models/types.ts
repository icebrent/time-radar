export type EventSource = 'manual' | 'google'
export type ViewMode = 'day' | 'week'
export type MainPage = 'radar' | 'settings'
export type SegmentKey = 'wait' | 'duration'

export interface RadarEvent {
  id: string
  title: string
  start: Date
  end: Date
  displayEnd: Date
  isAllDay: boolean
  source: EventSource
  rawStartInput?: string
  rawEndInput?: string
}

export interface StoredRadarEvent extends Omit<RadarEvent, 'start' | 'end' | 'displayEnd'> {
  start: string
  end: string
  displayEnd: string
}

export interface TimeRadarData {
  schemaVersion: 1
  manualEvents: StoredRadarEvent[]
  googleEvents: StoredRadarEvent[]
  settings: {
    icsUrl: string
  }
}

export interface TimelineSegment {
  left: number
  width: number
  startPx: number
  endPx: number
  spanPx: number
}

export interface MappedRadarEvent extends RadarEvent {
  startLeadDays: number
  displayEndLeadDays: number
  endLeadDays: number
  totalDisplayDays: number
  isSingleDay: boolean
  isActive: boolean
  isEnded: boolean
  waitSegment: TimelineSegment | null
  durationSegment: TimelineSegment | null
  displayDurationDays: number
}

export interface ScaleProfile {
  mode: ViewMode
  totalWidth: number
  nearDays: number
  nearWidth: number
  primaryDivisions: number
  dayWidth: number
  weekWidth: number
  daySegDays: number
  weekSegEndDays: number
  pills: Array<{ label: string; kind: 'day' | 'week' | 'month' }>
  axisTicks: Array<{ label: string; left: number }>
}

export interface ManualEventInput {
  title: string
  startDate: string
  endDate: string
}

export interface SegmentSelection {
  id: string
  segmentKey: SegmentKey
}

export type ToastKind = 'success' | 'error' | 'info'
export interface ToastMessage {
  id: string
  message: string
  kind: ToastKind
}
