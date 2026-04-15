// Derive availability state from a person's schedule + the activities list.
// `slot` is a 0-47 half-hour index (slot = hour*2 + (minute >= 30 ? 1 : 0)).
export function getAvailabilityFromSchedule(person, day, slot, activities) {
  const actId = person.schedule?.[day]?.[slot]
  if (!actId) return "free"
  const act = (activities || []).find(a => a.id === actId)
  return act?.availability ?? "free"
}

// Legacy helper kept for any callers that pass raw arrays.
export function getAvailability(slot, availability, dayIndex = 0) {
  if (Array.isArray(availability)) return availability[slot] || "free"
  const day = availability?.[dayIndex]
  return day?.[slot] || "free"
}
