import { getTimeInZone, getOffsetLabel } from "../core/time.js"

export function renderTimezones(container, state) {
  container.innerHTML = ""

  state.timezones.forEach(tz => {
    const div = document.createElement("div")

    const time = getTimeInZone(state.baseTime, tz.tz)
    const offset = getOffsetLabel(state.timezones[0].tz, tz.tz)

    div.innerHTML = `
      <strong>${tz.name}</strong>
      <div>${time}</div>
      <small>${offset}</small>
    `

    container.appendChild(div)
  })
}