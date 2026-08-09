import type { RadarEvent } from '../models/types'
import { hydrateEvent, loadData, saveData, toStoredEvent } from '../services/storage'

const sortEventsByStart = (events: RadarEvent[]) => [...events].sort((a, b) => a.start.getTime() - b.start.getTime())

export function getManualEvents() { return sortEventsByStart(loadData().manualEvents.map(hydrateEvent)) }
export function getGoogleEvents() { return sortEventsByStart(loadData().googleEvents.map(hydrateEvent)) }
export function getAllEvents() { return sortEventsByStart([...getManualEvents(), ...getGoogleEvents()]) }

export function saveManualEvents(events: RadarEvent[]) {
  const data = loadData()
  saveData({ ...data, manualEvents: sortEventsByStart(events).map(toStoredEvent) })
}

export function addManualEvent(event: RadarEvent) { saveManualEvents([...getManualEvents(), event]) }
export function updateManualEvent(id: string, updatedEvent: RadarEvent) {
  saveManualEvents(getManualEvents().map(event => event.id === id ? { ...event, ...updatedEvent, id, source: 'manual' } : event))
}
export function deleteManualEvent(id: string) { saveManualEvents(getManualEvents().filter(event => event.id !== id)) }

export function replaceGoogleEvents(events: RadarEvent[]) {
  const data = loadData()
  saveData({ ...data, googleEvents: events.map(event => toStoredEvent({ ...event, source: 'google' })) })
}

export function clearGoogleEvents() {
  const data = loadData()
  saveData({ ...data, googleEvents: [] })
}

export function getIcsUrl() { return loadData().settings.icsUrl }
export function saveIcsUrl(icsUrl: string) {
  const data = loadData()
  saveData({ ...data, settings: { icsUrl: icsUrl.trim() } })
}
