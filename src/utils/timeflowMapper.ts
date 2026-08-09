import type { MappedRadarEvent, RadarEvent, ScaleProfile, TimelineSegment, ViewMode } from '../models/types'

const DAY_MS = 24 * 60 * 60 * 1000;

export const DEFAULT_TIMELINE_WIDTH = 760;
export const YEAR_MAX_DAYS = 365;

const BAR_INSET_RATIO = 0.1;
const MIN_BAR_WIDTH_RATIO = 0.8;

function buildDayProfile(width: number): Omit<ScaleProfile, 'axisTicks'> {
  return {
    mode: 'day',
    totalWidth: width,
    nearDays: 7,
    nearWidth: width * (240 / DEFAULT_TIMELINE_WIDTH),
    primaryDivisions: 7,
    dayWidth: width * (240 / DEFAULT_TIMELINE_WIDTH),
    weekWidth: width * (180 / DEFAULT_TIMELINE_WIDTH),
    daySegDays: 7,
    weekSegEndDays: 30,
    pills: [
      { label: '日刻度', kind: 'day' },
      { label: '周刻度', kind: 'week' },
      { label: '月刻度', kind: 'month' },
    ],
  };
}

function buildWeekProfile(width: number): Omit<ScaleProfile, 'axisTicks'> {
  return {
    mode: 'week',
    totalWidth: width,
    nearDays: 28,
    nearWidth: width * (280 / DEFAULT_TIMELINE_WIDTH),
    primaryDivisions: 4,
    dayWidth: 0,
    weekWidth: 0,
    daySegDays: 0,
    weekSegEndDays: 0,
    pills: [
      { label: '周刻度', kind: 'week' },
      { label: '月刻度', kind: 'month' },
    ],
  };
}

function buildAxisTicks(profile: Omit<ScaleProfile, 'axisTicks'>) {
  if (profile.mode === 'week') {
    return [
      { label: '今天', left: 0 },
      { label: '4周', left: profile.nearWidth },
      { label: '12个月', left: profile.totalWidth },
    ];
  }

  return [
    { label: '今天', left: 0 },
    { label: '7天', left: profile.dayWidth },
    { label: '1个月', left: profile.dayWidth + profile.weekWidth },
    { label: '12个月', left: profile.totalWidth },
  ];
}

export function getScaleProfile(mode: ViewMode = 'day', width = DEFAULT_TIMELINE_WIDTH): ScaleProfile {
  const safeWidth = Math.max(220, width || DEFAULT_TIMELINE_WIDTH);
  const baseProfile = mode === 'week' ? buildWeekProfile(safeWidth) : buildDayProfile(safeWidth);
  return {
    ...baseProfile,
    axisTicks: buildAxisTicks(baseProfile),
  };
}

function dayDiff(dateA: Date, dateB: Date) {
  return Math.round((dateA.getTime() - dateB.getTime()) / DAY_MS);
}

function clampDays(days: number) {
  if (days <= 0) return 0;
  if (days >= YEAR_MAX_DAYS) return YEAR_MAX_DAYS;
  return days;
}

function mapDayModeDays(days: number, profile: ScaleProfile) {
  const d = clampDays(days);

  if (d <= profile.daySegDays) {
    return (d / profile.daySegDays) * profile.dayWidth;
  }

  if (d <= profile.weekSegEndDays) {
    const spanDays = profile.weekSegEndDays - profile.daySegDays;
    const passed = d - profile.daySegDays;
    return profile.dayWidth + (passed / spanDays) * profile.weekWidth;
  }

  const monthDays = YEAR_MAX_DAYS - profile.weekSegEndDays;
  const passed = d - profile.weekSegEndDays;
  return (
    profile.dayWidth +
    profile.weekWidth +
    (passed / monthDays) * (profile.totalWidth - profile.dayWidth - profile.weekWidth)
  );
}

function mapWeekModeDays(days: number, profile: ScaleProfile) {
  const d = clampDays(days);

  if (d <= profile.nearDays) {
    return (d / profile.nearDays) * profile.nearWidth;
  }

  const monthDays = YEAR_MAX_DAYS - profile.nearDays;
  const passed = d - profile.nearDays;
  return profile.nearWidth + (passed / monthDays) * (profile.totalWidth - profile.nearWidth);
}

