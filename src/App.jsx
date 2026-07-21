
import React, { useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import { fetchGoogleCalendarIcs } from './utils/googleCalendarIcs';
import {
  addManualEvent,
  clearGoogleEvents,
  deleteManualEvent,
  getAllEvents,
  getManualEvents,
  replaceGoogleEvents,
  updateManualEvent,
} from './data/eventStore';
import { DEFAULT_TIMELINE_WIDTH, getScaleProfile, mapEventsToTimeflow } from './utils/timeflowMapper';

const ICS_STORAGE_KEY = 'timeflow-ics-url';

const TRACK_HEIGHT = 32;
const BAR_HEIGHT = 8;

const COLOR_WAIT = '#C86AD7';
const COLOR_DURATION = '#45B97C';

const BAR_SHADOW_IDLE =
  '0 1px 2px rgba(15, 23, 42, 0.10), inset 0 0 0 0.5px rgba(255,255,255,0.18)';
const BAR_SHADOW_HOVER =
  '0 6px 14px rgba(15, 23, 42, 0.16), inset 0 0 0 0.5px rgba(255,255,255,0.22)';
const TRACK_SHADOW = 'inset 0 0 0 1px rgba(148, 163, 184, 0.12)';
const DAY_MS = 24 * 60 * 60 * 1000;

const VIEW_MODE_LABELS = {
  day: '日视图',
  week: '周视图',
};

function RadarIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="4" />
      <path d="M12 4v2M20 12h-2M12 20v-2M4 12h2M12 12l5-5" />
    </svg>
  );
}

function SettingsIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-1.88-.34 1.7 1.7 0 0 0-1.03 1.56V21h-4v-.08A1.7 1.7 0 0 0 8.97 19.4a1.7 1.7 0 0 0-1.88.34l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 4.6 15a1.7 1.7 0 0 0-1.52-1.03H3v-4h.08A1.7 1.7 0 0 0 4.6 8.97a1.7 1.7 0 0 0-.34-1.88l-.06-.06L7.03 4.2l.06.06A1.7 1.7 0 0 0 8.97 4.6 1.7 1.7 0 0 0 10 3.08V3h4v.08a1.7 1.7 0 0 0 1.03 1.52 1.7 1.7 0 0 0 1.88-.34l.06-.06 2.83 2.83-.06.06a1.7 1.7 0 0 0-.34 1.88A1.7 1.7 0 0 0 20.92 10H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z" />
    </svg>
  );
}

function PlusIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function toDateText(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

function formatLead(days) {
  if (days < 0) return '已开始';
  if (days === 0) return '今天';
  if (days <= 14) return `${days}天`;
  if (days <= 56) return `${Math.ceil(days / 7)}周`;
  return `${Math.floor(days / 30)}个月`;
}

function formatDisplayDays(days) {
  if (days <= 0) return '';
  if (days <= 14) return `${days}天`;
  if (days <= 56) return `${Math.ceil(days / 7)}周`;
  return `${Math.floor(days / 30)}个月`;
}

function formatRange(start, displayEnd) {
  const startText = toDateText(start);
  const endText = toDateText(displayEnd);
  return startText === endText ? startText : `${startText} → ${endText}`;
}

function useElementWidth(defaultWidth = DEFAULT_TIMELINE_WIDTH) {
  const ref = useRef(null);
  const [width, setWidth] = useState(defaultWidth);

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;

    let frameId = 0;

    const update = () => {
      frameId = 0;
      const nextWidth = Math.round(node.getBoundingClientRect().width);
      if (nextWidth > 0) {
        setWidth((prev) => (prev === nextWidth ? prev : nextWidth));
      }
    };

    update();

    const observer = new ResizeObserver(() => {
      if (frameId) cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(update);
    });

    observer.observe(node);
    window.addEventListener('resize', update);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
      if (frameId) cancelAnimationFrame(frameId);
    };
  }, []);

  return [ref, width];
}

