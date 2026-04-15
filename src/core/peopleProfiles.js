import { normalizeWeeklySchedule } from "./defaultAvailability.js"

/**
 * Converts an array of schedule blocks into a weekly schedule object (48 slots/day).
 * Block fields:
 *   activityId  — activity ID string
 *   from, to    — slot indices 0-47 (slot = hour*2 + (min>=30?1:0))
 *   days        — array of 0-6 day indices (0=Sun, 1=Mon, …)
 * If to < from the block wraps overnight into the next day.
 */
export function blocksToSchedule(blocks) {
  const schedule = {}
  for (let d = 0; d < 7; d++) schedule[d] = Array(48).fill(null)

  blocks.forEach(({ activityId, from, to, days }) => {
    days.forEach(dayIdx => {
      if (to >= from) {
        for (let s = from; s <= to; s++) schedule[dayIdx][s] = activityId
      } else {
        // Overnight wrap: from → 47, then 0 → to on next day
        for (let s = from; s <= 47; s++) schedule[dayIdx][s] = activityId
        const nextDay = (dayIdx + 1) % 7
        for (let s = 0; s <= to; s++) schedule[nextDay][s] = activityId
      }
    })
  })

  return schedule
}

export function createPerson({ name, city = "", tz, schedule, blocks, travel }) {
  const resolvedBlocks = blocks ?? []
  const resolvedTravel = travel ?? []
  const rawSchedule    = schedule != null
    ? schedule
    : (resolvedBlocks.length ? blocksToSchedule(resolvedBlocks) : undefined)
  return {
    name,
    city,
    tz,
    schedule: normalizeWeeklySchedule(rawSchedule),
    blocks:   resolvedBlocks,
    travel:   resolvedTravel
  }
}
