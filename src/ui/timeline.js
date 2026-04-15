import { getDayHourInZone, zonedToUTC } from "../core/time.js"
import { getEffectiveTzAtTime, getEffectiveLocationAtTime } from "../core/travel.js"
import { state, setState } from "../state/store.js"
import { getScores, getScoresForDate } from "../core/scoring.js"
import { getDayStartFromDate, getWeekDatesContaining, formatShortDate, WEEK_DAYS } from "../core/week.js"
import { getTimezoneFromCity } from "../core/cities.js"
import { createPerson } from "../core/peopleProfiles.js"

// ── Drag ──────────────────────────────────────────────
let isDragging = false
window.addEventListener("mouseup",  () => { isDragging = false })
window.addEventListener("touchend", () => { isDragging = false })

document.addEventListener("touchmove", (e) => {
  if (!isDragging) return
  const touch = e.touches[0]
  const el = document.elementFromPoint(touch.clientX, touch.clientY)
  if (el?._paint) el._paint()
}, { passive: true })

// ── Avatar colors ─────────────────────────────────────
const AVATAR_COLORS = [
  "linear-gradient(135deg, #0f766e, #0284c7)",
  "linear-gradient(135deg, #7c3aed, #db2777)",
  "linear-gradient(135deg, #d97706, #dc2626)",
  "linear-gradient(135deg, #475569, #334155)",
  "linear-gradient(135deg, #0891b2, #065f46)",
  "linear-gradient(135deg, #9333ea, #1d4ed8)"
]
function avatarColor(idx) { return AVATAR_COLORS[idx % AVATAR_COLORS.length] }

// ── Slot select (0-47, displayed as HH:MM) ────────────
function makeSlotSelect(value) {
  const sel = document.createElement("select")
  sel.className = "sched-block-select sched-block-hour-sel"
  for (let s = 0; s < 48; s++) {
    const h = Math.floor(s / 2), m = (s & 1) * 30
    const opt = document.createElement("option")
    opt.value = s
    opt.textContent = `${String(h).padStart(2, "0")}:${m ? "30" : "00"}`
    sel.appendChild(opt)
  }
  sel.value = String(value)
  return sel
}

// ── Schedule builder ──────────────────────────────────
function buildScheduleSection(initialBlocks) {
  const wrap = document.createElement("div")
  wrap.className = "sched-builder"

  let blocks = initialBlocks.map(b => ({ ...b, days: [...(b.days || [])] }))

  const list = document.createElement("div")
  list.className = "sched-builder-list"
  wrap.appendChild(list)

  function renderBlocks() {
    list.innerHTML = ""
    blocks.forEach((block, i) => {
      const row = document.createElement("div")
      row.className = "sched-block-row"

      // Activity select
      const actSel = document.createElement("select")
      actSel.className = "sched-block-select sched-block-act-sel"
      state.activities.forEach(act => {
        const opt = document.createElement("option")
        opt.value = act.id; opt.textContent = act.name
        actSel.appendChild(opt)
      })
      actSel.value = block.activityId || state.activities[0]?.id || ""

      actSel.onchange = () => { blocks[i].activityId = actSel.value }
      row.appendChild(actSel)

      // From / To slot selects (defaulting to 9:00 / 17:00)
      const fromSel = makeSlotSelect(block.from ?? 18)
      fromSel.onchange = () => { blocks[i].from = +fromSel.value }
      row.appendChild(fromSel)

      const sep = document.createElement("span")
      sep.className = "sched-block-sep"; sep.textContent = "–"
      row.appendChild(sep)

      const toSel = makeSlotSelect(block.to ?? 34)
      toSel.onchange = () => { blocks[i].to = +toSel.value }
      row.appendChild(toSel)

      // Day chips
      const daysWrap = document.createElement("div")
      daysWrap.className = "sched-block-days"
      WEEK_DAYS.forEach(day => {
        const chip = document.createElement("button")
        chip.type = "button"
        chip.className = "sched-day-chip" + (block.days.includes(day.index) ? " is-active" : "")
        chip.textContent = day.label.slice(0, 2)
        chip.title = day.label
        chip.onclick = () => {
          const idx = day.index
          blocks[i].days = blocks[i].days.includes(idx)
            ? blocks[i].days.filter(d => d !== idx)
            : [...blocks[i].days, idx]
          chip.classList.toggle("is-active", blocks[i].days.includes(idx))
        }
        daysWrap.appendChild(chip)
      })
      row.appendChild(daysWrap)

      // Remove
      const remBtn = document.createElement("button")
      remBtn.type = "button"; remBtn.className = "sched-btn sched-btn-remove"
      remBtn.textContent = "✕"; remBtn.title = "Remove block"
      remBtn.onclick = () => { blocks.splice(i, 1); renderBlocks() }
      row.appendChild(remBtn)

      list.appendChild(row)
    })
  }

  renderBlocks()

  const addBtn = document.createElement("button")
  addBtn.type = "button"; addBtn.className = "sched-add-block-btn"
  addBtn.textContent = "+ Add time block"
  addBtn.onclick = () => {
    blocks.push({ activityId: state.activities[0]?.id || "sleep", from: 18, to: 34, days: [1, 2, 3, 4, 5] })
    renderBlocks()
  }
  wrap.appendChild(addBtn)

  return { wrap, getBlocks: () => blocks }
}

