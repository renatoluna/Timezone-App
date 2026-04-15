import "./style.css"

import { state, setState, subscribe, undo, redo, canUndo, canRedo } from "./state/store.js"
import { renderTimeline, openAddModal, buildTravelSection } from "./ui/timeline.js"
import { getDisplayCityNames } from "./core/cities.js"
import { getScoresForDate, slotToTimeStr } from "./core/scoring.js"
import { getDayHourInZone } from "./core/time.js"
import { getEffectiveLocationAtTime } from "./core/travel.js"
import { getAvailabilityFromSchedule } from "./core/availability.js"
import { addDays, getWeekDatesContaining, getWeekStart, getDayStartFromDate, formatShortDate } from "./core/week.js"

const ACTIVITY_COLORS = [
  "#10b981", "#3b82f6", "#8b5cf6", "#f59e0b",
  "#ef4444", "#ec4899", "#06b6d4", "#84cc16",
  "#f97316", "#6366f1", "#14b8a6", "#a855f7"
]

async function resetPwaCacheIfRequested() {
  const params = new URLSearchParams(window.location.search)
  if (params.get("reset-sw") !== "1") return
  if ("serviceWorker" in navigator) {
    const regs = await navigator.serviceWorker.getRegistrations()
    await Promise.all(regs.map(r => r.unregister()))
  }
  if ("caches" in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map(k => caches.delete(k)))
  }
  params.delete("reset-sw")
  const nextQuery = params.toString()
  window.location.replace(`${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}`)
}
await resetPwaCacheIfRequested()

// ── Shell HTML ────────────────────────────────────────
const root = document.querySelector("#app")
root.innerHTML = `
<main class="app-shell">
  <header class="app-hero">
    <h1 class="app-title">Family Call Planner</h1>
    <p class="app-subtitle">Set timezones, map out your family routine, and find the best window to call.</p>
    <div id="current-times" class="current-times"></div>
  </header>

  <nav class="app-tabs" role="tablist">
    <button class="tab-btn" data-page="schedule"   role="tab" type="button">Schedule</button>
    <button class="tab-btn" data-page="travel"     role="tab" type="button">✈ Travel</button>
    <button class="tab-btn" data-page="activities" role="tab" type="button">Activities</button>
  </nav>

  <!-- ── Schedule page ── -->
  <div id="page-schedule">
    <div class="week-picker" id="week-picker" role="group" aria-label="Navigate week"></div>
    <div id="best-time" class="best-time"></div>
    <section class="schedule-section">
      <div class="schedule-toolbar">
        <div class="view-toggle" id="view-toggle" role="group" aria-label="View mode">
          <button class="view-btn" data-view="day"      type="button">Day</button>
          <button class="view-btn" data-view="week"     type="button">Week</button>
          <button class="view-btn" data-view="calendar" type="button">Cal</button>
        </div>
        <div id="activity-picker" class="activity-picker"></div>
      </div>
      <div id="timeline" class="timeline"></div>
      <div id="cal-view"  class="cal-view"  hidden></div>
    </section>
    <section class="week-overview-wrap">
      <h2 class="week-overview-title">Weekly Plan</h2>
      <div id="week-overview" class="week-overview-grid"></div>
    </section>
  </div>

  <!-- ── Travel page ── -->
  <div id="page-travel" hidden>
    <section class="acts-section">
      <div class="acts-header">
        <h2 class="acts-title">Travel Itineraries</h2>
      </div>
      <p class="acts-subtitle">Set travel stops for each person. Their local timezone updates automatically from the arrival time onwards.</p>
      <div id="travel-people-list" class="travel-people-list"></div>
    </section>
  </div>

  <!-- ── Activities page ── -->
  <div id="page-activities" hidden>
    <section class="acts-section">
      <div class="acts-header">
        <h2 class="acts-title">Activities</h2>
        <button class="add-city-btn" id="add-activity-btn" type="button">+ New activity</button>
      </div>
      <p class="acts-subtitle">Define your family's activities. Each one has an availability that affects call-window scoring.</p>
      <div id="activities-list" class="acts-list"></div>
    </section>
  </div>
</main>
`

