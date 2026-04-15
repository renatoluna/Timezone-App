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

/** Returns a new Date set to midnight of the given date */
export function getDayStartFromDate(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  return d
}

/** Returns the Monday of the ISO week containing `date` */
export function getWeekStart(date) {
  const d = new Date(date)
  d.setHours(0, 0, 0, 0)
  const dow = d.getDay()
  d.setDate(d.getDate() + (dow === 0 ? -6 : 1 - dow))
  return d
}

/** Returns 7 Date objects [Mon, Tue, ..., Sun] for the week containing `date` */
export function getWeekDatesContaining(date) {
  const monday = getWeekStart(date)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday)
    d.setDate(monday.getDate() + i)
    return d
  })
}

/** Returns a new Date that is `n` days after `date` */
export function addDays(date, n) {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}

/** "Mon Apr 7" — short weekday + short month + day */
export function formatShortDate(date) {
  return date.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric" })
}
