// Measures one race: place, contacts, how the car was driven. The driver match and the result page read from here.

import { createLineTracker } from './racing-line-b220.js'

const TOP_SPEED = 82
const NEAR_CAR_M = 40
const HIT_GAP_S = 0.8
const CAR_HIT_GAP_S = 2
const PLACE_HOLD_S = 1.5
const START_PHASE_S = 10
const SECTORS = 10

const clamp = (value, low = 0, high = 100) => Math.max(low, Math.min(high, value))
const mean = (list, fallback = 0) => (list.length ? list.reduce((sum, v) => sum + v, 0) / list.length : fallback)
const spread = (list) => { const m = mean(list); return Math.sqrt(mean(list.map((v) => (v - m) ** 2))) }

/** Time the line itself allows for each sector (s). */
export function referenceSectors({ points, speeds, scale }) {
  const sectors = new Array(SECTORS).fill(0)
  points.forEach((p, i) => {
    const next = points[(i + 1) % points.length]
    const length = Math.hypot(next[0] - p[0], next[1] - p[1]) / scale
    sectors[Math.floor(i / points.length * SECTORS)] += length / Math.min(TOP_SPEED, speeds[i])
  })
  return sectors
}

/** Laps done since the grid, as one growing number. Works for a car that starts just before the line. */
export function createProgress(line) {
  const tracker = createLineTracker(line)
  let last = null
  let total = 0
  return (x, z) => {
    const { progress } = tracker.locate(x, z)
    if (last === null) total = progress > 0.5 ? progress - 1 : progress
    else {
      const moved = progress - last
      total += moved > 0.5 ? moved - 1 : moved < -0.5 ? moved + 1 : moved
    }
    last = progress
    return total
  }
}

export const placeOf = (own, others) => 1 + others.filter((value) => value > own).length

/** Twelve marks from 0 to 100, from what was measured. */
export function rateDriving(m) {
  const slower = m.lapSeconds / Math.max(1, m.referenceSeconds) - 1
  return Object.fromEntries(Object.entries({
    pace: 100 - 160 * slower,
    consistency: 98 - 170 * m.sectorSpread - 2 * m.wallHits,
    clean: 100 - 9 * m.wallHits - 7 * m.carHits - 1.6 * m.offRoadPercent - 3 * m.offRoadTrips,
    cornering: 100 * m.cornerPace - 1.2 * m.offRoadPercent,
    braking: 100 - 130 * m.brakeError,
    racingLine: 100 - 17 * m.lineMiss,
    attack: 40 + 11 * m.placesGained + 0.45 * (m.fullThrottlePercent - 50) + 2 * m.carHits,
    defense: 72 - 14 * m.placesLost - 2 * m.carHits + 8 * (m.place === 1 ? 1 : 0),
    risk: 25 + 1.6 * m.overSpeedPercent + 1.2 * m.offRoadPercent + 5 * m.wallHits + 5 * m.carHits,
    comeback: 50 + 11 * (m.startPlace - m.place),
    pressure: 74 + (m.closeLoss === null ? 0 : 160 * (m.freeLoss - m.closeLoss)) - 6 * m.carHits,
    management: 96 - 0.9 * m.overSpeedPercent - 30 * m.steerRoughness - 3 * m.wallHits,
  }).map(([key, value]) => [key, Math.round(clamp(Number.isFinite(value) ? value : 50))]))
}

