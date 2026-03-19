import { getDayHourInZone } from "../core/time.js"
import { setState } from "../state/store.js"
import { normalizeWeeklyAvailability } from "../core/defaultAvailability.js"
import { getScores } from "../core/scoring.js"
import { getLocalDayStart } from "../core/week.js"

let isDragging = false

window.addEventListener("mouseup", () => {
  isDragging = false
})

export function renderTimeline(container, state) {
  container.innerHTML = ""

  const scoreResult = getScores(state)
  const scores = Array.isArray(scoreResult) ? scoreResult : scoreResult.scores

  if (!scores?.length) {
    return
  }

  const bestHour = scores.indexOf(Math.max(...scores))
  const selectedDay = state.selectedDay ?? state.baseTime.getDay()
  const dayStart = getLocalDayStart(state.baseTime, selectedDay)

  const ordered = [
    ...state.people.filter(person => person.isLocal),
    ...state.people.filter(person => !person.isLocal)
  ]

  const table = document.createElement("div")
  table.className = "timeline-table"

  const headRow = document.createElement("div")
  headRow.className = "timeline-head-row"

  const headLabel = document.createElement("div")
  headLabel.className = "timeline-head-label"
  headLabel.textContent = "People"
  headRow.appendChild(headLabel)

  for (let i = 0; i < 24; i++) {
    const hourHead = document.createElement("div")
    hourHead.className = "timeline-head-hour"
    hourHead.textContent = String(i).padStart(2, "0")
    headRow.appendChild(hourHead)
  }

  table.appendChild(headRow)

  ordered.forEach(person => {
    person.availability = normalizeWeeklyAvailability(person.availability)

    const row = document.createElement("article")
    row.className = "timeline-grid-row"

    const label = document.createElement("div")
    label.className = "tz-label"

    const name = document.createElement("div")
    name.className = "tz-name"
    name.textContent = person.name

    const zone = document.createElement("div")
    zone.className = "tz-zone"
    zone.textContent = person.city || person.tz

    label.appendChild(name)
    label.appendChild(zone)

    if (!person.isLocal) {
      const removeButton = document.createElement("button")
      removeButton.type = "button"
      removeButton.textContent = "✕"
      removeButton.title = `Remove ${person.name}`
      removeButton.className = "remove-city"

      removeButton.onclick = (event) => {
        event.preventDefault()
        event.stopPropagation()

        setState({
          people: state.people.filter(item => item !== person)
        })
      }

      label.appendChild(removeButton)
    }

    row.appendChild(label)

    for (let i = 0; i < 24; i++) {
      const box = document.createElement("div")
      const instant = new Date(dayStart.getTime() + i * 60 * 60 * 1000)
      const { day: dayInCity, hour: hourInCity } = getDayHourInZone(instant, person.tz)
      const day = dayInCity
      const hour = hourInCity

      function getCurrent() {
        return person.availability[day]?.[hour] || "free"
      }

      function applyStyle(val) {
        box.className = "hour-box"

        if (val === "sleep") {
          box.classList.add("hour-sleep")
        } else if (val === "work") {
          box.classList.add("hour-work")
        } else {
          box.classList.add("hour-free")
        }
      }

      function paint() {
        person.availability[day][hour] = state.selectedMode
        setState({ people: [...state.people] })
      }

      box.textContent = String(hour).padStart(2, "0")
      box.className = "hour-box"

      applyStyle(getCurrent())

      box.onclick = (e) => {
        e.preventDefault()
        paint()
      }

      box.onmousedown = (e) => {
        e.preventDefault()
        isDragging = true
        paint()
      }

      box.onmouseenter = () => {
        if (isDragging) paint()
      }

      // ✅ highlight recommendation
      if (i === bestHour) {
        box.classList.add("hour-best")
      }

      row.appendChild(box)
    }

    table.appendChild(row)
  })

  container.appendChild(table)
}