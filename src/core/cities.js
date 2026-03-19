export const cityToTimezone = {
  // 🇧🇷 Brazil
  "São Paulo": "America/Sao_Paulo",
  "Paulínia": "America/Sao_Paulo",
  "Rio de Janeiro": "America/Sao_Paulo",
  "Brasília": "America/Sao_Paulo",
  "Campinas": "America/Sao_Paulo",
  "Belo Horizonte": "America/Sao_Paulo",
  "Salvador": "America/Bahia",
  "Fortaleza": "America/Fortaleza",
  "Manaus": "America/Manaus",
  "Belém": "America/Belem",

  // 🌎 Latin America
  "Buenos Aires": "America/Argentina/Buenos_Aires",
  "Córdoba": "America/Argentina/Cordoba",
  "Santiago": "America/Santiago",
  "Bogotá": "America/Bogota",
  "Medellín": "America/Bogota",
  "Lima": "America/Lima",
  "Quito": "America/Guayaquil",
  "Guayaquil": "America/Guayaquil",
  "La Paz": "America/La_Paz",
  "Santa Cruz": "America/La_Paz",
  "Asunción": "America/Asuncion",
  "Montevidéu": "America/Montevideo",
  "Caracas": "America/Caracas",
  "Cidade do México": "America/Mexico_City",
  "Guadalajara": "America/Mexico_City",
  "Monterrey": "America/Monterrey",
  "Tijuana": "America/Tijuana",
  "Havana": "America/Havana",
  "Cidade do Panamá": "America/Panama",
  "San José": "America/Costa_Rica",
  "Manágua": "America/Managua",
  "Tegucigalpa": "America/Tegucigalpa",
  "San Salvador": "America/El_Salvador",
  "Cidade da Guatemala": "America/Guatemala",
  "Santo Domingo": "America/Santo_Domingo",
  "San Juan": "America/Puerto_Rico",

  // 🇺🇸 USA
  "New York": "America/New_York",
  "Los Angeles": "America/Los_Angeles",
  "San Francisco": "America/Los_Angeles",
  "Las Vegas": "America/Los_Angeles",
  "Miami": "America/New_York",
  "Chicago": "America/Chicago",
  "Denver": "America/Denver",
  "Seattle": "America/Los_Angeles",
  "Boston": "America/New_York",

  // 🇪🇺 Europe
  "Londres": "Europe/London",
  "Paris": "Europe/Paris",
  "Berlim": "Europe/Berlin",
  "Madri": "Europe/Madrid",
  "Lisboa": "Europe/Lisbon",
  "Roma": "Europe/Rome",
  "Amsterdã": "Europe/Amsterdam",

  // 🌏 Asia
  "Tóquio": "Asia/Tokyo",
  "Singapura": "Asia/Singapore",
  "Dubai": "Asia/Dubai",
  "Bangkok": "Asia/Bangkok",
  "Hong Kong": "Asia/Hong_Kong",

  // 🌊 Oceania
  "Sydney": "Australia/Sydney",
  "Auckland": "Pacific/Auckland"
}

export function normalizeCityName(value) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
}

const normalizedCityToTimezone = Object.fromEntries(
  Object.entries(cityToTimezone).map(([city, tz]) => [normalizeCityName(city), tz])
)

export function getTimezoneFromCity(cityInput) {
  return normalizedCityToTimezone[normalizeCityName(cityInput)]
}

export function getDisplayCityNames() {
  return Object.keys(cityToTimezone)
    .sort((a, b) => a.localeCompare(b, "pt-BR"))
    .map(city => city.toLocaleUpperCase("pt-BR"))
}