export function createRaceRecord(line) {
  const reference = referenceSectors(line)
  let s = null
  const reset = () => {
    s = {
      tracker: createLineTracker(line), own: createProgress(line), others: [], seconds: 0, offRoad: 0, offRoadTrips: 0,
      wasOnRoad: true, wallHits: 0, carHits: 0, lastWallHit: -Infinity, lastCarHit: -Infinity, heldPlace: null, heldSince: 0, miss: 0, missTime: 0, corner: 0, cornerTime: 0,
      brakeError: 0, brakeTime: 0, fullThrottle: 0, overSpeed: 0, steer: 0, steerMoves: 0, sectors: new Array(SECTORS).fill(0),
      close: 0, closeLoss: 0, free: 0, freeLoss: 0, place: null, startPlace: null, gained: 0, lost: 0, fieldSize: 1,
    }
  }
  reset()

  const updatePlace = (player, others) => {
    if (s.others.length !== others.length) s.others = others.map(() => createProgress(line))
    const own = s.own(player.x, player.z)
    const place = placeOf(own, others.map((car, i) => s.others[i](car.pos.x, car.pos.z)))
    if (s.place === null) { s.startPlace = place; s.heldPlace = place }
    if (place !== s.place) s.heldSince = s.seconds
    s.place = place
    // Two cars side by side swap places many times: only a place that is kept counts.
    if (place !== s.heldPlace && s.seconds - s.heldSince > PLACE_HOLD_S) {
      if (place < s.heldPlace) s.gained += s.heldPlace - place
      else s.lost += place - s.heldPlace
      s.heldPlace = place
    }
    s.fieldSize = others.length + 1
  }

  return {
    reset,
    hitWall() {
      if (s.seconds - s.lastWallHit < HIT_GAP_S) return
      s.wallHits += 1
      s.lastWallHit = s.seconds
    },
    hitCar() {
      if (s.seconds - s.lastCarHit < CAR_HIT_GAP_S) return
      s.carHits += 1
      s.lastCarHit = s.seconds
    },
    update(dt, { x, z, speed, onRoad, throttle, brake, steer }, others) {
      s.seconds += dt
      updatePlace({ x, z }, others)
      const { progress, offset, targetSpeed } = s.tracker.locate(x, z)
      s.sectors[Math.min(SECTORS - 1, Math.floor(progress * SECTORS))] += dt
      const limit = Math.min(TOP_SPEED, targetSpeed)
      const loss = clamp(1 - speed / limit, 0, 1) * dt
      const isClose = others.some((car) => Math.hypot(car.pos.x - x, car.pos.z - z) < NEAR_CAR_M * line.scale)
      if (s.seconds > START_PHASE_S) {
        if (isClose) { s.close += dt; s.closeLoss += loss } else { s.free += dt; s.freeLoss += loss }
      }
      if (!onRoad) { s.offRoad += dt; if (s.wasOnRoad) s.offRoadTrips += 1 }
      s.wasOnRoad = onRoad
      s.miss += Math.min(8, Math.abs(offset)) * dt
      s.missTime += dt
      if (targetSpeed < TOP_SPEED * 0.97) {
        s.corner += Math.min(1, speed / limit) * dt
        s.cornerTime += dt
        s.brakeError += Math.min(1, Math.abs(speed / limit - 1)) * dt
        s.brakeTime += dt
      }
      if (speed > targetSpeed * 1.08) s.overSpeed += dt
      if (throttle > 0.9 && brake < 0.05) s.fullThrottle += dt
      s.steerMoves += Math.abs(steer - s.steer)
      s.steer = steer
    },
    get place() { return s.place },
    get fieldSize() { return s.fieldSize },
    finish(lapSeconds, topSpeedKmh) {
      const time = Math.max(0.1, s.seconds)
      const ratios = s.sectors.map((v, i) => v / Math.max(0.1, reference[i]))
      const typical = mean(ratios, 1)
      const measured = {
        lapSeconds, referenceSeconds: reference.reduce((sum, v) => sum + v, 0), topSpeedKmh,
        place: s.place ?? 1, startPlace: s.startPlace ?? s.place ?? 1, fieldSize: s.fieldSize, placesGained: s.gained, placesLost: s.lost,
        wallHits: s.wallHits, carHits: s.carHits, offRoadPercent: 100 * s.offRoad / time, offRoadTrips: s.offRoadTrips,
        sectorSpread: spread(ratios.map((v) => v / typical)), lineMiss: s.miss / Math.max(0.1, s.missTime),
        cornerPace: s.cornerTime ? s.corner / s.cornerTime : 0.7, brakeError: s.brakeTime ? s.brakeError / s.brakeTime : 0.4,
        fullThrottlePercent: 100 * s.fullThrottle / time, overSpeedPercent: 100 * s.overSpeed / time,
        steerRoughness: s.steerMoves / time, closeLoss: s.close > 1 ? s.closeLoss / s.close : null,
        freeLoss: s.freeLoss / Math.max(0.1, s.free),
      }
      return { measured, marks: rateDriving(measured) }
    },
  }
}

/* ---------- best laps ---------- */

const bestLapKey = (track) => `f1s_best_lap_${track}`

export function readBestLap(track, storage = globalThis.localStorage) {
  try {
    const value = Number(storage.getItem(bestLapKey(track)))
    return Number.isFinite(value) && value > 0 ? value : null
  } catch { return null }
}

/** Keeps the lap when it is the fastest on this track. */
export function saveBestLap(track, lapMs, storage = globalThis.localStorage) {
  const best = readBestLap(track, storage)
  if (!(lapMs > 0) || (best !== null && best <= lapMs)) return false
  try {
    storage.setItem(bestLapKey(track), String(Math.round(lapMs)))
    return true
  } catch (error) {
    console.warn('[F1S] best lap not saved:', error)
    return false
  }
}