function buildAxisBackground(profile) {
  if (profile.mode === 'week') {
    return `linear-gradient(
      90deg,
      rgba(216,166,239,0.24) 0px,
      rgba(216,166,239,0.24) ${profile.nearWidth}px,
      rgba(143,178,255,0.24) ${profile.nearWidth}px,
      rgba(143,178,255,0.24) ${profile.totalWidth}px
    )`;
  }

  return `linear-gradient(
    90deg,
    rgba(242,163,138,0.24) 0px,
    rgba(242,163,138,0.24) ${profile.dayWidth}px,
    rgba(216,166,239,0.24) ${profile.dayWidth}px,
    rgba(216,166,239,0.24) ${profile.dayWidth + profile.weekWidth}px,
    rgba(143,178,255,0.24) ${profile.dayWidth + profile.weekWidth}px,
    rgba(143,178,255,0.24) ${profile.totalWidth}px
  )`;
}

function getBarTop() {
  return (TRACK_HEIGHT - BAR_HEIGHT) / 2;
}

function buildPrimaryGrid(profile) {
  return Array.from({ length: profile.primaryDivisions - 1 }).map((_, idx) => ({
    left: ((idx + 1) / profile.primaryDivisions) * profile.nearWidth,
  }));
}

function buildLegendExample(today, mode, width) {
  const demoEvent =
    mode === 'week'
      ? {
          id: 'legend-demo',
          title: '示例事件',
          start: addDays(today, 7),
          displayEnd: addDays(today, 20),
          end: addDays(today, 21),
          isAllDay: true,
          source: 'manual',
        }
      : {
          id: 'legend-demo',
          title: '示例事件',
          start: addDays(today, 2),
          displayEnd: addDays(today, 5),
          end: addDays(today, 6),
          isAllDay: true,
          source: 'manual',
        };

  const [mapped] = mapEventsToTimeflow([demoEvent], today, mode, width);
  return mapped || null;
}

function buildBarStyle({
  left,
  width,
  color,
  radius = '999px',
  isSelected = false,
  isHovered = false,
}) {
  return {
    position: 'absolute',
    left: `${left}px`,
    top: `${getBarTop()}px`,
    width: `${Math.max(0, width)}px`,
    height: `${BAR_HEIGHT}px`,
    background: color,
    borderRadius: radius,
    boxShadow: isSelected ? BAR_SHADOW_HOVER : isHovered ? '0 3px 8px rgba(15, 23, 42, 0.12), inset 0 0 0 0.5px rgba(255,255,255,0.2)' : BAR_SHADOW_IDLE,
    transition:
      'box-shadow 160ms ease, transform 160ms ease, opacity 160ms ease, filter 160ms ease',
    transform: isSelected ? 'translateY(-1.5px) scaleY(1.06)' : isHovered ? 'translateY(-0.5px) scaleY(1.02)' : 'translateY(0) scaleY(1)',
    opacity: 1,
    filter: isSelected ? 'saturate(1.05) brightness(1.03)' : isHovered ? 'brightness(1.02)' : 'none',
  };
}

function PrecisionLayer({ profile }) {
  const grid = buildPrimaryGrid(profile);
  const isWeekMode = profile.mode === 'week';

  return (
    <>
      <div
        style={{
          position: 'absolute',
          left: '0px',
          top: '0px',
          width: `${profile.nearWidth}px`,
          height: `${TRACK_HEIGHT}px`,
          background: isWeekMode
            ? 'linear-gradient(180deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.16) 100%)'
            : 'linear-gradient(180deg, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.20) 100%)',
          boxShadow:
            'inset 0 1px 0 rgba(255,255,255,0.38), inset 0 -1px 0 rgba(120,138,170,0.08)',
          borderRadius: '999px 0 0 999px',
          pointerEvents: 'none',
        }}
      />

      {grid.map((line) => (
        <React.Fragment key={`slot-${line.left}`}>
          <div
            style={{
              position: 'absolute',
              left: `${line.left - 1}px`,
              top: '5px',
              width: '1px',
              height: `${TRACK_HEIGHT - 10}px`,
              background: 'rgba(255,255,255,0.76)',
              pointerEvents: 'none',
            }}
          />
          <div
            style={{
              position: 'absolute',
              left: `${line.left}px`,
              top: '5px',
              width: '1px',
              height: `${TRACK_HEIGHT - 10}px`,
              background: 'rgba(100,118,150,0.24)',
              pointerEvents: 'none',
            }}
          />
        </React.Fragment>
      ))}

      <div
        style={{
          position: 'absolute',
          left: `${profile.nearWidth - 1}px`,
          top: '4px',
          width: '2px',
          height: `${TRACK_HEIGHT - 8}px`,
          background:
            'linear-gradient(180deg, rgba(255,255,255,0.72) 0%, rgba(255,255,255,0.28) 100%)',
          boxShadow: '1px 0 0 rgba(100,118,150,0.16)',
          pointerEvents: 'none',
        }}
      />
    </>
  );
}

