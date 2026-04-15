// Schedule uses 48 half-hour slots per day.
// Slot index s = hour * 2 + (minute >= 30 ? 1 : 0)
// e.g. slot 0 = 00:00, slot 1 = 00:30, slot 14 = 07:00, slot 18 = 09:00

export function createDefaultSchedule() {
  const arr = Array(48).fill(null)
  for (let s = 0; s < 48; s++) {
    const h = Math.floor(s / 2)
    if (h >= 22 || h < 7) arr[s] = "sleep"
  }
  return arr
}

export function createWeekendSchedule() {
  const arr = Array(48).fill(null)
  for (let s = 0; s < 48; s++) {
    const h = Math.floor(s / 2)
    if (h >= 22 || h < 7) arr[s] = "sleep"
  }
  return arr
}

export function createWeeklySchedule() {
  return {
    0: createWeekendSchedule(),
    1: createDefaultSchedule(),
    2: createDefaultSchedule(),
    3: createDefaultSchedule(),
    4: createDefaultSchedule(),
    5: createDefaultSchedule(),
    6: createWeekendSchedule()
  }
}

export function normalizeWeeklySchedule(input) {
  const weekly = createWeeklySchedule()
  if (!input || typeof input !== "object") return weekly
  Object.keys(weekly).forEach(day => {
    const source = input[day]
    if (!Array.isArray(source)) return
    if (source.length === 48) {
      weekly[day] = [...source]
    } else if (source.length === 24) {
      // Migrate from 24-slot (hourly) to 48-slot (half-hourly): duplicate each slot
      weekly[day] = source.flatMap(slot => [slot, slot])
    }
    // else: invalid length, keep fresh default
  })
  return weekly
}

// Legacy aliases kept so existing imports don't break during transition
export const createWeeklyAvailability    = createWeeklySchedule
export const normalizeWeeklyAvailability = normalizeWeeklySchedule