function mapTimelineDays(days: number, profile: ScaleProfile) {
  if (profile.mode === 'week') {
    return mapWeekModeDays(days, profile);
  }

  return mapDayModeDays(days, profile);
}

function getBaseUnitPx(profile: ScaleProfile) {
  if (profile.mode === 'week') {
    return profile.nearWidth / profile.primaryDivisions;
  }

  return profile.dayWidth / profile.daySegDays;
}

function buildSegmentGeometry(startDays: number, endDays: number, profile: ScaleProfile): TimelineSegment | null {
  const startPx = mapTimelineDays(startDays, profile);
  const endPx = mapTimelineDays(endDays, profile);
  const spanPx = Math.max(0, endPx - startPx);

  if (spanPx <= 0) {
    return null;
  }

  const baseUnitPx = getBaseUnitPx(profile);
  const BAR_INSET = baseUnitPx * BAR_INSET_RATIO;
  const MIN_BAR_WIDTH = baseUnitPx * MIN_BAR_WIDTH_RATIO;

  const shrinkWidth = Math.max(0, spanPx - BAR_INSET * 2);
  const maxWidth = Math.max(0, spanPx - BAR_INSET);
  const width = Math.min(maxWidth, Math.max(MIN_BAR_WIDTH, shrinkWidth));

  return {
    left: startPx + BAR_INSET,
    width,
    startPx,
    endPx,
    spanPx,
  };
}

export function mapEventsToTimeflow(events: RadarEvent[], today: Date, mode: ViewMode = 'day', width = DEFAULT_TIMELINE_WIDTH): MappedRadarEvent[] {
  const profile = getScaleProfile(mode, width);

  return events
    .map((item) => {
      const startLeadDays = dayDiff(item.start, today);
      const displayEndLeadDays = dayDiff(item.displayEnd, today);
      const endLeadDays = dayDiff(item.end, today);

      const totalDisplayDays = Math.max(1, dayDiff(item.displayEnd, item.start) + 1);
      const isSingleDay = totalDisplayDays === 1;
      const isActive = startLeadDays < 0 && endLeadDays > 0;
      const isEnded = endLeadDays <= 0;

      let waitSegment = null;
      let durationSegment = null;
      let displayDurationDays = 0;

      if (!isEnded) {
        if (isActive) {
          const durationStartDays = 0;
          const durationEndDays = Math.max(0, displayEndLeadDays + 1);

          if (durationEndDays > durationStartDays) {
            durationSegment = buildSegmentGeometry(durationStartDays, durationEndDays, profile);
            displayDurationDays = durationEndDays - durationStartDays;
          }
        } else {
          const waitStartDays = 0;
          const waitEndDays = Math.max(0, startLeadDays);

          if (waitEndDays > waitStartDays) {
            waitSegment = buildSegmentGeometry(waitStartDays, waitEndDays, profile);
          }

          if (isSingleDay) {
            if (startLeadDays <= 7) {
              const durationStartDays = Math.max(0, startLeadDays);
              const durationEndDays = durationStartDays + 1;
              durationSegment = buildSegmentGeometry(durationStartDays, durationEndDays, profile);
              displayDurationDays = 1;
            }
          } else {
            const durationStartDays = Math.max(0, startLeadDays);
            const durationEndDays = Math.max(durationStartDays, displayEndLeadDays + 1);

            if (durationEndDays > durationStartDays) {
              durationSegment = buildSegmentGeometry(durationStartDays, durationEndDays, profile);
              displayDurationDays = durationEndDays - durationStartDays;
            }
          }
        }
      }

      return {
        ...item,
        startLeadDays,
        displayEndLeadDays,
        endLeadDays,
        totalDisplayDays,
        isSingleDay,
        isActive,
        isEnded,
        waitSegment,
        durationSegment,
        displayDurationDays,
      };
    })
    .filter((item) => !item.isEnded)
    .filter((item) => item.isActive || item.startLeadDays <= YEAR_MAX_DAYS)
    .sort((a, b) => {
      if (a.isActive && !b.isActive) return 1;
      if (!a.isActive && b.isActive) return -1;
      return a.startLeadDays - b.startLeadDays;
    });
}
