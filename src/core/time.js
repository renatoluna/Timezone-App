const WEEKDAY_INDEX = {
  Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6
}

/**
 * Returns { day (0-6), hour (0-23), minute (0 or 30), slot (0-47) }
 * for a given UTC instant in the specified IANA timezone.
 * "slot" = hour*2 + (minute >= 30 ? 1 : 0)
 */
export function getDayHourInZone(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date)

  const hour    = Number(parts.find(p => p.type === "hour").value) % 24
  const minute  = Number(parts.find(p => p.type === "minute").value)
  const weekday = parts.find(p => p.type === "weekday")?.value || "Sun"
  const day     = WEEKDAY_INDEX[weekday] ?? 0
  const slot    = hour * 2 + (minute >= 30 ? 1 : 0)

  return { day, hour, minute, slot }
}

export function getTimePartsInZone(date, timeZone) {
  const { hour, minute, slot } = getDayHourInZone(date, timeZone)
  return { hour, minute, slot }
}

/**
 * Converts a local date/time expressed in a given IANA timezone to a UTC Date.
 * Uses Intl-based two-step correction — robust across DST transitions.
 */
export function zonedToUTC(year, month, day, hour, minute, tz) {
  // Step 1: treat target local time as UTC for an initial estimate
  const approxUTC = new Date(Date.UTC(year, month - 1, day, hour, minute))
  // Step 2: see what that UTC instant looks like in the target tz
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
    hour12: false
  }).formatToParts(approxUTC)
  const get = type => Number(parts.find(p => p.type === type).value)
  const localH = get("hour") % 24
  // Step 3: compute offset and correct
  const offsetMs = approxUTC.getTime() - Date.UTC(
    get("year"), get("month") - 1, get("day"),
    localH, get("minute"), get("second")
  )
  return new Date(approxUTC.getTime() + offsetMs)
}
