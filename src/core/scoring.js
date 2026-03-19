import { getDayHourInZone } from "./time.js"
import { getAvailability } from "./availability.js"
import { getLocalDayStart } from "./week.js"

function getWeight(person, status) {
  const weights = person.scoring || { free: 2, work: 1, sleep: -3 }
  return weights[status] ?? 0
}

export function getScoresForDay(state, selectedDay) {
  const scores = Array(24).fill(0)
  const dayStart = getLocalDayStart(state.baseTime, selectedDay)

  for (let h = 0; h < 24; h++) {
    let score = 0
    let blocked = false

    state.people.forEach(person => {
      const instant = new Date(dayStart.getTime() + h * 60 * 60 * 1000)

      const { day, hour } = getDayHourInZone(instant, person.tz)
      const status = getAvailability(hour, person.availability, day)

      if (status === "sleep" && person.hardBlock?.sleep) {
        blocked = true
      }

      if (status === "work" && person.hardBlock?.work) {
        blocked = true
      }

      score += getWeight(person, status)
    })

    if (blocked) {
      scores[h] = Number.NEGATIVE_INFINITY
      continue
    }

    scores[h] = score
  }

  scores.hasAllowedHour = scores.some(Number.isFinite)
  return scores
}

export function getScores(state) {
  const selectedDay = state.selectedDay ?? state.baseTime.getDay()
  return getScoresForDay(state, selectedDay)
}