import { getDayHourInZone } from "./time.js"
import { getEffectiveTzAtTime } from "./travel.js"
import { getLocalDayStart, getDayStartFromDate } from "./week.js"
import { getAvailabilityFromSchedule } from "./availability.js"

const SCORES = { free: 3, work: -2, sleep: -10 }

export function getScoresForDay(state, selectedDay) {
  const scores     = Array(48).fill(0)
  const dayStart   = getLocalDayStart(state.baseTime, selectedDay)
  const activities = state.activities || []

  for (let s = 0; s < 48; s++) {
    let score = 0, blocked = false
    const instant = new Date(dayStart.getTime() + s * 1800000)

    state.people.forEach(person => {
      const tz             = getEffectiveTzAtTime(person, instant)
      const { day, slot }  = getDayHourInZone(instant, tz)
      const status         = getAvailabilityFromSchedule(person, day, slot, activities)
      if (status === "sleep" || status === "dnd") { blocked = true; return }
      score += SCORES[status] ?? 0
    })

    scores[s] = blocked ? Number.NEGATIVE_INFINITY : score
  }

  scores.hasAllowedHour = scores.some(Number.isFinite)
  return scores
}

export function getScoresForDate(state, date) {
  const scores     = Array(48).fill(0)
  const dayStart   = getDayStartFromDate(date)
  const activities = state.activities || []

  for (let s = 0; s < 48; s++) {
    let score = 0, blocked = false
    const instant = new Date(dayStart.getTime() + s * 1800000)

    state.people.forEach(person => {
      const tz             = getEffectiveTzAtTime(person, instant)
      const { day, slot }  = getDayHourInZone(instant, tz)
      const status         = getAvailabilityFromSchedule(person, day, slot, activities)
      if (status === "sleep" || status === "dnd") { blocked = true; return }
      score += SCORES[status] ?? 0
    })

    scores[s] = blocked ? Number.NEGATIVE_INFINITY : score
  }

  scores.hasAllowedHour = scores.some(Number.isFinite)
  return scores
}

export function getScores(state) {
  if (state.selectedDate) return getScoresForDate(state, state.selectedDate)
  const selectedDay = state.selectedDay ?? state.baseTime.getDay()
  return getScoresForDay(state, selectedDay)
}

/** Format a slot index (0-47) as "HH:MM" */
export function slotToTimeStr(slot) {
  const h = Math.floor(slot / 2)
  const m = (slot & 1) * 30
  return `${String(h).padStart(2, "0")}:${m ? "30" : "00"}`
}