function TooltipBubble({ segment, title, lines, trackWidth }) {
  const rawCenter = segment.left + segment.width / 2;
  const EDGE_PADDING = 12;

  let tooltipStyle = {
    left: `${rawCenter}px`,
    transform: 'translateX(-50%)',
  };

  if (rawCenter < 90) {
    tooltipStyle = {
      left: `${EDGE_PADDING}px`,
      transform: 'translateX(0)',
    };
  } else if (rawCenter > trackWidth - 90) {
    tooltipStyle = {
      left: `${trackWidth - EDGE_PADDING}px`,
      transform: 'translateX(-100%)',
    };
  }

  return (
    <div className="timeline-tooltip" style={tooltipStyle}>
      <div className="timeline-tooltip-title">{title}</div>
      {lines.map((line) => (
        <div key={line} className="timeline-tooltip-line">
          {line}
        </div>
      ))}
    </div>
  );
}

function TimelineTrack({
  children,
  profile,
  tooltip,
  onPointerLeave,
  onBackgroundActivate,
}) {
  const axisBg = buildAxisBackground(profile);

  function handleTrackClick(e) {
    if (e.target.closest('.timeline-bar-btn')) return;
    onBackgroundActivate();
  }

  return (
    <div
      className="timeline-wrap"
      style={{
        width: '100%',
        height: `${TRACK_HEIGHT}px`,
        background: axisBg,
        position: 'relative',
        borderRadius: '999px',
        overflow: 'visible',
        boxShadow: TRACK_SHADOW,
      }}
      onMouseLeave={onPointerLeave}
      onClick={handleTrackClick}
    >
      <div className="timeline-track-surface">
        <PrecisionLayer profile={profile} />
        {children}
      </div>
      {tooltip}
    </div>
  );
}

function createManualEventPayload({ title, startDate, endDate, existingId = null }) {
  const start = new Date(`${startDate}T00:00:00`);
  const displayEnd = new Date(`${endDate}T00:00:00`);
  const end = addDays(displayEnd, 1);

  return {
    id: existingId || `manual-${Date.now()}`,
    title: title.trim(),
    start,
    end,
    displayEnd,
    isAllDay: true,
    source: 'manual',
    rawStartInput: startDate,
    rawEndInput: endDate,
  };
}

function validateManualEvent({ title, startDate, endDate }) {
  const trimmed = title.trim();

  if (!trimmed) {
    return { ok: false, message: '请输入事件名称' };
  }

  if (trimmed.length > 36) {
    return { ok: false, message: '事件名称不能超过 36 个字符' };
  }

  if (!startDate) {
    return { ok: false, message: '请选择开始日期' };
  }

  if (!endDate) {
    return { ok: false, message: '请选择结束日期' };
  }

  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { ok: false, message: '日期无效' };
  }

  if (end < start) {
    return { ok: false, message: '结束日期不能早于开始日期' };
  }

  return { ok: true };
}

function getWaitLines(item) {
  return [`距离开始还有 ${formatLead(item.startLeadDays)}`, `开始日期 ${toDateText(item.start)}`];
}

function getDurationLines(item) {
  const lines = [];
  if (item.displayDurationDays) {
    lines.push(`持续时间 ${formatDisplayDays(item.displayDurationDays)}`);
  }
  lines.push(`日期 ${formatRange(item.start, item.displayEnd)}`);
  return lines;
}

