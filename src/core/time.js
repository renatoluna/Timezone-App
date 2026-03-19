const WEEKDAY_INDEX = {
  Sun: 0,
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6
}

export function getDayHourInZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    hour12: false
  }).formatToParts(date)

  const hour = Number(parts.find(p => p.type === "hour").value)
  const weekday = parts.find(p => p.type === "weekday")?.value || "Sun"
  const day = WEEKDAY_INDEX[weekday] ?? 0

  return { day, hour }
}

export function getTimePartsInZone(date, timeZone) {
  const { hour } = getDayHourInZone(date, timeZone)

  return { hour }
}