// ── Travel plan builder ───────────────────────────────
export function buildTravelSection(initialTravel) {
  const wrap = document.createElement("div")
  wrap.className = "travel-builder"

  const hint = document.createElement("p")
  hint.className = "travel-hint"
  hint.textContent = "Add a trip for each city you'll be in. Your local timezone is adjusted for the whole interval."
  wrap.appendChild(hint)

  // Normalise legacy arrival-only stops to interval shape
  let stops = (initialTravel || []).map(s => ({
    id:       s.id || "stop-" + Date.now(),
    city:     s.city || "",
    tz:       s.tz   || "",
    fromDate: s.fromDate ?? s.date  ?? "",
    fromTime: s.fromTime ?? s.time  ?? "08:00",
    toDate:   s.toDate   ?? "",
    toTime:   s.toTime   ?? "23:59"
  }))

  const list = document.createElement("div")
  list.className = "travel-list"
  wrap.appendChild(list)

  function renderStops() {
    list.innerHTML = ""
    stops.forEach((stop, i) => {
      const card = document.createElement("div")
      card.className = "travel-stop-card"

      // ── City input ──
      const cityRow = document.createElement("div")
      cityRow.className = "travel-stop-city-row"

      const cityIn = document.createElement("input")
      cityIn.className = "city-input travel-city-input"
      cityIn.placeholder = "City (e.g. New York)"
      cityIn.setAttribute("list", "cities")
      cityIn.value = stop.city || ""
      cityIn.oninput = () => {
        const trimmed = cityIn.value.trim()
        const tz = getTimezoneFromCity(trimmed)
        if (tz) {
          stops[i].city = trimmed; stops[i].tz = tz
          cityIn.style.borderColor = ""
        } else {
          stops[i].city = trimmed; stops[i].tz = ""
          cityIn.style.borderColor = trimmed ? "var(--danger)" : ""
        }
      }

      const remBtn = document.createElement("button")
      remBtn.type = "button"; remBtn.className = "sched-btn sched-btn-remove"
      remBtn.textContent = "✕"; remBtn.title = "Remove trip"
      remBtn.onclick = () => { stops.splice(i, 1); renderStops() }

      cityRow.appendChild(cityIn); cityRow.appendChild(remBtn)
      card.appendChild(cityRow)

      // ── Date/time range ──
      const rangeRow = document.createElement("div")
      rangeRow.className = "travel-stop-range-row"

      function makeDateInput(val, label) {
        const wrap = document.createElement("div"); wrap.className = "travel-dt-group"
        const lbl = document.createElement("span"); lbl.className = "travel-dt-label"; lbl.textContent = label
        const inp = document.createElement("input")
        inp.type = "date"; inp.className = "city-input travel-date-input"
        inp.value = val || ""
        wrap.appendChild(lbl); wrap.appendChild(inp)
        return { wrap, inp }
      }
      function makeTimeInput(val) {
        const inp = document.createElement("input")
        inp.type = "time"; inp.className = "city-input travel-time-input"
        inp.value = val || "08:00"
        return inp
      }

      const { wrap: fromDateWrap, inp: fromDateIn } = makeDateInput(stop.fromDate, "From")
      const fromTimeIn = makeTimeInput(stop.fromTime)
      fromDateIn.onchange = () => { stops[i].fromDate = fromDateIn.value }
      fromTimeIn.onchange = () => { stops[i].fromTime = fromTimeIn.value }
      fromDateWrap.appendChild(fromTimeIn)

      const arrow = document.createElement("span"); arrow.className = "travel-range-arrow"; arrow.textContent = "→"

      const { wrap: toDateWrap, inp: toDateIn } = makeDateInput(stop.toDate, "To")
      const toTimeIn = makeTimeInput(stop.toTime || "23:59")
      toDateIn.onchange = () => { stops[i].toDate = toDateIn.value }
      toTimeIn.onchange = () => { stops[i].toTime = toTimeIn.value }
      toDateWrap.appendChild(toTimeIn)

      rangeRow.appendChild(fromDateWrap)
      rangeRow.appendChild(arrow)
      rangeRow.appendChild(toDateWrap)
      card.appendChild(rangeRow)

      list.appendChild(card)
    })
  }

  renderStops()

  const addBtn = document.createElement("button")
  addBtn.type = "button"; addBtn.className = "sched-add-block-btn"
  addBtn.textContent = "+ Add trip"
  addBtn.onclick = () => {
    stops.push({ id: "stop-" + Date.now(), city: "", tz: "", fromDate: "", fromTime: "08:00", toDate: "", toTime: "23:59" })
    renderStops()
  }
  wrap.appendChild(addBtn)

  return {
    wrap,
    getTravel: () => stops.filter(s => s.tz && s.fromDate && s.fromTime)
  }
}

