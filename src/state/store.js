import { createWeeklyAvailability } from "../core/defaultAvailability.js"
import { createPerson } from "../core/peopleProfiles.js"
import { getTimezoneFromCity } from "../core/cities.js"

const browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone

function createDefaultPerson({ name, city, role, isLocal = false }) {
  const tz = getTimezoneFromCity(city)

  return createPerson({
    name,
    city,
    tz,
    role,
    isLocal: isLocal || tz === browserTimeZone,
    availability: createWeeklyAvailability()
  })
}

const defaultFamily = [
  createDefaultPerson({
    name: "Renato",
    city: "Las Vegas",
    role: "me"
  }),
  createDefaultPerson({
    name: "Patricia",
    city: "Paulínia",
    role: "wife"
  }),
  createDefaultPerson({
    name: "Meninos",
    city: "Paulínia",
    role: "kids"
  })
]

export const state = {
  baseTime: new Date(),
  selectedDay: new Date().getDay(),
  selectedMode: "free",
  people: [...defaultFamily]
}

const listeners = []

export function setState(patch) {
  Object.assign(state, patch)
  listeners.forEach(l => l(state))
}

export function subscribe(fn) {
  listeners.push(fn)
}