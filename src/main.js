import "./style.css"

import { state, setState, subscribe } from "./state/store.js"
import { renderTimeline } from "./ui/timeline.js"
import { initTimezonePicker } from "./ui/timezonePicker.js"
import { getDisplayCityNames } from "./core/cities.js"
import { getScores, getScoresForDay } from "./core/scoring.js"
import { getDayHourInZone } from "./core/time.js"
import { getAvailability } from "./core/availability.js"
import { WEEK_DAYS, getDayLabel, getLocalDayStart } from "./core/week.js"

async function resetPwaCacheIfRequested() {
  const params = new URLSearchParams(window.location.search)

  if (params.get("reset-sw") !== "1") {
    return
  }

  if ("serviceWorker" in navigator) {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map(registration => registration.unregister()))
  }

  if ("caches" in window) {
    const keys = await caches.keys()
    await Promise.all(keys.map(key => caches.delete(key)))
  }

  params.delete("reset-sw")
  const nextQuery = params.toString()
  const nextUrl = `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ""}`

  window.location.replace(nextUrl)
}

await resetPwaCacheIfRequested()

const root = document.querySelector("#app")

root.innerHTML = `
<main class="app-shell">
  <header class="app-hero">
    <h1 class="app-title">People Call Planner</h1>
    <p class="app-subtitle">
      Model each person independently, then find call windows that respect sleep, school and work constraints.
    </p>
  </header>

  <section class="control-bar">
    <div id="best-time" class="best-time"></div>

    <div class="week-picker" id="week-picker" role="group" aria-label="Week day"></div>

    <div class="mode-picker" role="group" aria-label="Availability mode">
      <button class="mode-btn mode-free" data-mode="free" type="button">Free</button>
      <button class="mode-btn mode-work" data-mode="work" type="button">Work</button>
      <button class="mode-btn mode-sleep" data-mode="sleep" type="button">Sleep</button>
    </div>

    <div class="add-city-row">
      <label class="sr-only" for="person-name">Person name</label>
      <input
        class="city-input"
        id="person-name"
        name="person-name"
        placeholder="Person name (e.g. Renato)"
        autocomplete="off"
        spellcheck="false"
      />

      <label class="sr-only" for="tz-input">City</label>
      <input
        class="city-input"
        list="cities"
        id="tz-input"
        name="timezone-city"
        placeholder="City (e.g. Las Vegas)"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
        spellcheck="false"
        data-1p-ignore="true"
        data-lpignore="true"
      />
      <datalist id="cities"></datalist>
      <button class="add-city-btn" id="add-tz" type="button">Add person</button>
      <button class="share-btn" id="share-plan" type="button">Share plan</button>
    </div>
  </section>

  <section class="timeline-wrap">
    <p class="timeline-help">Weekly agenda mode: columns are your browser timezone (00..23), and each person is shifted relative to that base.</p>
    <div id="timeline" class="timeline"></div>
  </section>

  <section class="week-overview-wrap">
    <h2 class="week-overview-title">Weekly Plan</h2>
    <div id="week-overview" class="week-overview-grid"></div>
  </section>
</main>
`

const container = document.querySelector("#timeline")
const best = document.querySelector("#best-time")
const datalist = document.querySelector("#cities")
const weekPicker = document.querySelector("#week-picker")
const weekOverview = document.querySelector("#week-overview")
const shareButton = document.querySelector("#share-plan")

const modeButtons = [...document.querySelectorAll("[data-mode]")]
const dayButtons = []

getDisplayCityNames().forEach(c => {
  const o = document.createElement("option")
  o.value = c
  datalist.appendChild(o)
})

WEEK_DAYS.forEach(day => {
  const button = document.createElement("button")
  button.type = "button"
  button.className = "day-btn"
  button.textContent = day.label
  button.onclick = () => {
    setState({ selectedDay: day.index })
  }

  weekPicker.appendChild(button)
  dayButtons.push({ index: day.index, button })
})

modeButtons.forEach(btn => {
  btn.onclick = () => {
    setState({ selectedMode: btn.dataset.mode })
  }
})

initTimezonePicker()