// ── Undo / Redo keyboard shortcuts ───────────────────
function showToast(msg) {
  document.querySelector(".undo-toast")?.remove()
  const t = document.createElement("div")
  t.className = "undo-toast"
  t.textContent = msg
  document.body.appendChild(t)
  requestAnimationFrame(() => t.classList.add("undo-toast-show"))
  setTimeout(() => { t.classList.remove("undo-toast-show"); setTimeout(() => t.remove(), 200) }, 1200)
}

document.addEventListener("keydown", e => {
  const mod = e.metaKey || e.ctrlKey
  if (!mod || e.key !== "z" && e.key !== "Z" && e.key !== "y" && e.key !== "Y") return
  // Don't intercept when typing in an input/textarea
  if (["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName)) return
  e.preventDefault()
  if ((e.key === "z" || e.key === "Z") && !e.shiftKey) {
    if (canUndo()) { undo(); showToast("Undo") }
  } else {
    if (canRedo()) { redo(); showToast("Redo") }
  }
})

// ── Query elements ────────────────────────────────────
const container      = document.querySelector("#timeline")
const calViewEl      = document.querySelector("#cal-view")
const best           = document.querySelector("#best-time")
const currentTimesEl = document.querySelector("#current-times")
const weekPickerEl   = document.querySelector("#week-picker")
const weekOverview   = document.querySelector("#week-overview")
const activityPickerEl = document.querySelector("#activity-picker")

const viewButtons    = [...document.querySelectorAll("[data-view]")]
const tabButtons     = [...document.querySelectorAll(".tab-btn")]

const pageSchedule   = document.querySelector("#page-schedule")
const pageTravel     = document.querySelector("#page-travel")
const pageActivities = document.querySelector("#page-activities")
const travelPeopleListEl = document.querySelector("#travel-people-list")
const activitiesListEl = document.querySelector("#activities-list")

// ── City datalist ─────────────────────────────────────
const datalist = document.createElement("datalist")
datalist.id = "cities"
document.body.appendChild(datalist)
getDisplayCityNames().forEach(c => {
  const o = document.createElement("option")
  o.value = c
  datalist.appendChild(o)
})

// ── View toggle ───────────────────────────────────────
viewButtons.forEach(btn => {
  btn.onclick = () => setState({ viewMode: btn.dataset.view })
})

// ── Tab navigation ────────────────────────────────────
tabButtons.forEach(btn => {
  btn.onclick = () => setState({ page: btn.dataset.page })
})

// ── Activity picker (dynamic) ─────────────────────────
function renderActivityPicker(s) {
  activityPickerEl.innerHTML = ""

  const clearBtn = document.createElement("button")
  clearBtn.type = "button"
  clearBtn.className = "act-btn act-btn-clear" + (s.selectedActivityId === null ? " is-active" : "")
  clearBtn.textContent = "✕ Clear"
  clearBtn.onclick = () => setState({ selectedActivityId: null })
  activityPickerEl.appendChild(clearBtn)

  s.activities.forEach(act => {
    const btn = document.createElement("button")
    btn.type = "button"
    btn.className = `act-btn act-avail-${act.availability}` +
      (s.selectedActivityId === act.id ? " is-active" : "")
    btn.textContent = act.name
    btn.onclick = () => setState({ selectedActivityId: act.id })
    activityPickerEl.appendChild(btn)
  })
}

// ── Week navigator (replaces static day picker) ───────
function renderWeekNav(s) {
  weekPickerEl.innerHTML = ""
  const selectedDate = s.selectedDate || new Date()
  const weekDates    = getWeekDatesContaining(selectedDate)
  const isDay        = s.viewMode === "day"

  const prevBtn = document.createElement("button")
  prevBtn.type = "button"
  prevBtn.className = "week-nav-btn"
  prevBtn.textContent = "‹"
  prevBtn.setAttribute("aria-label", "Previous week")
  prevBtn.onclick = () => setState({ selectedDate: addDays(selectedDate, -7) })
  weekPickerEl.appendChild(prevBtn)

  if (isDay) {
    weekDates.forEach(date => {
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = "day-btn" + (date.toDateString() === selectedDate.toDateString() ? " is-active" : "")
      const dayName = date.toLocaleDateString("en", { weekday: "short" })
      const dayDate = date.toLocaleDateString("en", { month: "short", day: "numeric" })
      btn.innerHTML = `<span class="day-btn-label">${dayName}</span><span class="day-btn-date">${dayDate}</span>`
      btn.onclick = () => setState({ selectedDate: date })
      weekPickerEl.appendChild(btn)
    })
  } else {
    const label = document.createElement("span")
    label.className = "week-nav-label"
    const fmt = d => d.toLocaleDateString("en", { month: "short", day: "numeric" })
    label.textContent = `${fmt(weekDates[0])} – ${fmt(weekDates[6])}`
    weekPickerEl.appendChild(label)
  }

  const nextBtn = document.createElement("button")
  nextBtn.type = "button"
  nextBtn.className = "week-nav-btn"
  nextBtn.textContent = "›"
  nextBtn.setAttribute("aria-label", "Next week")
  nextBtn.onclick = () => setState({ selectedDate: addDays(selectedDate, 7) })
  weekPickerEl.appendChild(nextBtn)
}

// ── Calendar view ─────────────────────────────────────
function renderCalendar(s) {
  calViewEl.innerHTML = ""
  const selectedDate  = s.selectedDate || new Date()
  const todayMidnight = new Date()
  todayMidnight.setHours(0, 0, 0, 0)
  const calStart = getWeekStart(selectedDate) // Monday of selected week

  // Day headers
  const headerRow = document.createElement("div")
  headerRow.className = "cal-header"
  ;["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].forEach(d => {
    const h = document.createElement("div")
    h.className = "cal-day-header"
    h.textContent = d
    headerRow.appendChild(h)
  })
  calViewEl.appendChild(headerRow)

  // 5 × 7 day grid (35 days)
  const grid = document.createElement("div")
  grid.className = "cal-grid"

  for (let i = 0; i < 35; i++) {
    const date       = addDays(calStart, i)
    const isToday    = date.getTime() === todayMidnight.getTime()
    const isSelected = date.toDateString() === selectedDate.toDateString()

    let dotCls = "cal-dot"
    if (!s.people.length) {
      dotCls += " cal-dot-none"
    } else {
      const scores = getScoresForDate(s, date)
      if (!scores.hasAllowedHour) {
        dotCls += " cal-dot-bad"
      } else {
        const max = Math.max(...scores.filter(Number.isFinite))
        dotCls += max >= 3 ? " cal-dot-good" : max >= 0 ? " cal-dot-ok" : " cal-dot-bad"
      }
    }

    const cell = document.createElement("button")
    cell.type = "button"
    cell.className = "cal-cell" +
      (isToday    ? " cal-today"    : "") +
      (isSelected ? " cal-selected" : "")

    const numEl = document.createElement("span")
    numEl.className = "cal-date-num"
    numEl.textContent = date.getDate() === 1
      ? date.toLocaleDateString("en", { month: "short", day: "numeric" })
      : date.getDate()

    const dot = document.createElement("span")
    dot.className = dotCls

    cell.appendChild(numEl)
    cell.appendChild(dot)

    // Travel indicators: people away from home by end of this day
    const dayStart = getDayStartFromDate(date)
    const dayEnd   = new Date(dayStart.getTime() + 23 * 3600000)
    const travelingPeople = s.people.filter(p => {
      if (!p.travel?.length) return false
      const loc = getEffectiveLocationAtTime(p, dayEnd)
      return loc.tz !== p.tz
    })
    if (travelingPeople.length) {
      const travelRow = document.createElement("div")
      travelRow.className = "cal-travel-row"
      travelingPeople.forEach(p => {
        const loc   = getEffectiveLocationAtTime(p, dayEnd)
        const badge = document.createElement("span")
        badge.className = "cal-travel-badge"
        badge.textContent = p.name.charAt(0).toUpperCase()
        badge.title = `${p.name} → ${loc.city?.split(",")[0] || loc.tz}`
        travelRow.appendChild(badge)
      })
      cell.appendChild(travelRow)
    }

    cell.onclick = () => setState({ selectedDate: date, viewMode: "day" })
    grid.appendChild(cell)
  }

  calViewEl.appendChild(grid)
}

// ── Activities page ───────────────────────────────────
function openActivityModal(existing = null) {
  document.querySelector(".edit-modal-overlay")?.remove()

  const overlay = document.createElement("div")
  overlay.className = "edit-modal-overlay"

  const modal = document.createElement("div")
  modal.className = "edit-modal"
  modal.innerHTML = `
    <h3 class="edit-modal-title">${existing ? "Edit activity" : "New activity"}</h3>
    <label class="edit-modal-label">Name
      <input class="city-input" id="actm-name" placeholder="e.g. School" autocomplete="off" spellcheck="false" />
    </label>
    <label class="edit-modal-label">Availability
      <select class="role-select" id="actm-avail">
        <option value="free">Free — available to call</option>
        <option value="work">Busy — can call if needed</option>
        <option value="dnd">Do Not Disturb — never call</option>
        <option value="sleep">Sleeping — never call</option>
      </select>
    </label>
    <div id="actm-workloc-row" class="act-workloc-row" hidden>
      <span class="act-color-label">Work location</span>
      <div class="act-workloc-btns">
        <button type="button" class="act-workloc-btn" data-loc="">Any</button>
        <button type="button" class="act-workloc-btn" data-loc="remote">🏠 Remote</button>
        <button type="button" class="act-workloc-btn" data-loc="office">🏢 Office</button>
      </div>
    </div>
    <div id="actm-color-picker"></div>
    <div class="edit-modal-actions">
      <button class="share-btn"    id="actm-cancel" type="button">Cancel</button>
      <button class="add-city-btn" id="actm-save"   type="button">${existing ? "Save" : "Add"}</button>
    </div>
  `

  if (existing) {
    modal.querySelector("#actm-name").value  = existing.name
    modal.querySelector("#actm-avail").value = existing.availability
  }

  // ── Color picker ──
  let selectedColor = existing?.color ?? null

  const cpWrap = modal.querySelector("#actm-color-picker")
  cpWrap.className = "act-color-picker"
  const cpLabel = document.createElement("div")
  cpLabel.className = "act-color-label"; cpLabel.textContent = "Color"
  cpWrap.appendChild(cpLabel)
  const cpSwatches = document.createElement("div")
  cpSwatches.className = "act-color-swatches"
  cpWrap.appendChild(cpSwatches)

  function buildSwatches() {
    cpSwatches.innerHTML = ""
    const noneBtn = document.createElement("button")
    noneBtn.type = "button"
    noneBtn.className = "act-color-swatch act-color-none" + (selectedColor == null ? " is-active" : "")
    noneBtn.title = "No color"
    noneBtn.onclick = () => { selectedColor = null; buildSwatches() }
    cpSwatches.appendChild(noneBtn)
    ACTIVITY_COLORS.forEach(color => {
      const btn = document.createElement("button")
      btn.type = "button"
      btn.className = "act-color-swatch" + (selectedColor === color ? " is-active" : "")
      btn.style.background = color
      btn.title = color
      btn.onclick = () => { selectedColor = color; buildSwatches() }
      cpSwatches.appendChild(btn)
    })
  }
  buildSwatches()

  overlay.appendChild(modal)
  document.body.appendChild(overlay)

  const nameInput   = modal.querySelector("#actm-name")
  const availSelect = modal.querySelector("#actm-avail")
  const workLocRow  = modal.querySelector("#actm-workloc-row")
  const workLocBtns = [...modal.querySelectorAll(".act-workloc-btn")]

  let selectedWorkLoc = existing?.workLocation ?? null

  function updateWorkLocUI() {
    workLocRow.hidden = availSelect.value !== "work"
    workLocBtns.forEach(btn => {
      const loc = btn.dataset.loc || null
      btn.classList.toggle("is-active", loc === selectedWorkLoc)
    })
  }
  workLocBtns.forEach(btn => {
    btn.onclick = () => { selectedWorkLoc = btn.dataset.loc || null; updateWorkLocUI() }
  })
  availSelect.addEventListener("change", () => {
    if (availSelect.value !== "work") selectedWorkLoc = null
    updateWorkLocUI()
  })
  updateWorkLocUI()

  function close() {
    overlay.remove()
    document.removeEventListener("keydown", handleKey)
  }

  function save() {
    const name  = nameInput.value.trim()
    const avail = availSelect.value
    if (!name) { nameInput.focus(); return }

    if (existing) {
      setState({
        activities: state.activities.map(a => {
          if (a.id !== existing.id) return a
          const updated = { ...a, name, availability: avail }
          if (selectedColor) updated.color = selectedColor; else delete updated.color
          if (selectedWorkLoc) updated.workLocation = selectedWorkLoc; else delete updated.workLocation
          return updated
        })
      })
    } else {
      const id  = "act-" + Date.now()
      const act = { id, name, availability: avail }
      if (selectedColor)   act.color        = selectedColor
      if (selectedWorkLoc) act.workLocation = selectedWorkLoc
      setState({ activities: [...state.activities, act] })
    }
    close()
  }

  modal.querySelector("#actm-cancel").onclick = close
  modal.querySelector("#actm-save").onclick   = save
  overlay.onclick = (e) => { if (e.target === overlay) close() }

  function handleKey(e) {
    if (e.key === "Escape") close()
    if (e.key === "Enter" && document.activeElement !== availSelect) save()
  }
  document.addEventListener("keydown", handleKey)
  setTimeout(() => nameInput.focus(), 30)
}

document.querySelector("#add-activity-btn").onclick = () => openActivityModal()

function renderActivitiesPage(s) {
  activitiesListEl.innerHTML = ""

  s.activities.forEach(act => {
    const row = document.createElement("div")
    row.className = "act-row"

    const dot = document.createElement("span")
    dot.className = "act-dot"
    if (act.color) dot.style.background = act.color
    else dot.className += ` act-avail-${act.availability}`

    const nameEl = document.createElement("span")
    nameEl.className = "act-row-name"
    nameEl.textContent = act.name

    const badge = document.createElement("span")
    badge.className = `act-badge act-avail-${act.availability}`
    badge.textContent = act.availability === "sleep" ? "Sleeping"
      : act.availability === "dnd"  ? "Do Not Disturb"
      : act.availability === "work" ? "Busy" : "Free"

    row.appendChild(dot)
    row.appendChild(nameEl)
    row.appendChild(badge)

    if (act.workLocation) {
      const locBadge = document.createElement("span")
      locBadge.className = `act-badge act-workloc-pill act-workloc-pill-${act.workLocation}`
      locBadge.textContent = act.workLocation === "remote" ? "🏠 Remote" : "🏢 Office"
      row.appendChild(locBadge)
    }

    if (!act.builtin) {
      const editBtn = document.createElement("button")
      editBtn.type = "button"
      editBtn.className = "sched-btn"
      editBtn.textContent = "✏"
      editBtn.onclick = () => openActivityModal(act)

      const delBtn = document.createElement("button")
      delBtn.type = "button"
      delBtn.className = "sched-btn sched-btn-remove"
      delBtn.textContent = "✕"
      delBtn.onclick = () => {
        setState({ activities: state.activities.filter(a => a.id !== act.id) })
      }

      row.appendChild(editBtn)
      row.appendChild(delBtn)
    }

    activitiesListEl.appendChild(row)
  })
}

// ── Travel page ──────────────────────────────────────
function renderTravelPage(s) {
  travelPeopleListEl.innerHTML = ""

  if (!s.people.length) {
    const msg = document.createElement("p"); msg.className = "acts-subtitle"
    msg.textContent = "Add people first from the Schedule tab."
    travelPeopleListEl.appendChild(msg)
    return
  }

  s.people.forEach(person => {
    const card = document.createElement("div"); card.className = "travel-person-card"

    const header = document.createElement("div"); header.className = "travel-person-header"
    const nameEl = document.createElement("span"); nameEl.className = "travel-person-name"
    nameEl.textContent = person.name
    const homeEl = document.createElement("span"); homeEl.className = "travel-person-home"
    homeEl.textContent = "Home: " + (person.city?.split(",")[0] || person.tz)
    header.appendChild(nameEl); header.appendChild(homeEl)
    card.appendChild(header)

    // Build travel section for this person
    const { wrap, getTravel } = buildTravelSection(person.travel || [])
    card.appendChild(wrap)

    // Save button
    const saveBtn = document.createElement("button")
    saveBtn.type = "button"; saveBtn.className = "add-city-btn travel-save-btn"
    saveBtn.textContent = "Save"
    saveBtn.onclick = () => {
      const travel = getTravel()
      setState({
        people: state.people.map(p =>
          p === person ? { ...p, travel } : p
        )
      })
    }
    card.appendChild(saveBtn)
    travelPeopleListEl.appendChild(card)
  })
}

// ── Current times (hero) ──────────────────────────────
function renderCurrentTimes(s) {
  if (!s.people.length) { currentTimesEl.innerHTML = ""; return }
  const now = new Date()
  const byTz = new Map()
  s.people.forEach(p => {
    const { tz, city } = getEffectiveLocationAtTime(p, now)
    const key = tz
    if (!byTz.has(key)) byTz.set(key, { names: [], tz, city })
    byTz.get(key).names.push(p.name)
  })
  currentTimesEl.innerHTML = [...byTz.values()].map(({ names, tz, city }) => {
    const timeStr = new Intl.DateTimeFormat("en", {
      timeZone: tz, hour: "2-digit", minute: "2-digit", hour12: false
    }).format(now)
    const cityLabel = city?.split(",")[0] || tz
    return `<span class="current-time-item">
      <span class="current-time-name">${names.join(", ")}</span>
      <span class="current-time-clock">${timeStr}</span>
      <span class="current-time-city">${cityLabel}</span>
    </span>`
  }).join("")
}
setInterval(() => renderCurrentTimes(state), 60000)

// ── Main render ───────────────────────────────────────
function render(s) {
  renderCurrentTimes(s)
  renderActivityPicker(s)

  // Page visibility
  const page = s.page || "schedule"
  pageSchedule.hidden   = page !== "schedule"
  pageTravel.hidden     = page !== "travel"
  pageActivities.hidden = page !== "activities"

  tabButtons.forEach(btn => {
    btn.classList.toggle("is-active", btn.dataset.page === page)
  })

  if (page === "activities") { renderActivitiesPage(s); return }
  if (page === "travel")     { renderTravelPage(s);     return }

  const isCal  = s.viewMode === "calendar"
  const isWeek = s.viewMode === "week"

  // Week navigator (always shown on schedule page)
  weekPickerEl.style.display = ""
  renderWeekNav(s)

  viewButtons.forEach(btn => {
    btn.classList.toggle("is-active", btn.dataset.view === (s.viewMode || "day"))
  })

  // Show/hide timeline vs calendar
  if (isCal) {
    container.hidden  = true
    calViewEl.hidden  = false
    renderCalendar(s)
  } else {
    container.hidden  = false
    calViewEl.hidden  = true
    renderTimeline(container, s)
  }

  if (!s.people.length) {
    best.innerHTML = '<div class="best-time-title">Add people to see the best call slot.</div>'
    weekOverview.innerHTML = ""
    return
  }

  const mePerson    = s.people[0]
  const otherPerson = s.people[1] || null

  function formatBestTime(date, browserSlot) {
    const dayStart = getDayStartFromDate(date)
    const instant  = new Date(dayStart.getTime() + browserSlot * 1800000)
    const meLoc    = getEffectiveLocationAtTime(mePerson, instant)
    const meSlot   = getDayHourInZone(instant, meLoc.tz).slot
    const parts    = [`${slotToTimeStr(meSlot)} · ${meLoc.city?.split(",")[0] || ""}`]
    if (otherPerson) {
      const famLoc  = getEffectiveLocationAtTime(otherPerson, instant)
      const famSlot = getDayHourInZone(instant, famLoc.tz).slot
      parts.push(`${slotToTimeStr(famSlot)} · ${famLoc.city?.split(",")[0] || ""}`)
    }
    return parts.join(" — ")
  }

  function breakdownFor(date, browserSlot) {
    const dayStart = getDayStartFromDate(date)
    const bd = { free: 0, work: 0, dnd: 0, sleep: 0 }
    s.people.forEach(person => {
      const instant      = new Date(dayStart.getTime() + browserSlot * 1800000)
      const { tz }       = getEffectiveLocationAtTime(person, instant)
      const { day, slot } = getDayHourInZone(instant, tz)
      const avail        = getAvailabilityFromSchedule(person, day, slot, s.activities)
      bd[avail] = (bd[avail] || 0) + 1
    })
    return bd
  }

  const selectedDate = s.selectedDate || s.baseTime
  const weekDates    = getWeekDatesContaining(selectedDate)

  if (isWeek || isCal) {
    // Best time across the current week
    let bestDate = null, bestBrowserSlot = null, bestScore = -Infinity
    weekDates.forEach(date => {
      const dayScores = getScoresForDate(s, date)
      if (!dayScores.hasAllowedHour) return
      const max = Math.max(...dayScores.filter(Number.isFinite))
      if (max > bestScore) { bestScore = max; bestDate = date; bestBrowserSlot = dayScores.indexOf(max) }
    })

    if (!bestDate) {
      best.innerHTML = `<div class="best-time-title">No call window found. Mark some hours as free.</div>`
    } else {
      const bd      = breakdownFor(bestDate, bestBrowserSlot)
      const blocked = (bd.sleep || 0) + (bd.dnd || 0)
      const quality = blocked > 0 ? "Not ideal" : bd.work > 0 ? "Acceptable" : "Great"
      const qc      = blocked > 0 ? "danger"    : bd.work > 0 ? "warn"       : "good"
      const dayLabel = bestDate.toLocaleDateString("en", { weekday: "short" })
      best.innerHTML = `
        <div class="best-time-label">Best time this week</div>
        <div class="best-time-when">${dayLabel} · ${formatBestTime(bestDate, bestBrowserSlot)}</div>
        <div class="best-time-quality"><span class="quality-pill ${qc}">${quality}</span>${bd.free} free · ${bd.work} busy${blocked > 0 ? ` · ${blocked} blocked` : ""}</div>
      `
    }
  } else {
    // Best time for selected day
    const scoreResult    = getScoresForDate(s, selectedDate)
    const hasAllowedHour = scoreResult.hasAllowedHour

    if (!hasAllowedHour) {
      best.innerHTML = `<div class="best-time-title">No call window available. Try marking some hours as free.</div>`
    } else {
      const scores    = scoreResult
      const bestSlot  = scores.indexOf(Math.max(...scores.filter(Number.isFinite)))
      const bd        = breakdownFor(selectedDate, bestSlot)
      const blocked   = (bd.sleep || 0) + (bd.dnd || 0)
      const quality   = blocked > 0 ? "Not ideal" : bd.work > 0 ? "Acceptable" : "Great"
      const qc        = blocked > 0 ? "danger"    : bd.work > 0 ? "warn"       : "good"
      best.innerHTML = `
        <div class="best-time-label">Best time to call — ${formatShortDate(selectedDate)}</div>
        <div class="best-time-when">${formatBestTime(selectedDate, bestSlot)}</div>
        <div class="best-time-quality"><span class="quality-pill ${qc}">${quality}</span>${bd.free} free · ${bd.work} busy${blocked > 0 ? ` · ${blocked} blocked` : ""}</div>
      `
    }
  }

  // Week overview cards (always shows current week's dates)
  weekOverview.innerHTML = ""
  weekDates.forEach(date => {
    const dayScores    = getScoresForDate(s, date)
    const hasDayWindow = dayScores.hasAllowedHour
    const dayBestSlot  = hasDayWindow ? dayScores.indexOf(Math.max(...dayScores.filter(Number.isFinite))) : null
    const isActive     = date.toDateString() === selectedDate.toDateString()

    const card = document.createElement("button")
    card.type = "button"
    card.className = "week-card" + (isActive ? " is-active" : "")

    const dayLabel  = date.toLocaleDateString("en", { weekday: "short" })
    const dateLabel = date.toLocaleDateString("en", { month: "short", day: "numeric" })

    card.innerHTML = hasDayWindow
      ? `<div class="week-card-day">${dayLabel} · ${dateLabel}</div>
         <div class="week-card-hour">${slotToTimeStr(dayBestSlot)}</div>
         <div class="week-card-note">Best call time</div>`
      : `<div class="week-card-day">${dayLabel} · ${dateLabel}</div>
         <div class="week-card-hour">No slot</div>
         <div class="week-card-note">Blocked</div>`

    card.onclick = () => setState({ selectedDate: date, viewMode: "day" })
    weekOverview.appendChild(card)
  })
}

subscribe(render)
render(state)
