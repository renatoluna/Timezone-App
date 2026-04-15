import { normalizeWeeklySchedule } from "../core/defaultAvailability.js"

// ── Built-in activities (cannot be deleted) ───────────
export const BUILTIN_ACTIVITIES = [
  { id: "sleep", name: "Sleeping", availability: "sleep", builtin: true }
]

export const DEFAULT_ACTIVITIES = [
  ...BUILTIN_ACTIVITIES,
  { id: "school",   name: "School",   availability: "work" },
  { id: "meeting",  name: "Meeting",  availability: "work" },
  { id: "homework", name: "Homework", availability: "free" }
]

// ── People ────────────────────────────────────────────
function hydratePerson(stored) {
  try {
    const tz = stored.tz || Intl.DateTimeFormat().resolvedOptions().timeZone
    return {
      name:     stored.name || "?",
      city:     stored.city || "",
      tz,
      schedule: normalizeWeeklySchedule(stored.schedule),
      blocks:   stored.blocks || [],
      travel:   stored.travel || []
    }
  } catch { return null }
}

/** Migrate v2 blocks (from/to in hours 0-23) → v3 (from/to in slots 0-47) */
function migrateBlocks(blocks) {
  return (blocks || []).map(b => ({
    ...b,
    from: b.from != null && b.from <= 23 ? b.from * 2 : (b.from ?? 18),
    to:   b.to   != null && b.to   <= 23 ? b.to * 2   : (b.to ?? 34)
  }))
}

const V3_KEY = "tzapp-v3-people"
const V2_KEY = "tzapp-v2-people"

function loadPeople() {
  try {
    // Try v3 first (current format)
    const raw3 = localStorage.getItem(V3_KEY)
    if (raw3) {
      const parsed = JSON.parse(raw3)
      if (Array.isArray(parsed) && parsed.length) {
        const hydrated = parsed.map(hydratePerson).filter(Boolean)
        if (hydrated.length) return hydrated
      }
      return []
    }
    // Fall back to v2 with migration
    const raw2 = localStorage.getItem(V2_KEY)
    if (raw2) {
      const parsed = JSON.parse(raw2)
      if (Array.isArray(parsed) && parsed.length) {
        const migrated = parsed
          .map(p => ({ ...p, blocks: migrateBlocks(p.blocks) }))
          .map(hydratePerson)
          .filter(Boolean)
        if (migrated.length) {
          // Save immediately to v3 so we don't re-migrate next load
          try { localStorage.setItem(V3_KEY, JSON.stringify(migrated)) } catch {}
          return migrated
        }
      }
    }
    return []
  } catch { return [] }
}

function savePeople(people) {
  try { localStorage.setItem(V3_KEY, JSON.stringify(people)) } catch {}
}

// ── Activities ────────────────────────────────────────
function loadActivities() {
  try {
    const raw = localStorage.getItem("tzapp-v2-activities")
    if (!raw) return [...DEFAULT_ACTIVITIES]
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed) || !parsed.length) return [...DEFAULT_ACTIVITIES]
    const userActs = parsed.filter(a => !BUILTIN_ACTIVITIES.some(b => b.id === a.id))
    return [...BUILTIN_ACTIVITIES, ...userActs]
  } catch { return [...DEFAULT_ACTIVITIES] }
}

function saveActivities(activities) {
  try {
    const toSave = activities.filter(a => !a.builtin)
    localStorage.setItem("tzapp-v2-activities", JSON.stringify(toSave))
  } catch {}
}

// ── State ─────────────────────────────────────────────
const today = new Date()

export const state = {
  baseTime:           today,
  selectedDate:       today,
  selectedActivityId: "sleep",
  viewMode:           "day",
  page:               "schedule",
  people:             loadPeople(),
  activities:         loadActivities()
}

// ── Undo / Redo history ───────────────────────────────
// Only snapshots of the persisted keys (people + activities).
// UI-only keys (viewMode, selectedDate, etc.) are not tracked.
const HISTORY_LIMIT = 50
const TRACKED_KEYS  = ["people", "activities"]

function snapshot() {
  return { people: state.people, activities: state.activities }
}

let undoStack = []   // past states (most recent last)
let redoStack = []   // future states after undo

const listeners = []

function notify() { listeners.forEach(l => l(state)) }

export function setState(patch, { historySkip = false } = {}) {
  const touches = TRACKED_KEYS.some(k => k in patch)
  if (touches && !historySkip) {
    undoStack.push(snapshot())
    if (undoStack.length > HISTORY_LIMIT) undoStack.shift()
    redoStack = []
  }
  Object.assign(state, patch)
  if ("people"     in patch) savePeople(state.people)
  if ("activities" in patch) saveActivities(state.activities)
  notify()
}

export function undo() {
  if (!undoStack.length) return
  redoStack.push(snapshot())
  const prev = undoStack.pop()
  Object.assign(state, prev)
  savePeople(state.people)
  saveActivities(state.activities)
  notify()
}

export function redo() {
  if (!redoStack.length) return
  undoStack.push(snapshot())
  const next = redoStack.pop()
  Object.assign(state, next)
  savePeople(state.people)
  saveActivities(state.activities)
  notify()
}

export function canUndo() { return undoStack.length > 0 }
export function canRedo() { return redoStack.length > 0 }

export function subscribe(fn) { listeners.push(fn) }
