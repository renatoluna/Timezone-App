import { state, setState } from "../state/store.js"
import { getTimezoneFromCity } from "../core/cities.js"
import { createWeeklyAvailability } from "../core/defaultAvailability.js"
import { createPerson } from "../core/peopleProfiles.js"

const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

export function initTimezonePicker() {
  const cityInput = document.querySelector("#tz-input")
  const nameInput = document.querySelector("#person-name")
  const button = document.querySelector("#add-tz")

  if (!cityInput || !nameInput || !button) {
    return
  }

  function addPerson() {
    const city = cityInput.value.trim()
    const name = nameInput.value.trim()

    if (!city || !name) {
      return
    }

    const tz = getTimezoneFromCity(city)

    if (!tz) {
      alert("City not found")
      return
    }

    const alreadyAdded = state.people.some(
      item => item.name.toLowerCase() === name.toLowerCase() && item.tz === tz
    )

    if (alreadyAdded) {
      cityInput.value = ""
      return
    }

    const newPerson = createPerson({
      name,
      city,
      tz,
      role: "custom",
      isLocal: tz === browserTimeZone,
      availability: createWeeklyAvailability()
    })

    setState({
      people: [...state.people, newPerson]
    })

    cityInput.value = ""
    nameInput.value = ""
  }

  button.onclick = addPerson

  cityInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      addPerson()
    }
  })

  nameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      addPerson()
    }
  })
}