function buildWeeklyShareText(currentState) {
  const header = "Weekly family call plan"

  const peopleLine = currentState.people.length
    ? `People: ${currentState.people.map(person => `${person.name} (${person.city || person.tz})`).join(", ")}`
    : "People: none"

  const dayLines = WEEK_DAYS.map(day => {
    const dayScores = getScoresForDay(currentState, day.index)

    if (!dayScores.hasAllowedHour) {
      return `${day.label}: no available slot`
    }

    const bestHour = dayScores.indexOf(Math.max(...dayScores))
    return `${day.label}: ${String(bestHour).padStart(2, "0")}:00`
  })

  return [header, peopleLine, "", ...dayLines].join("\n")
}

shareButton.onclick = async () => {
  const text = buildWeeklyShareText(state)

  if (navigator.share) {
    try {
      await navigator.share({
        title: "Weekly family call plan",
        text
      })
      return
    } catch {
      // If share is canceled or fails, fallback to clipboard.
    }
  }

  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    alert("Plan copied to clipboard")
    return
  }

  alert(text)
}

function render(s) {
  renderTimeline(container, s)

  dayButtons.forEach(({ index, button }) => {
    button.classList.toggle("is-active", index === s.selectedDay)
  })

  modeButtons.forEach(button => {
    const isActive = button.dataset.mode === s.selectedMode
    button.classList.toggle("is-active", isActive)
  })

  if (s.people.length) {
    const scoreResult = getScores(s)
    const scores = Array.isArray(scoreResult) ? scoreResult : scoreResult.scores
    const hasAllowedHour = Array.isArray(scoreResult)
      ? (scoreResult.hasAllowedHour ?? true)
      : (scoreResult.hasAllowedHour ?? true)

    if (!scores?.length || !hasAllowedHour) {
      best.innerHTML = `
        <div class="best-time-title">No call window available with current rules.</div>
        <div>Try marking some slots as free or disable strict work-hour blocking.</div>
      `
      return
    }

    const bestHour = scores.indexOf(Math.max(...scores))
    const selectedDay = s.selectedDay ?? s.baseTime.getDay()
    const dayStart = getLocalDayStart(s.baseTime, selectedDay)

    const breakdown = { free: 0, work: 0, sleep: 0 }

    s.people.forEach(person => {
      const instant = new Date(dayStart.getTime() + bestHour * 60 * 60 * 1000)

      const { day, hour } = getDayHourInZone(instant, person.tz)
      const a = getAvailability(hour, person.availability, day)

      breakdown[a]++
    })

    const quality =
      breakdown.sleep > 0 ? "Not ideal" :
      breakdown.work > 0 ? "Acceptable" :
      "Great"

    const qualityClass =
      breakdown.sleep > 0 ? "danger" :
      breakdown.work > 0 ? "warn" :
      "good"

    best.innerHTML = `
      <div class="best-time-title">Best call hour: ${getDayLabel(selectedDay)} ${String(bestHour).padStart(2, "0")}:00</div>
      <div>
        <span class="quality-pill ${qualityClass}">${quality}</span>
        ${breakdown.free} free • ${breakdown.work} working • ${breakdown.sleep} sleeping
      </div>
    `

    weekOverview.innerHTML = ""

    WEEK_DAYS.forEach(day => {
      const dayScores = getScoresForDay(s, day.index)
      const hasDayWindow = dayScores.hasAllowedHour
      const dayBestHour = hasDayWindow ? dayScores.indexOf(Math.max(...dayScores)) : null

      const card = document.createElement("button")
      card.type = "button"
      card.className = "week-card"
      if (day.index === selectedDay) {
        card.classList.add("is-active")
      }

      if (!hasDayWindow) {
        card.innerHTML = `
          <div class="week-card-day">${day.label}</div>
          <div class="week-card-hour">No slot</div>
          <div class="week-card-note">Blocked by rules</div>
        `
      } else {
        card.innerHTML = `
          <div class="week-card-day">${day.label}</div>
          <div class="week-card-hour">${String(dayBestHour).padStart(2, "0")}:00</div>
          <div class="week-card-note">Best call time</div>
        `
      }

      card.onclick = () => {
        setState({ selectedDay: day.index })
      }

      weekOverview.appendChild(card)
    })
  } else {
    best.innerHTML = '<div class="best-time-title">Add people to calculate the best call slot.</div>'
    weekOverview.innerHTML = ""
  }
}

subscribe(render)
render(state)