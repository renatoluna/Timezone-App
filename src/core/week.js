export const WEEK_DAYS = [
  { index: 1, label: "Mon" },
  { index: 2, label: "Tue" },
  { index: 3, label: "Wed" },
  { index: 4, label: "Thu" },
  { index: 5, label: "Fri" },
  { index: 6, label: "Sat" },
  { index: 0, label: "Sun" }
]

export function getDayLabel(dayIndex) {
  const found = WEEK_DAYS.find(day => day.index === dayIndex)
  return found ? found.label : "Day"
}

export function getLocalDayStart(baseDate, selectedDay) {
  const dayStart = new Date(baseDate)
  dayStart.setHours(0, 0, 0, 0)

  const currentDay = dayStart.getDay()
  const delta = selectedDay - currentDay
  dayStart.setDate(dayStart.getDate() + delta)

  return dayStart
}
