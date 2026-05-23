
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
  day: 'Day mode',
  week: 'Week mode',
};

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
  if (days < 0) return 'Started';
  if (days === 0) return 'Today';
  if (days <= 14) return `${days}d`;
  if (days <= 56) return `${Math.ceil(days / 7)}w`;
  return `${Math.floor(days / 30)}m`;
}

function formatDisplayDays(days) {
  if (days <= 0) return '';
  if (days <= 14) return `${days}d`;
  if (days <= 56) return `${Math.ceil(days / 7)}w`;
  return `${Math.floor(days / 30)}m`;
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
          title: 'Example event',
          start: addDays(today, 7),
          displayEnd: addDays(today, 20),
          end: addDays(today, 21),
          isAllDay: true,
          source: 'manual',
        }
      : {
          id: 'legend-demo',
          title: 'Example event',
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
    return { ok: false, message: 'Please enter an event name' };
  }

  if (trimmed.length > 36) {
    return { ok: false, message: 'Event name should be 36 characters or fewer' };
  }

  if (!startDate) {
    return { ok: false, message: 'Please select a start date' };
  }

  if (!endDate) {
    return { ok: false, message: 'Please select an end date' };
  }

  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { ok: false, message: 'Invalid date' };
  }

  if (end < start) {
    return { ok: false, message: 'End date must be on or after start date' };
  }

  return { ok: true };
}

function getWaitLines(item) {
  return [`Starts in ${formatLead(item.startLeadDays)}`, `Start date ${toDateText(item.start)}`];
}

