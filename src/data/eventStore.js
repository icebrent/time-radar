const MANUAL_KEY = 'timeflow-manual-events';
const GOOGLE_KEY = 'timeflow-google-events';

function hydrateEventDates(event) {
  return {
    ...event,
    start: event.start ? new Date(event.start) : null,
    end: event.end ? new Date(event.end) : null,
    displayEnd: event.displayEnd ? new Date(event.displayEnd) : null,
  };
}

function sortEventsByStart(events) {
  return [...events].sort((a, b) => {
    const aTime = a.start ? new Date(a.start).getTime() : 0;
    const bTime = b.start ? new Date(b.start).getTime() : 0;
    return aTime - bTime;
  });
}

export function getManualEvents() {
  const raw = JSON.parse(localStorage.getItem(MANUAL_KEY) || '[]');
  return sortEventsByStart(raw.map(hydrateEventDates));
}

export function saveManualEvents(events) {
  localStorage.setItem(MANUAL_KEY, JSON.stringify(sortEventsByStart(events)));
}

export function addManualEvent(event) {
  const list = getManualEvents();
  list.push(event);
  saveManualEvents(list);
}

export function updateManualEvent(id, updatedEvent) {
  const list = getManualEvents().map((event) => {
    if (event.id !== id) {
      return event;
    }

    return {
      ...event,
      ...updatedEvent,
      id,
      source: 'manual',
    };
  });

  saveManualEvents(list);
}

export function deleteManualEvent(id) {
  const list = getManualEvents().filter((event) => event.id !== id);
  saveManualEvents(list);
}

export function replaceGoogleEvents(events) {
  const normalized = events.map((event) => ({
    ...event,
    source: 'google',
  }));

  localStorage.setItem(GOOGLE_KEY, JSON.stringify(normalized));
}

export function getGoogleEvents() {
  const raw = JSON.parse(localStorage.getItem(GOOGLE_KEY) || '[]');
  return sortEventsByStart(raw.map(hydrateEventDates));
}

export function clearGoogleEvents() {
  localStorage.removeItem(GOOGLE_KEY);
}

export function getAllEvents() {
  return sortEventsByStart([...getManualEvents(), ...getGoogleEvents()]);
}