// ── Add person modal ──────────────────────────────────
export function openAddModal() {
  document.querySelector(".edit-modal-overlay")?.remove()

  const overlay = document.createElement("div")
  overlay.className = "edit-modal-overlay"

  const modal = document.createElement("div")
  modal.className = "edit-modal edit-modal-wide"
  modal.innerHTML = `
    <h3 class="edit-modal-title">Add person</h3>
    <label class="edit-modal-label">Name
      <input class="city-input" id="am-name" placeholder="e.g. Patricia" autocomplete="off" spellcheck="false" />
    </label>
    <label class="edit-modal-label">City
      <input class="city-input" id="am-city" list="cities" placeholder="e.g. Las Vegas" autocomplete="off" spellcheck="false" />
    </label>
    <div class="edit-modal-section-title">Schedule</div>
    <div id="am-sched-builder"></div>
    <div class="edit-modal-section-title">Travel Plan</div>
    <div id="am-travel-builder"></div>
    <div class="edit-modal-actions">
      <button class="share-btn"    id="am-cancel" type="button">Cancel</button>
      <button class="add-city-btn" id="am-save"   type="button">Add</button>
    </div>
  `

  overlay.appendChild(modal)
  document.body.appendChild(overlay)

  const nameInput = modal.querySelector("#am-name")
  const cityInput = modal.querySelector("#am-city")

  const { wrap: schedBuilder, getBlocks } = buildScheduleSection([])
  modal.querySelector("#am-sched-builder").appendChild(schedBuilder)

  const { wrap: travelBuilder, getTravel } = buildTravelSection([])
  modal.querySelector("#am-travel-builder").appendChild(travelBuilder)

  function close() { overlay.remove(); document.removeEventListener("keydown", handleKey) }

  function save() {
    const name = nameInput.value.trim()
    const city = cityInput.value.trim()
    if (!name) { nameInput.focus(); return }
    if (!city)  { cityInput.focus(); return }
    const tz = getTimezoneFromCity(city)
    if (!tz) { cityInput.style.borderColor = "var(--danger)"; cityInput.focus(); return }
    setState({ people: [...state.people, createPerson({ name, city, tz, blocks: getBlocks(), travel: getTravel() })] })
    close()
  }

  modal.querySelector("#am-cancel").onclick = close
  modal.querySelector("#am-save").onclick   = save
  overlay.onclick = (e) => { if (e.target === overlay) close() }
  function handleKey(e) { if (e.key === "Escape") close() }
  document.addEventListener("keydown", handleKey)
  setTimeout(() => nameInput.focus(), 30)
}

