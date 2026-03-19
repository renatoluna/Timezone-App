export function getAvailability(hour, availability, dayIndex = 0) {
  if (Array.isArray(availability)) {
    return availability[hour] || "free"
  }

  const day = availability?.[dayIndex]
  return day?.[hour] || "free"
}