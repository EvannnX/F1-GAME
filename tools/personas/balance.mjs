// Drives many invented laps by players of every kind and works out the handicaps that let each driver come up about as often.
// usage: node tools/personas/balance.mjs   (prints HANDICAP for personas-*.js and the share of each driver)
import { rateDriving } from '../../pages-build212/assets/race-record-b220.js'
import { PERSONAS, rankPersonas } from '../../pages-build212/assets/personas-b220.js'

const LAPS = 6000
const ROUNDS = 60

const FIELD = 5

let seed = 7
const random = () => {
  seed = (seed * 1664525 + 1013904223) % 2 ** 32
  return seed / 2 ** 32
}
const bell = () => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random())
const limit = (value, low, high) => Math.max(low, Math.min(high, value))
/** A whole number of events that happen `average` times per lap. */
const events = (average) => {
  const goal = random()
  let part = Math.exp(-average)
  let sum = part
  let count = 0
  while (goal > sum && count < 12) {
    count += 1
    part *= average / count
    sum += part
  }
  return count
}

/** One lap: `skill` and `wild` differ between players, the rest is chance. */
export function inventedMarks() {
  const skill = limit(0.8 * bell(), -2, 2)
  const wild = limit(0.8 * bell(), -2, 2)
  const place = limit(Math.round(3 - 1.1 * skill + 0.8 * bell()), 1, FIELD)
  const placesLost = events(0.4 + Math.max(0, 0.3 * wild))
  const offRoadPercent = Math.max(0, 3 - 2 * skill + 2.5 * wild + 2 * bell())
  const freeLoss = limit(0.14 - 0.05 * skill + 0.03 * bell(), 0, 0.6)
  return rateDriving({
    referenceSeconds: 100, lapSeconds: 100 * (1 + limit(0.11 - 0.06 * skill + 0.03 * bell(), -0.05, 0.6)),
    place, startPlace: FIELD, placesLost, placesGained: FIELD - place + placesLost,
    wallHits: events(Math.exp(-0.5 - 0.4 * skill + 0.7 * wild)), carHits: events(Math.exp(-0.3 + 0.5 * wild)),
    offRoadPercent, offRoadTrips: events(offRoadPercent / 3),
    sectorSpread: limit(0.08 + 0.02 * wild - 0.015 * skill + 0.02 * bell(), 0.01, 0.5),
    lineMiss: limit(1.4 - 0.25 * skill + 0.25 * wild + 0.4 * bell(), 0.2, 6),
    cornerPace: limit(0.84 + 0.06 * skill + 0.03 * wild + 0.04 * bell(), 0.3, 1),
    brakeError: limit(0.2 - 0.04 * skill + 0.03 * wild + 0.05 * bell(), 0.03, 0.6),
    fullThrottlePercent: limit(62 + 6 * skill + 6 * wild + 7 * bell(), 10, 98),
    overSpeedPercent: limit(9 + 2 * skill + 5 * wild + 4 * bell(), 0, 60),
    steerRoughness: limit(0.4 + 0.12 * wild + 0.15 * bell(), 0.05, 2),
    freeLoss, closeLoss: freeLoss + 0.04 * bell(),
  })
}

export function shares(laps, handicap) {
  const count = Object.fromEntries(PERSONAS.map(({ code }) => [code, 0]))
  for (const marks of laps) count[rankPersonas(marks, handicap)[0].persona.code] += 1 / laps.length
  return count
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const laps = Array.from({ length: LAPS }, inventedMarks)
  let handicap = {}
  for (let round = 0; round < ROUNDS; round += 1) {
    const share = shares(laps, handicap)
    const pull = 0.12 * (1 - round / ROUNDS) + 0.02
    handicap = Object.fromEntries(PERSONAS.map(({ code }) => [code, (handicap[code] ?? 0) + pull * Math.log((share[code] + 0.004) * PERSONAS.length)]))
  }
  const middle = Object.values(handicap).reduce((a, b) => a + b) / PERSONAS.length
  const rounded = Object.fromEntries(Object.entries(handicap).map(([code, value]) => [code, Math.round((value - middle) * 100) / 100]))
  console.log('const HANDICAP =', JSON.stringify(rounded).replace(/"/g, '').replace(/([:,])/g, '$1 '))
  console.log(Object.entries(shares(Array.from({ length: LAPS }, inventedMarks), rounded)).map(([code, share]) => `${code} ${(100 * share).toFixed(1)}%`).join('  '))
}
