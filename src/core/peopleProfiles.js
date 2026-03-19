import { normalizeWeeklyAvailability } from "./defaultAvailability.js"

export const peopleProfiles = {
  me: {
    key: "me",
    label: "Me (traveling)",
    scores: { free: 3, work: -1, sleep: -8 },
    hardBlock: { work: false, sleep: true }
  },
  wife: {
    key: "wife",
    label: "Wife",
    scores: { free: 3, work: -8, sleep: -8 },
    hardBlock: { work: true, sleep: true }
  },
  kids: {
    key: "kids",
    label: "Kids",
    scores: { free: 3, work: -8, sleep: -8 },
    hardBlock: { work: true, sleep: true }
  },
  custom: {
    key: "custom",
    label: "Custom",
    scores: { free: 2, work: 0, sleep: -6 },
    hardBlock: { work: false, sleep: true }
  }
}

export function getProfile(profileKey) {
  return peopleProfiles[profileKey] || peopleProfiles.custom
}

export function createPerson({ name, city = "", tz, role, isLocal = false, availability }) {
  const profile = getProfile(role)

  return {
    name,
    city,
    tz,
    role: profile.key,
    roleLabel: profile.label,
    isLocal,
    availability: normalizeWeeklyAvailability(availability),
    scoring: {
      ...profile.scores
    },
    hardBlock: {
      ...profile.hardBlock
    }
  }
}