// ── Edit person modal ─────────────────────────────────
function openEditModal(person) {
  document.querySelector(".edit-modal-overlay")?.remove()

  const overlay = document.createElement("div")
  overlay.className = "edit-modal-overlay"

  const modal = document.createElement("div")
  modal.className = "edit-modal edit-modal-wide"
  modal.innerHTML = `
    <h3 class="edit-modal-title">Edit ${person.name}</h3>
    <label class="edit-modal-label">Name
      <input class="city-input" id="em-name" placeholder="Name" autocomplete="off" spellcheck="false" />
    </label>
    <label class="edit-modal-label">City
      <input class="city-input" id="em-city" list="cities" placeholder="City (e.g. Las Vegas)" autocomplete="off" spellcheck="false" />
    </label>
    <div class="edit-modal-section-title">Schedule</div>
    <div id="em-sched-builder"></div>
    <div class="edit-modal-section-title">Travel Plan</div>
    <div id="em-travel-builder"></div>
    <div class="edit-modal-actions">
      <button class="share-btn"    id="em-cancel" type="button">Cancel</button>
      <button class="add-city-btn" id="em-save"   type="button">Save</button>
    </div>
  `

  modal.querySelector("#em-name").value = person.name
  modal.querySelector("#em-city").value = person.city || ""

  overlay.appendChild(modal)
  document.body.appendChild(overlay)

  const nameInput = modal.querySelector("#em-name")
  const cityInput = modal.querySelector("#em-city")

  const { wrap: schedBuilder, getBlocks } = buildScheduleSection(person.blocks || [])
  modal.querySelector("#em-sched-builder").appendChild(schedBuilder)

  const { wrap: travelBuilder, getTravel } = buildTravelSection(person.travel || [])
  modal.querySelector("#em-travel-builder").appendChild(travelBuilder)

  function close() { overlay.remove(); document.removeEventListener("keydown", handleKey) }

  function save() {
    const newName = nameInput.value.trim()
    const newCity = cityInput.value.trim()
    if (!newName) { nameInput.focus(); return }
    if (!newCity)  { cityInput.focus(); return }
    const newTz = getTimezoneFromCity(newCity)
    if (!newTz) { cityInput.style.borderColor = "var(--danger)"; cityInput.focus(); return }
    const blocks = getBlocks()
    const travel = getTravel()
    const updated = blocks.length
      ? createPerson({ name: newName, city: newCity, tz: newTz, blocks, travel })
      : createPerson({ name: newName, city: newCity, tz: newTz, schedule: person.schedule, blocks: [], travel })
    setState({ people: state.people.map(p => p === person ? updated : p) })
    close()
  }

  modal.querySelector("#em-cancel").onclick = close
  modal.querySelector("#em-save").onclick   = save
  overlay.onclick = (e) => { if (e.target === overlay) close() }
  function handleKey(e) { if (e.key === "Escape") close() }
  document.addEventListener("keydown", handleKey)
  setTimeout(() => nameInput.focus(), 30)
}

function makeEditBtn(person) {
  const btn = document.createElement("button")
  btn.type = "button"; btn.className = "sched-btn"; btn.title = `Edit ${person.name}`; btn.textContent = "✏"
  btn.onclick = (e) => { e.preventDefault(); openEditModal(person) }
  return btn
}

function makeRemoveBtn(person) {
  const btn = document.createElement("button")
  btn.type = "button"; btn.className = "sched-btn sched-btn-remove"; btn.title = `Remove ${person.name}`; btn.textContent = "✕"
  btn.onclick = (e) => { e.preventDefault(); setState({ people: state.people.filter(p => p !== person) }) }
  return btn
}

function makeAddPersonBtn() {
  const btn = document.createElement("button")
  btn.type = "button"; btn.className = "sched-add-person-btn"; btn.title = "Add person"; btn.textContent = "+"
  btn.onclick = (e) => { e.preventDefault(); openAddModal() }
  return btn
}

