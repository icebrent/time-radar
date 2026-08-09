import { describe, expect, it } from 'vitest';
import { getScaleProfile, mapEventsToTimeflow, YEAR_MAX_DAYS } from './timeflowMapper';

const atDay = (offset) => new Date(2026, 7, 7 + offset);
const event = ({ id, start, end, displayEnd = end }) => ({
  id,
  title: id,
  start: atDay(start),
  end: atDay(end),
  displayEnd: atDay(displayEnd),
  isAllDay: true,
  source: 'manual',
});

describe('timeflow mapping', () => {
  it('preserves the day and week scale landmarks', () => {
    const day = getScaleProfile('day', 760);
    const week = getScaleProfile('week', 760);

    expect(day.axisTicks.map((tick) => tick.label)).toEqual(['今天', '7天', '1个月', '12个月']);
    expect(day.dayWidth).toBe(240);
    expect(day.weekWidth).toBe(180);
    expect(week.axisTicks.map((tick) => tick.label)).toEqual(['今天', '4周', '12个月']);
    expect(week.nearWidth).toBe(280);
  });

  it('filters ended and beyond-one-year events', () => {
    const mapped = mapEventsToTimeflow([
      event({ id: 'ended', start: -3, end: 0, displayEnd: -1 }),
      event({ id: 'visible', start: YEAR_MAX_DAYS, end: YEAR_MAX_DAYS + 1, displayEnd: YEAR_MAX_DAYS }),
      event({ id: 'too-far', start: YEAR_MAX_DAYS + 1, end: YEAR_MAX_DAYS + 2, displayEnd: YEAR_MAX_DAYS + 1 }),
    ], atDay(0));

    expect(mapped.map((item) => item.id)).toEqual(['visible']);
  });

  it('maps active events after upcoming events and splits waiting from duration', () => {
    const mapped = mapEventsToTimeflow([
      event({ id: 'active', start: -2, end: 3, displayEnd: 2 }),
      event({ id: 'upcoming', start: 2, end: 5, displayEnd: 4 }),
    ], atDay(0));

    expect(mapped.map((item) => item.id)).toEqual(['upcoming', 'active']);
    expect(mapped[0].waitSegment).not.toBeNull();
    expect(mapped[0].durationSegment).not.toBeNull();
    expect(mapped[1].waitSegment).toBeNull();
    expect(mapped[1].durationSegment).not.toBeNull();
  });

  it('only renders a one-day duration bar when the event is within seven days', () => {
    const [near] = mapEventsToTimeflow([event({ id: 'near', start: 7, end: 8, displayEnd: 7 })], atDay(0));
    const [far] = mapEventsToTimeflow([event({ id: 'far', start: 8, end: 9, displayEnd: 8 })], atDay(0));

    expect(near.durationSegment).not.toBeNull();
    expect(far.durationSegment).toBeNull();
  });
});
