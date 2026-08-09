import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addManualEvent,
  clearGoogleEvents,
  deleteManualEvent,
  getAllEvents,
  getGoogleEvents,
  getManualEvents,
  replaceGoogleEvents,
  updateManualEvent,
} from './eventStore';

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key),
    clear: () => data.clear(),
  };
}

const manual = (id, day) => ({
  id,
  title: id,
  start: new Date(2026, 7, day),
  end: new Date(2026, 7, day + 1),
  displayEnd: new Date(2026, 7, day),
  source: 'manual',
});

describe('legacy event storage behavior', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()));

  it('stores, hydrates, sorts, updates and deletes manual events', () => {
    addManualEvent(manual('later', 10));
    addManualEvent(manual('earlier', 8));
    expect(getManualEvents().map((item) => item.id)).toEqual(['earlier', 'later']);
    expect(getManualEvents()[0].start).toBeInstanceOf(Date);

    updateManualEvent('earlier', { ...manual('ignored', 9), title: 'updated' });
    expect(getManualEvents().map((item) => [item.id, item.title])).toEqual([
      ['earlier', 'updated'],
      ['later', 'later'],
    ]);

    deleteManualEvent('earlier');
    expect(getManualEvents().map((item) => item.id)).toEqual(['later']);
  });

  it('keeps imported calendar events separate and combines both sources by start date', () => {
    addManualEvent(manual('manual', 10));
    replaceGoogleEvents([{ ...manual('google', 8), source: undefined }]);

    expect(getGoogleEvents()[0].source).toBe('google');
    expect(getAllEvents().map((item) => item.id)).toEqual(['google', 'manual']);

    clearGoogleEvents();
    expect(getGoogleEvents()).toEqual([]);
    expect(getManualEvents()).toHaveLength(1);
  });
});