// ── Day view ──────────────────────────────────────────
function renderDayView(container, state) {
  const scores     = getScores(state)
  const hasAllowed = scores.hasAllowedHour ?? scores?.some(Number.isFinite)

  const people       = state.people
  const activities   = state.activities || []
  const selectedDate = state.selectedDate || state.baseTime
  const dayStart     = getDayStartFromDate(selectedDate)
  const refPerson    = people[0]

  const todayMidnight = new Date(); todayMidnight.setHours(0, 0, 0, 0)
  const isToday       = dayStart.getTime() === todayMidnight.getTime()
  const now           = new Date()
  const currentSlot   = now.getHours() * 2 + (now.getMinutes() >= 30 ? 1 : 0)

  // Build sorted slot list in reference person's local time
  const allSlots = Array.from({ length: 48 }, (_, s) => {
    const instant = new Date(dayStart.getTime() + s * 1800000)
    const refTz   = getEffectiveTzAtTime(refPerson, instant)
    const { slot: rSlot, hour: rHour, minute: rMin } = getDayHourInZone(instant, refTz)
    return { s, instant, rSlot, rHour, rMin }
  }).sort((a, b) => a.rSlot - b.rSlot)

  let bestSlot = null
  if (scores?.length && hasAllowed) {
    bestSlot = scores.indexOf(Math.max(...scores.filter(Number.isFinite)))
  }

  // Show all 48 slots
  const visibleSlots = allSlots

  // ── Compute unique timezone groups at noon (stable for the day) ──
  const noonInst = new Date(dayStart.getTime() + 12 * 3600000)
  const tzGroups = []          // [{ tz, city, personIndices }]
  const tzIndexMap = new Map() // tz → index in tzGroups

  people.forEach((person) => {
    const loc = getEffectiveLocationAtTime(person, noonInst)
    const tz  = loc.tz
    if (!tzIndexMap.has(tz)) {
      tzIndexMap.set(tz, tzGroups.length)
      tzGroups.push({ tz, city: loc.city?.split(",")[0] || tz })
    }
  })

  const T = tzGroups.length
  const grid = document.createElement("div")
  grid.className = "schedule-grid"
  grid.style.gridTemplateColumns =
    `repeat(${T}, 72px) repeat(${people.length}, minmax(80px, 1fr)) 40px`

  // ── Header row ──
  // Timezone column headers
  tzGroups.forEach(({ city, tz }) => {
    const cell = document.createElement("div")
    cell.className = "sched-head-time sched-head-tz"
    const cityEl = document.createElement("span")
    cityEl.className = "sched-tz-city"; cityEl.textContent = city
    const tzEl = document.createElement("span")
    tzEl.className = "sched-tz-label"
    try {
      const fmt = new Intl.DateTimeFormat("en", { timeZone: tz, timeZoneName: "short" })
      tzEl.textContent = fmt.formatToParts(noonInst).find(p => p.type === "timeZoneName")?.value || tz
    } catch { tzEl.textContent = tz }
    cell.appendChild(cityEl); cell.appendChild(tzEl)
    grid.appendChild(cell)
  })

  // Person column headers
  people.forEach((person, idx) => {
    const head = document.createElement("div")
    head.className = "sched-head-person"

    const top = document.createElement("div"); top.className = "sched-head-top"
    const left = document.createElement("div"); left.className = "sched-head-left"

    const avatar = document.createElement("div")
    avatar.className = "person-avatar"; avatar.style.background = avatarColor(idx)
    avatar.textContent = person.name.charAt(0).toUpperCase()

    const nameEl = document.createElement("div")
    nameEl.className = "sched-head-name"; nameEl.textContent = person.name

    left.appendChild(avatar); left.appendChild(nameEl)

    const actEl = document.createElement("div"); actEl.className = "sched-head-actions"
    actEl.appendChild(makeEditBtn(person)); actEl.appendChild(makeRemoveBtn(person))

    top.appendChild(left); top.appendChild(actEl)

    const personLoc = getEffectiveLocationAtTime(person, noonInst)
    const isTraveling = personLoc.tz !== person.tz
    const cityEl = document.createElement("div"); cityEl.className = "sched-head-city"
    cityEl.textContent = personLoc.city?.split(",")[0] || person.city || person.tz
    if (isTraveling) cityEl.classList.add("sched-head-city-travel")

    head.appendChild(top); head.appendChild(cityEl)

    // Work location badge: show remote/office based on current time
    const nowInst = new Date()
    const nowTz   = getEffectiveTzAtTime(person, nowInst)
    const { day: nowDay, slot: nowSlotIdx } = getDayHourInZone(nowInst, nowTz)
    const nowActId = person.schedule[nowDay]?.[nowSlotIdx]
    const nowAct   = activities.find(a => a.id === nowActId)
    if (nowAct?.workLocation) {
      const badge = document.createElement("span")
      badge.className = `work-loc-badge work-loc-${nowAct.workLocation}`
      badge.textContent = nowAct.workLocation === "remote" ? "🏠 Remote" : "🏢 Office"
      head.appendChild(badge)
    }

    grid.appendChild(head)
  })

  const addCell = document.createElement("div"); addCell.className = "sched-head-add"
  addCell.appendChild(makeAddPersonBtn()); grid.appendChild(addCell)

  // ── Slot rows ──
  visibleSlots.forEach(({ s, instant }) => {
    const isBest = s === bestSlot
    const isNow  = isToday && s === currentSlot

    // One time cell per timezone group
    tzGroups.forEach(({ tz }, tzIdx) => {
      const { hour: tHour, minute: tMin } = getDayHourInZone(instant, tz)
      const isRef = tzIdx === 0

      const timeCell = document.createElement("div")
      timeCell.className = "sched-time" +
        (isRef && isBest ? " sched-time-best" : "") +
        (isRef && isNow  ? " sched-time-now"  : "") +
        (tzIdx > 0       ? " sched-time-secondary" : "")

      const timeText = document.createElement("span")
      timeText.textContent = (isNow && isRef)
        ? `${String(now.getHours()).padStart(2,"0")}:${String(now.getMinutes()).padStart(2,"0")}`
        : `${String(tHour).padStart(2,"0")}:${String(tMin).padStart(2,"0")}`
      timeCell.appendChild(timeText)

      if (isRef && isNow) {
        const badge = document.createElement("span"); badge.className = "sched-now-badge"; badge.textContent = "NOW"
        timeCell.appendChild(badge)
      } else if (isRef && isBest) {
        const star = document.createElement("span"); star.className = "sched-star"; star.textContent = "★"
        timeCell.appendChild(star)
      }
      grid.appendChild(timeCell)
    })

    // One availability cell per person
    people.forEach(person => {
      const pTz = getEffectiveTzAtTime(person, instant)
      const { day: pDay, slot: pSlot } = getDayHourInZone(instant, pTz)
      const actId = person.schedule[pDay]?.[pSlot] ?? null
      const act   = activities.find(a => a.id === actId)
      const avail = act?.availability || "free"
      const locCls = act?.workLocation ? ` sched-wl-${act.workLocation}` : ""

      const cell = document.createElement("div")
      cell.className = `sched-cell sched-${avail}${locCls}${isBest ? " sched-best" : ""}${isNow ? " sched-cell-now" : ""}`
      if (act?.color) {
        const c = act.color
        cell.style.cssText = `background:${c}22; border-color:${c}66; color:${c};`
      }

      if (act) {
        const nameEl = document.createElement("span"); nameEl.className = "sched-act-name"
        nameEl.textContent = act.workLocation === "remote" ? "🏠" : act.workLocation === "office" ? "🏢" : act.name.length > 8 ? act.name.slice(0, 7) + "…" : act.name
        cell.appendChild(nameEl)
      }

      function paint() {
        person.schedule[pDay][pSlot] = state.selectedActivityId
        setState({ people: [...state.people] })
      }
      cell._paint    = paint
      cell.onclick      = (e) => { e.preventDefault(); paint() }
      cell.onmousedown  = (e) => { e.preventDefault(); isDragging = true; paint() }
      cell.onmouseenter = () => { if (isDragging) paint() }
      cell.ontouchstart = (e) => { e.preventDefault(); isDragging = true; paint() }

      grid.appendChild(cell)
    })

    grid.appendChild(document.createElement("div"))
  })

  container.appendChild(grid)

  // Scroll so that the current/best slot is centred, else default to 7:00
  requestAnimationFrame(() => {
    const scrollTarget = container.querySelector(".sched-cell-now, .sched-best, .sched-time")
    if (scrollTarget) {
      const containerRect = container.getBoundingClientRect()
      const targetRect    = scrollTarget.getBoundingClientRect()
      const offset = targetRect.top - containerRect.top - containerRect.height / 3
      container.scrollTop = offset
    }
  })
}