function EventBar({
  item,
  segmentKey,
  segment,
  color,
  isSelected,
  isHovered,
  onActivate,
  onHover,
  onHoverEnd,
}) {
  if (!segment) return null;

  return (
    <button
      type="button"
      className={`timeline-bar-btn ${isSelected ? 'selected' : ''}`}
      style={buildBarStyle({
        left: segment.left,
        width: segment.width,
        color,
        radius: '999px',
        isSelected,
        isHovered,
      })}
      onMouseEnter={(e) => {
        e.stopPropagation();
        onHover();
      }}
      onMouseLeave={(e) => {
        e.stopPropagation();
        onHoverEnd();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onActivate();
      }}
      aria-label={`${item.title} ${segmentKey === 'wait' ? '等待时间段' : '事件持续时间段'}`}
      aria-pressed={isSelected}
    />
  );
}

export default function App() {
  const today = startOfToday();

  const [icsInput, setIcsInput] = useState(() => localStorage.getItem(ICS_STORAGE_KEY) || '');
  const [icsUrl, setIcsUrl] = useState(() => localStorage.getItem(ICS_STORAGE_KEY) || '');
  const [sourceEvents, setSourceEvents] = useState(() => getAllEvents());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hasLoaded, setHasLoaded] = useState(false);
  const [viewMode, setViewMode] = useState('day');
  const [selectedSegment, setSelectedSegment] = useState(null);
  const [hoveredSegment, setHoveredSegment] = useState(null);

  const [manualTitle, setManualTitle] = useState('');
  const [manualStartDate, setManualStartDate] = useState('');
  const [manualEndDate, setManualEndDate] = useState('');
  const [manualError, setManualError] = useState('');
  const [editingId, setEditingId] = useState(null);

  const [activePage, setActivePage] = useState('radar');
  const [isQuickAddOpen, setIsQuickAddOpen] = useState(false);
  const [expandedId, setExpandedId] = useState(null);
  const [isLegendOpenMobile, setIsLegendOpenMobile] = useState(false);

  useEffect(() => {
    if (!icsUrl) {
      setSourceEvents(getAllEvents());
      return;
    }

    let alive = true;

    async function loadCalendar() {
      try {
        setLoading(true);
        setError('');
        const events = await fetchGoogleCalendarIcs(icsUrl);
        if (!alive) return;

        replaceGoogleEvents(events);
        setSourceEvents(getAllEvents());
        setHasLoaded(true);
      } catch (err) {
        if (!alive) return;
        setError(err.message || '日历加载失败');
        setSourceEvents(getAllEvents());
        setHasLoaded(true);
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    }

    loadCalendar();

    return () => {
      alive = false;
    };
  }, [icsUrl]);

  useEffect(() => {
    setSelectedSegment(null);
    setHoveredSegment(null);
  }, [viewMode]);

  const [legendMeasureRef, legendTimelineWidth] = useElementWidth();
  const [listMeasureRef, listTimelineWidth] = useElementWidth();

  const legendProfile = useMemo(
    () => getScaleProfile(viewMode, legendTimelineWidth),
    [viewMode, legendTimelineWidth]
  );

  const profile = useMemo(
    () => getScaleProfile(viewMode, listTimelineWidth),
    [viewMode, listTimelineWidth]
  );

  const items = useMemo(() => {
    return mapEventsToTimeflow(sourceEvents, today, viewMode, listTimelineWidth);
  }, [sourceEvents, today, viewMode, listTimelineWidth]);

  const manualEvents = useMemo(() => {
    return getManualEvents();
  }, [sourceEvents]);

  const groups = {
    within7: items.filter((x) => !x.isActive && x.startLeadDays <= 7),
    thisMonth: items.filter((x) => !x.isActive && x.startLeadDays > 7 && x.startLeadDays <= 30),
    later: items.filter((x) => !x.isActive && x.startLeadDays > 30),
    active: items.filter((x) => x.isActive),
  };

  const order = [
    ['within7', '7 天内'],
    ['thisMonth', '本月'],
    ['later', '更晚'],
    ['active', '进行中'],
  ];

  function refreshEvents() {
    setSourceEvents(getAllEvents());
  }

  function resetManualForm() {
    setManualTitle('');
    setManualStartDate('');
    setManualEndDate('');
    setManualError('');
    setEditingId(null);
  }

  function openQuickAdd() {
    setManualError('');
    setIsQuickAddOpen(true);
  }

  function closeQuickAdd() {
    setIsQuickAddOpen(false);
  }

  function handleLoadCalendar() {
    const trimmed = icsInput.trim();
    setError('');

    if (!trimmed) {
      setError('请输入 ICS 地址');
      return;
    }

    localStorage.setItem(ICS_STORAGE_KEY, trimmed);
    setIcsUrl(trimmed);
  }

  function handleClearCalendar() {
    localStorage.removeItem(ICS_STORAGE_KEY);
    clearGoogleEvents();
    setIcsInput('');
    setIcsUrl('');
    setError('');
    setHasLoaded(false);
    refreshEvents();
  }

  function handleSaveManualEvent() {
    setManualError('');

    const validation = validateManualEvent({
      title: manualTitle,
      startDate: manualStartDate,
      endDate: manualEndDate,
    });

    if (!validation.ok) {
      setManualError(validation.message);
      return;
    }

    const payload = createManualEventPayload({
      title: manualTitle,
      startDate: manualStartDate,
      endDate: manualEndDate,
      existingId: editingId,
    });

    if (editingId) {
      updateManualEvent(editingId, payload);
    } else {
      addManualEvent(payload);
    }

    refreshEvents();
    resetManualForm();
    setIsQuickAddOpen(false);
  }

  function handleEditManualEvent(event) {
    setEditingId(event.id);
    setManualTitle(event.title || '');
    setManualStartDate(event.rawStartInput || toDateText(event.start));
    setManualEndDate(event.rawEndInput || toDateText(event.displayEnd || event.start));
    setManualError('');
    setIsQuickAddOpen(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleDeleteManualEvent(id) {
    deleteManualEvent(id);

    if (editingId === id) {
      resetManualForm();
    }

    refreshEvents();
  }

  function activateSegment(itemId, segmentKey) {
    setSelectedSegment({ id: itemId, segmentKey });
  }

  function hoverSegment(itemId, segmentKey) {
    setHoveredSegment({ id: itemId, segmentKey });
  }

  function clearHoveredSegment(itemId, segmentKey) {
    setHoveredSegment((prev) => {
      if (prev?.id === itemId && prev?.segmentKey === segmentKey) {
        return null;
      }
      return prev;
    });
  }

  function renderTooltipForItem(item) {
    if (!selectedSegment || selectedSegment.id !== item.id) return null;

    const isWait = selectedSegment.segmentKey === 'wait';
    const segment = isWait ? item.waitSegment : item.durationSegment;
    if (!segment) return null;

    const lines = isWait ? getWaitLines(item) : getDurationLines(item);

    return (
      <TooltipBubble
        segment={segment}
        title={item.title}
        lines={lines}
        trackWidth={profile.totalWidth}
      />
    );
  }

  const legendExample = useMemo(
  () => buildLegendExample(today, viewMode, legendTimelineWidth),
  [today, viewMode, legendTimelineWidth]
);  

  function handleGlobalSurfaceClick(e) {
    if (e.target.closest('.timeline-bar-btn')) return;
    if (e.target.closest('.timeline-tooltip')) return;
    if (e.target.closest('.quick-sheet')) return;

    setSelectedSegment(null);
    setHoveredSegment(null);

    if (isQuickAddOpen) {
      closeQuickAdd();
    }
  }

  function navigateTo(page) {
    setActivePage(page);
    setSelectedSegment(null);
    setHoveredSegment(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="app-layout">
      <main className="app-page" onClick={handleGlobalSurfaceClick}>
        {activePage === 'radar' ? (
          <div className="app-shell">
        <section className="hero-card">
          <h1>TIME RADAR</h1>

          <div className="hero-grid single-col">
            <div className="info-card legend-card">
              <div className="legend-card-head">
                <div className="info-title legend-title">阅读说明</div>

                <div className="legend-mode-controls">
                  <div className="mode-switch" role="tablist" aria-label="时间轴模式">
                    {['day', 'week'].map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        className={`mode-switch-btn ${viewMode === mode ? 'active' : ''}`}
                        onClick={() => setViewMode(mode)}
                        aria-selected={viewMode === mode}
                      >
                        {VIEW_MODE_LABELS[mode]}
                      </button>
                    ))}
                  </div>

                  <button
                    className="legend-toggle-btn"
                    onClick={() => setIsLegendOpenMobile((prev) => !prev)}
                    aria-label={isLegendOpenMobile ? '收起图例' : '展开图例'}
                  >
                    {isLegendOpenMobile ? '隐藏' : '显示'}
                  </button>
                </div>
              </div>

              <div
                className={[
                  'legend-card-body',
                  isLegendOpenMobile ? 'mobile-open' : 'mobile-collapsed',
                ].join(' ')}
              >
                <div className="legend-explain">
                  紫色表示距离事件开始的等待时间，绿色表示事件占用的日期。在桌面端悬停可预览时间段，点击或轻触可固定显示详情。
                </div>

                <div className="axis-demo-wrap">
                  <div ref={legendMeasureRef} className="timeline-width-probe" />

                  <TimelineTrack
                    profile={legendProfile}
                    onPointerLeave={() => setHoveredSegment(null)}
                    onBackgroundActivate={() => { setSelectedSegment(null); setHoveredSegment(null); }}
                  >
                    {legendExample?.waitSegment && (
                      <div
                        style={buildBarStyle({
                          left: legendExample.waitSegment.left,
                          width: legendExample.waitSegment.width,
                          color: COLOR_WAIT,
                          radius: '999px',
                          isSelected: false,
                        })}
                      />
                    )}

                    {legendExample?.durationSegment && (
                      <div
                        style={buildBarStyle({
                          left: legendExample.durationSegment.left,
                          width: legendExample.durationSegment.width,
                          color: COLOR_DURATION,
                          radius: '999px',
                          isSelected: false,
                        })}
                      />
                    )}
                  </TimelineTrack>

                  <div className="axis-ticks" style={{ width: '100%' }}>
                    {legendProfile.axisTicks.map((tick) => (
                      <div key={tick.label} className="tick" style={{ left: `${tick.left}px` }}>
                        {tick.label}
                      </div>
                    ))}
                  </div>

                  <div className="axis-rule-row">
                    {profile.pills.map((pill) => (
                      <span key={pill.label} className={`rule-pill ${pill.kind}`}>
                        {pill.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {(error || loading) && (
            <div className="top-status-stack">
              {error && <div className="status-card error">{error}</div>}
              {loading && <div className="status-card">正在同步谷歌日历...</div>}
            </div>
          )}
        </section>

        <section className="list-card">
          <div className="list-head compact">
            <div>事件</div>
            <div>时间轴</div>
          </div>

          <div className="timeline-row-width-probe">
            <div ref={listMeasureRef} className="timeline-width-probe" />
          </div>

          <div className="group-wrap">
            {!loading && hasLoaded && !error && items.length === 0 && (
              <div className="empty-tip">暂无即将开始或正在进行的事件</div>
            )}

            {!loading && !hasLoaded && items.length === 0 && (
              <div className="empty-tip">暂无即将开始或正在进行的事件</div>
            )}

            {order.map(([key, label]) => {
              const list = groups[key];
              if (!list.length) return null;

              return (
                <div key={key} className="group-block">
                  <div className="group-title">{label}</div>

                  <div className="row-list">
                    {list.map((item) => {
                      const isExpanded = expandedId === item.id;
                      const waitSelected =
                        selectedSegment?.id === item.id && selectedSegment?.segmentKey === 'wait';
                      const durationSelected =
                        selectedSegment?.id === item.id &&
                        selectedSegment?.segmentKey === 'duration';
                      const waitHovered =
                        hoveredSegment?.id === item.id && hoveredSegment?.segmentKey === 'wait';
                      const durationHovered =
                        hoveredSegment?.id === item.id && hoveredSegment?.segmentKey === 'duration';

                      return (
                        <div
                          key={item.id}
                          className={`event-row compact-row ${isExpanded ? 'expanded' : ''}`}
                        >
                          <div className="event-top-row">
                            <div className="title-row-inline compact-title-row">
                              <div className="event-title compact-title">{item.title}</div>
                              {item.source === 'manual' && (
                                <span className="source-badge">手动</span>
                              )}
                              {item.source === 'google' && (
                                <span className="source-badge google">ICS</span>
                              )}
                            </div>

                            <button
                              className="expand-btn"
                              onClick={() => setExpandedId(isExpanded ? null : item.id)}
                              aria-label={isExpanded ? '收起事件详情' : '展开事件详情'}
                            >
                              {isExpanded ? '▴' : '▾'}
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="event-detail-block">
                              <div className="detail-row">
                                <span className="detail-pill lead">
                                  {item.isActive ? '已开始' : formatLead(item.startLeadDays)}
                                </span>
                                <span className="detail-pill">
                                  {item.isAllDay ? '全天事件' : '定时事件'}
                                </span>
                                {!!item.displayDurationDays && (
                                  <span className="detail-pill">
                                    {formatDisplayDays(item.displayDurationDays)}
                                  </span>
                                )}
                              </div>

                              <div className="detail-date-line">
                                {formatRange(item.start, item.displayEnd)}
                              </div>
                            </div>
                          )}

                          <div className="timeline-only-row">
                            <TimelineTrack
                              profile={profile}
                              tooltip={renderTooltipForItem(item)}
                              onPointerLeave={() => setHoveredSegment(null)}
                              onBackgroundActivate={() => { setSelectedSegment(null); setHoveredSegment(null); }}
                            >
                              <EventBar
                                item={item}
                                segmentKey="wait"
                                segment={item.waitSegment}
                                color={COLOR_WAIT}
                                isSelected={waitSelected}
                                isHovered={waitHovered}
                                onActivate={() => activateSegment(item.id, 'wait')}
                                onHover={() => hoverSegment(item.id, 'wait')}
                                onHoverEnd={() => clearHoveredSegment(item.id, 'wait')}
                              />

                              <EventBar
                                item={item}
                                segmentKey="duration"
                                segment={item.durationSegment}
                                color={COLOR_DURATION}
                                isSelected={durationSelected}
                                isHovered={durationHovered}
                                onActivate={() => activateSegment(item.id, 'duration')}
                                onHover={() => hoverSegment(item.id, 'duration')}
                                onHoverEnd={() => clearHoveredSegment(item.id, 'duration')}
                              />
                            </TimelineTrack>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
          </div>
        ) : (
          <div className="settings-shell">
            <header className="settings-page-header">
              <span className="settings-eyebrow">偏好设置</span>
              <h1>设置</h1>
              <p>管理日历数据源与本地手动事件。</p>
            </header>

            <section className="settings-card">
              <h2>谷歌日历 ICS</h2>
              <p>长期保存的数据源设置。粘贴一次，需要时即可刷新。</p>

              <div className="settings-field-stack">
                <input
                  className="ics-input settings-input"
                  type="text"
                  value={icsInput}
                  onChange={(e) => setIcsInput(e.target.value)}
                  placeholder="粘贴谷歌日历 ICS 地址或 /ics/... 代理地址"
                />

                <div className="settings-btn-row">
                  <button className="ics-btn" onClick={handleLoadCalendar} disabled={loading}>
                    {loading ? '加载中...' : '加载日历'}
                  </button>
                  <button
                    className="ics-btn ghost"
                    onClick={handleClearCalendar}
                    disabled={loading}
                  >
                    清除 ICS
                  </button>
                </div>
              </div>

              {error && <div className="status-card error settings-status">{error}</div>}
              {loading && <div className="status-card settings-status">正在同步谷歌日历...</div>}
            </section>

            <section className="settings-card">
              <div className="settings-section-top">
                <div>
                  <h2>手动事件</h2>
                  <p>{manualEvents.length} 个本地事件</p>
                </div>

                <button className="ics-btn ghost settings-add-btn" onClick={openQuickAdd}>
                  + 添加
                </button>
              </div>

              {manualEvents.length === 0 ? (
                <div className="empty-manual">暂无手动事件</div>
              ) : (
                <div className="manual-settings-list">
                  {manualEvents.map((event) => (
                    <div key={event.id} className="manual-item">
                      <div className="manual-item-main">
                        <div className="manual-item-title">{event.title}</div>
                        <div className="manual-item-meta">
                          <span>{event.rawStartInput || toDateText(event.start)}</span>
                          <span className="meta-sep">→</span>
                          <span>{event.rawEndInput || toDateText(event.displayEnd || event.start)}</span>
                        </div>
                      </div>

                      <div className="manual-item-actions">
                        <button className="mini-btn" onClick={() => handleEditManualEvent(event)}>
                          编辑
                        </button>
                        <button
                          className="mini-btn danger"
                          onClick={() => handleDeleteManualEvent(event.id)}
                        >
                          删除
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      <nav className="app-nav" aria-label="主导航">
        <button
          type="button"
          className={`app-nav-btn ${activePage === 'radar' ? 'active' : ''}`}
          onClick={() => navigateTo('radar')}
          aria-current={activePage === 'radar' ? 'page' : undefined}
        >
          <span className="app-nav-icon"><RadarIcon /></span>
          <span>雷达</span>
        </button>

        <button
          type="button"
          className="app-nav-btn app-nav-add"
          onClick={openQuickAdd}
          aria-label="添加事件"
        >
          <span className="app-nav-icon"><PlusIcon /></span>
          <span>添加</span>
        </button>

        <button
          type="button"
          className={`app-nav-btn ${activePage === 'settings' ? 'active' : ''}`}
          onClick={() => navigateTo('settings')}
          aria-current={activePage === 'settings' ? 'page' : undefined}
        >
          <span className="app-nav-icon"><SettingsIcon /></span>
          <span>设置</span>
        </button>
      </nav>

      <div
        className={`sheet-overlay ${isQuickAddOpen ? 'open' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedSegment(null);
          setHoveredSegment(null);
          closeQuickAdd();
        }}
      >
        <div
          className={`quick-sheet ${isQuickAddOpen ? 'open' : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="sheet-grabber" />

          <div className="sheet-head">
            <div>
              <div className="sheet-title">{editingId ? '编辑事件' : '添加事件'}</div>
              <div className="sheet-subtitle">快速添加仅包含日期的本地事件。</div>
            </div>

            <button className="sheet-close-btn" onClick={closeQuickAdd}>
              ✕
            </button>
          </div>

          <div className="sheet-body">
            <div className="sheet-field">
              <label className="field-label">事件名称</label>
              <input
                className="ics-input sheet-input"
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="事件名称"
              />
            </div>

            <div className="sheet-two-col">
              <div className="sheet-field">
                <label className="field-label">开始日期</label>
                <input
                  className="ics-input sheet-input"
                  type="date"
                  value={manualStartDate}
                  onChange={(e) => setManualStartDate(e.target.value)}
                />
              </div>

              <div className="sheet-field">
                <label className="field-label">结束日期</label>
                <input
                  className="ics-input sheet-input"
                  type="date"
                  value={manualEndDate}
                  onChange={(e) => setManualEndDate(e.target.value)}
                />
              </div>
            </div>

            {editingId && <div className="status-card">正在编辑所选手动事件</div>}
            {manualError && <div className="status-card error">{manualError}</div>}

            <div className="sheet-actions">
              <button className="ics-btn sheet-btn-primary" onClick={handleSaveManualEvent}>
                {editingId ? '保存更改' : '添加事件'}
              </button>
              <button
                className="ics-btn ghost sheet-btn-secondary"
                onClick={() => {
                  resetManualForm();
                  closeQuickAdd();
                }}
              >
                {editingId ? '取消编辑' : '取消'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
