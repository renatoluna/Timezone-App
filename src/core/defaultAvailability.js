export function createDefaultAvailability() {
  const arr = Array(24).fill("free")

  for (let i = 0; i < 24; i++) {
    if (i >= 21 || i < 7) {
      arr[i] = "sleep"
    } else if (i >= 9 && i < 17) {
      arr[i] = "work"
    }
  }

  return arr
}

export function createWeekendAvailability() {
  const arr = Array(24).fill("free")

  for (let i = 0; i < 24; i++) {
    if (i >= 22 || i < 7) {
      arr[i] = "sleep"
    }
  }

  return arr
}

export function createWeeklyAvailability() {
  return {
    0: createWeekendAvailability(),
    1: createDefaultAvailability(),
    2: createDefaultAvailability(),
    3: createDefaultAvailability(),
    4: createDefaultAvailability(),
    5: createDefaultAvailability(),
    6: createWeekendAvailability()
  }
}

export function normalizeWeeklyAvailability(input) {
  if (Array.isArray(input)) {
    const weekly = createWeeklyAvailability()
    Object.keys(weekly).forEach(day => {
      weekly[day] = [...input]
    })
    return weekly
  }

  const weekly = createWeeklyAvailability()

  if (!input || typeof input !== "object") {
    return weekly
  }

  Object.keys(weekly).forEach(day => {
    const source = input[day]

    const fallback = Number(day) === 0 || Number(day) === 6
      ? createWeekendAvailability()
      : createDefaultAvailability()

    weekly[day] = Array.isArray(source) && source.length === 24
      ? [...source]
      : fallback
  })

  return weekly
}