// ── Week view ─────────────────────────────────────────
function renderWeekView(container, state) {
  const people     = state.people
  const activities = state.activities || []
  const N          = people.length
  const refPerson  = people[0] ?? null

  const selectedDate = state.selectedDate || state.baseTime
  const weekDates    = getWeekDatesContaining(selectedDate)

  // Ref person's effective tz at noon of a given date
  function dayTzFor(date) {
    if (!refPerson) return Intl.DateTimeFormat().resolvedOptions().timeZone
    const noon = new Date(getDayStartFromDate(date).getTime() + 12 * 3600000)
    return getEffectiveTzAtTime(refPerson, noon)
  }

  // UTC instant for midnight of `date` expressed in `tz`
  function tzMidnight(date, tz) {
    return zonedToUTC(date.getFullYear(), date.getMonth() + 1, date.getDate(), 0, 0, tz)
  }

  // Best slot per date — stored as tz-local slot index (14-47)
  const bestSlotPerDate = {}
  weekDates.forEach(date => {
    const dayScores = getScoresForDate(state, date)
    if (!dayScores.hasAllowedHour) return
    const max = Math.max(...dayScores.filter(Number.isFinite))
    if (!Number.isFinite(max)) return
    const bestBrowserSlot = dayScores.indexOf(max)
    // Convert browser-local best instant → tz-local slot index
    const browserMid = getDayStartFromDate(date).getTime()
    const bestUtcMs  = browserMid + bestBrowserSlot * 1800000
    const tz         = dayTzFor(date)
    const tzMid      = tzMidnight(date, tz).getTime()
    bestSlotPerDate[date.toDateString()] = Math.round((bestUtcMs - tzMid) / 1800000)
  })

  // ── Person bar ───────────────────────────────────
  const personBar = document.createElement("div"); personBar.className = "week-person-bar"
  // Use selected date noon as the "current" reference for travel-aware city display
  const weekRef = new Date(getDayStartFromDate(selectedDate).getTime() + 12 * 3600000)
  people.forEach((person, idx) => {
    const item = document.createElement("div"); item.className = "week-person-bar-item"
    const avatar = document.createElement("div")
    avatar.className = "person-avatar person-avatar-sm"; avatar.style.background = avatarColor(idx)
    avatar.textContent = person.name.charAt(0).toUpperCase()
    const info = document.createElement("div"); info.className = "week-person-bar-info"
    const nameEl = document.createElement("span"); nameEl.className = "week-person-name"; nameEl.textContent = person.name
    const viewLoc = getEffectiveLocationAtTime(person, weekRef)
    const cityEl = document.createElement("span"); cityEl.className = "week-person-city"
    cityEl.textContent = viewLoc.city || person.city || person.tz
    if (viewLoc.tz !== person.tz) cityEl.classList.add("sched-head-city-travel")
    info.appendChild(nameEl); info.appendChild(cityEl)
    const actions = document.createElement("div"); actions.className = "week-person-actions"
    actions.appendChild(makeEditBtn(person)); actions.appendChild(makeRemoveBtn(person))
    item.appendChild(avatar); item.appendChild(info); item.appendChild(actions)
    personBar.appendChild(item)
  })
  personBar.appendChild(makeAddPersonBtn())
  container.appendChild(personBar)

  // ── Unique timezones across the whole week ───────────
  // Collect in order: ref person first, then others, deduped
  const weekTzMap = new Map() // tz → { tz, city }
  weekDates.forEach(date => {
    const noon = new Date(getDayStartFromDate(date).getTime() + 12 * 3600000)
    people.forEach(person => {
      const loc = getEffectiveLocationAtTime(person, noon)
      if (!weekTzMap.has(loc.tz)) {
        weekTzMap.set(loc.tz, { tz: loc.tz, city: loc.city?.split(",")[0] || loc.tz })
      }
    })
  })
  const weekTzs = [...weekTzMap.values()]
  const T = weekTzs.length

  // ── Unified grid ─────────────────────────────────
  const grid = document.createElement("div"); grid.className = "week-unified-grid"
  grid.style.gridTemplateColumns = `repeat(${T}, 52px) repeat(${N * 7}, minmax(28px, 1fr))`

  // ── Timezone column headers ───────────────────────
  const noonRef = new Date(getDayStartFromDate(selectedDate).getTime() + 12 * 3600000)
  weekTzs.forEach(({ tz, city }, tzIdx) => {
    const cell = document.createElement("div")
    cell.className = "week-tz-header" + (tzIdx === 0 ? " week-tz-header-primary" : "")
    const cityEl = document.createElement("span"); cityEl.className = "week-tz-city"; cityEl.textContent = city
    const abbr   = document.createElement("span"); abbr.className = "week-tz-abbr"
    try {
      const parts = new Intl.DateTimeFormat("en", { timeZone: tz, timeZoneName: "short" }).formatToParts(noonRef)
      abbr.textContent = parts.find(p => p.type === "timeZoneName")?.value || tz
    } catch { abbr.textContent = tz }
    cell.appendChild(cityEl); cell.appendChild(abbr)
    grid.appendChild(cell)
  })

  // Day headers — span N person columns each
  weekDates.forEach(date => {
    const dayHead = document.createElement("div"); dayHead.className = "week-day-group-header"
    dayHead.style.gridColumn = `span ${N}`

    const dateSpan = document.createElement("span")
    dateSpan.textContent = formatShortDate(date)
    dayHead.appendChild(dateSpan)

    if (refPerson) {
      const noon = new Date(getDayStartFromDate(date).getTime() + 12 * 3600000)
      const loc  = getEffectiveLocationAtTime(refPerson, noon)
      if (loc.tz !== refPerson.tz) {
        const citySpan = document.createElement("span")
        citySpan.className = "week-day-travel-city"
        citySpan.textContent = "✈ " + (loc.city?.split(",")[0] || loc.tz)
        dayHead.appendChild(citySpan)
      }
    }
    grid.appendChild(dayHead)
  })

  // Person initials row — T empty prefix cells + N*7 avatar cells
  weekTzs.forEach(() => grid.appendChild(document.createElement("div")))
  weekDates.forEach(date => {
    const noon = new Date(getDayStartFromDate(date).getTime() + 12 * 3600000)
    people.forEach((person, idx) => {
      const dateLoc   = getEffectiveLocationAtTime(person, noon)
      const traveling = dateLoc.tz !== person.tz
      const cell = document.createElement("div")
      cell.className = "week-person-col-header" + (traveling ? " week-col-traveling" : "")
      cell.style.background = avatarColor(idx)
      cell.textContent = person.name.charAt(0).toUpperCase()
      cell.title = `${person.name} · ${dateLoc.city?.split(",")[0] || dateLoc.tz}`
      grid.appendChild(cell)
    })
  })

  // "NOW" reference
  const now2 = new Date()
  const refTzNow  = refPerson ? getEffectiveTzAtTime(refPerson, now2) : Intl.DateTimeFormat().resolvedOptions().timeZone
  const { slot: currentSlot } = getDayHourInZone(now2, refTzNow)
  const todayMidnight = new Date(); todayMidnight.setHours(0, 0, 0, 0)

  // Slot rows (all 48 half-hour slots, 0:00–23:30)
  for (let s = 0; s <= 47; s++) {
    const isNowSlot = s === currentSlot

    // T time label cells — one per tz
    weekTzs.forEach(({ tz }, tzIdx) => {
      // Use the ref-tz midnight of the selected date to compute this slot's UTC instant,
      // then format it in each tz
      const refTzDay  = dayTzFor(selectedDate)
      const refMid    = tzMidnight(selectedDate, refTzDay)
      const instant   = new Date(refMid.getTime() + s * 1800000)
      const { hour: tH } = getDayHourInZone(instant, tz)

      const cell = document.createElement("div")
      cell.className = "week-time-label" +
        (tzIdx === 0 && isNowSlot ? " week-time-now" : "") +
        (tzIdx > 0 ? " week-time-label-secondary" : "")
      const m = (s & 1) * 30
      if (tzIdx === 0) {
        // Primary: show HH on :00, :30 on half
        cell.textContent = m === 0 ? String(Math.floor(s / 2)).padStart(2, "0") : ":30"
      } else {
        // Secondary: always show HH:MM so it's readable
        cell.textContent = m === 0
          ? `${String(tH).padStart(2,"0")}`
          : ":30"
      }
      grid.appendChild(cell)
    })

    weekDates.forEach(date => {
      const tz      = dayTzFor(date)
      const dayMid  = tzMidnight(date, tz)
      const instant = new Date(dayMid.getTime() + s * 1800000)
      const dateKey = date.toDateString()

      const isBestSlot = bestSlotPerDate[dateKey] === s
      const isNowCell  = date.getTime() === todayMidnight.getTime() && isNowSlot

      people.forEach(person => {
        const pTz = getEffectiveTzAtTime(person, instant)
        const { day: pDay, slot: pSlot } = getDayHourInZone(instant, pTz)
        const actId = person.schedule[pDay]?.[pSlot] ?? null
        const act   = activities.find(a => a.id === actId)
        const avail = act?.availability || "free"

        const locCls = act?.workLocation ? ` sched-wl-${act.workLocation}` : ""
        const cell = document.createElement("div")
        cell.className = `week-cell sched-${avail}${locCls}` +
          (isBestSlot ? " sched-best" : "") + (isNowCell ? " week-cell-now" : "")
        const locLabel = act?.workLocation === "remote" ? " 🏠" : act?.workLocation === "office" ? " 🏢" : ""
        cell.title = act ? `${person.name}: ${act.name}${locLabel}` : `${person.name}: free`
        if (act?.color) cell.style.background = `${act.color}66`

        function paint() {
          person.schedule[pDay][pSlot] = state.selectedActivityId
          setState({ people: [...state.people] })
        }
        cell._paint    = paint
        cell.onclick      = (e) => { e.preventDefault(); paint() }
        cell.onmousedown  = (e) => { e.preventDefault(); isDragging = true; paint() }
        cell.onmouseenter = () => { if (isDragging) paint() }
        cell.ontouchstart = (e) => { e.preventDefault(); isDragging = true; paint() }

        grid.appendChild(cell)
      })
    })
  }

  container.appendChild(grid)
}

// ── Main export ───────────────────────────────────────
export function renderTimeline(container, state) {
  container.innerHTML = ""

  if (!state.people.length) {
    const empty = document.createElement("div"); empty.className = "timeline-empty"
    const msg = document.createElement("p"); msg.textContent = "No people yet."
    empty.appendChild(msg)
    const btn = document.createElement("button"); btn.type = "button"
    btn.className = "add-city-btn"; btn.textContent = "+ Add person"; btn.onclick = openAddModal
    empty.appendChild(btn)
    container.appendChild(empty)
    return
  }

  if (state.viewMode === "week") renderWeekView(container, state)
  else renderDayView(container, state)
}