function getDurationLines(item) {
  const lines = [];
  if (item.displayDurationDays) {
    lines.push(`Duration ${formatDisplayDays(item.displayDurationDays)}`);
  }
  lines.push(`Date ${formatRange(item.start, item.displayEnd)}`);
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
      aria-label={`${item.title} ${segmentKey === 'wait' ? 'wait segment' : 'duration segment'}`}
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

  const [isManageDrawerOpen, setIsManageDrawerOpen] = useState(false);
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
        setError(err.message || 'Failed to load calendar');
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
    ['within7', 'Within 7 days'],
    ['thisMonth', 'This month'],
    ['later', 'Later'],
    ['active', 'Ongoing'],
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
      setError('Please enter an ICS URL');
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
    setIsManageDrawerOpen(false);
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
    if (e.target.closest('.manage-drawer')) return;
    if (e.target.closest('.quick-sheet')) return;

    setSelectedSegment(null);
    setHoveredSegment(null);

    if (isManageDrawerOpen) {
      setIsManageDrawerOpen(false);
    }

    if (isQuickAddOpen) {
      closeQuickAdd();
    }
  }

  return (
    <div className="app-page" onClick={handleGlobalSurfaceClick}>
      <div className="app-shell">
        <section className="hero-card">
          <div className="eyebrow">Demo</div>
          <h1>Timeflow</h1>

          <div className="hero-grid single-col">
            <div className="info-card legend-card">
              <div className="legend-card-head">
                <div className="info-title legend-title">How to read</div>

                <div className="legend-mode-controls">
                  <div className="mode-switch" role="tablist" aria-label="Timeline mode">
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
                    aria-label={isLegendOpenMobile ? 'Collapse legend' : 'Expand legend'}
                  >
                    {isLegendOpenMobile ? 'Hide' : 'Show'}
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
                  Purple = waiting until start. Green = occupied event days. Hover on desktop to
                  preview a segment, then click or tap to pin its details.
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
              {loading && <div className="status-card">Syncing Google Calendar...</div>}
            </div>
          )}
        </section>

        <section className="list-card">
          <div className="list-head compact">
            <div>Event</div>
            <div>Timeline</div>
          </div>

          <div className="timeline-row-width-probe">
            <div ref={listMeasureRef} className="timeline-width-probe" />
          </div>

          <div className="group-wrap">
            {!loading && hasLoaded && !error && items.length === 0 && (
              <div className="empty-tip">No upcoming or active events</div>
            )}

            {!loading && !hasLoaded && items.length === 0 && (
              <div className="empty-tip">No upcoming or active events</div>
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
                                <span className="source-badge">Manual</span>
                              )}
                              {item.source === 'google' && (
                                <span className="source-badge google">ICS</span>
                              )}
                            </div>

                            <button
                              className="expand-btn"
                              onClick={() => setExpandedId(isExpanded ? null : item.id)}
                              aria-label={isExpanded ? 'Collapse event details' : 'Expand event details'}
                            >
                              {isExpanded ? '▴' : '▾'}
                            </button>
                          </div>

                          {isExpanded && (
                            <div className="event-detail-block">
                              <div className="detail-row">
                                <span className="detail-pill lead">
                                  {item.isActive ? 'Started' : formatLead(item.startLeadDays)}
                                </span>
                                <span className="detail-pill">
                                  {item.isAllDay ? 'All-day event' : 'Timed event'}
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

      <div className="fab-stack">
        <button className="fab fab-manage" onClick={() => setIsManageDrawerOpen(true)}>
          Manage
        </button>
        <button className="fab fab-add" onClick={openQuickAdd}>
          +
        </button>
      </div>

      <div
        className={`drawer-overlay ${isManageDrawerOpen ? 'open' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          setSelectedSegment(null);
          setHoveredSegment(null);
          setIsManageDrawerOpen(false);
        }}
      >
        <aside
          className={`manage-drawer ${isManageDrawerOpen ? 'open' : ''}`}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="drawer-head">
            <button className="drawer-back-btn" onClick={() => setIsManageDrawerOpen(false)}>
              ← Back
            </button>
            <div className="drawer-head-copy">
              <div className="drawer-title">Manage & Sources</div>
              <div className="drawer-subtitle">ICS settings and local manual events</div>
            </div>
          </div>

          <div className="drawer-body">
            <div className="drawer-section">
              <div className="drawer-section-title">Google Calendar ICS</div>
              <div className="drawer-section-subtitle">
                Long-lived data source config. Paste once, refresh when needed.
              </div>

              <div className="drawer-field-stack">
                <input
                  className="ics-input drawer-input"
                  type="text"
                  value={icsInput}
                  onChange={(e) => setIcsInput(e.target.value)}
                  placeholder="Paste your Google Calendar ICS URL or /ics/... proxy URL"
                />

                <div className="drawer-btn-row">
                  <button className="ics-btn" onClick={handleLoadCalendar} disabled={loading}>
                    {loading ? 'Loading...' : 'Load Calendar'}
                  </button>
                  <button
                    className="ics-btn ghost"
                    onClick={handleClearCalendar}
                    disabled={loading}
                  >
                    Clear ICS
                  </button>
                </div>
              </div>
            </div>

            <div className="drawer-divider" />

            <div className="drawer-section">
              <div className="drawer-section-top">
                <div>
                  <div className="drawer-section-title">Manual events</div>
                  <div className="drawer-section-subtitle">{manualEvents.length} local items</div>
                </div>

                <button
                  className="ics-btn ghost drawer-add-btn"
                  onClick={() => {
                    setIsManageDrawerOpen(false);
                    openQuickAdd();
                  }}
                >
                  + Add
                </button>
              </div>

              {manualEvents.length === 0 ? (
                <div className="empty-manual">No manual events yet</div>
              ) : (
                <div className="manual-drawer-list">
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
                          Edit
                        </button>
                        <button
                          className="mini-btn danger"
                          onClick={() => handleDeleteManualEvent(event.id)}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>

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
              <div className="sheet-title">{editingId ? 'Edit event' : 'Add event'}</div>
              <div className="sheet-subtitle">Quick date-only local input for Timeflow.</div>
            </div>

            <button className="sheet-close-btn" onClick={closeQuickAdd}>
              ✕
            </button>
          </div>

          <div className="sheet-body">
            <div className="sheet-field">
              <label className="field-label">Event name</label>
              <input
                className="ics-input sheet-input"
                type="text"
                value={manualTitle}
                onChange={(e) => setManualTitle(e.target.value)}
                placeholder="Event name"
              />
            </div>

            <div className="sheet-two-col">
              <div className="sheet-field">
                <label className="field-label">Start date</label>
                <input
                  className="ics-input sheet-input"
                  type="date"
                  value={manualStartDate}
                  onChange={(e) => setManualStartDate(e.target.value)}
                />
              </div>

              <div className="sheet-field">
                <label className="field-label">End date</label>
                <input
                  className="ics-input sheet-input"
                  type="date"
                  value={manualEndDate}
                  onChange={(e) => setManualEndDate(e.target.value)}
                />
              </div>
            </div>

            {editingId && <div className="status-card">Editing selected manual event</div>}
            {manualError && <div className="status-card error">{manualError}</div>}

            <div className="sheet-actions">
              <button className="ics-btn sheet-btn-primary" onClick={handleSaveManualEvent}>
                {editingId ? 'Save Changes' : 'Add Event'}
              </button>
              <button
                className="ics-btn ghost sheet-btn-secondary"
                onClick={() => {
                  resetManualForm();
                  closeQuickAdd();
                }}
              >
                {editingId ? 'Cancel Edit' : 'Cancel'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
