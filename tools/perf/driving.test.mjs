import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { createProgress, createRaceRecord, placeOf, readBestLap, saveBestLap } from '../../pages-build212/assets/race-record-b214.js'
import { matchStyle } from '../../pages-build212/assets/driver-match-b214.js'
import { createLineTracker, targetSpeeds } from '../../pages-build212/assets/racing-line-b214.js'
import { createRideHeight, fitRideSurface } from '../../pages-build212/assets/ride-height-b214.js'
import { createContactSolver, planTraffic } from '../../pages-build212/assets/traffic-b214.js'
import { sideVectors, smoothestOffsets } from './racing-line-path.mjs'

const circle = (radius, count) => Array.from({ length: count }, (_, i) => {
  const angle = 2 * Math.PI * i / count
  return [radius * Math.sin(angle), radius * Math.cos(angle), 0, 0, 0]
})
const lineOf = (points) => ({ points, scale: 1, speeds: targetSpeeds(points, 1) })
const car = (x, z, speed, heading = 0) => ({ pos: { x, y: 0, z }, speed, heading })

test('ride surface reports the true slope', () => {
  const fit = fitRideSurface({ center: 0, front: 0.42, rear: -0.42, left: 0.09, right: -0.09 })
  assert.ok(Math.abs(fit.pitchSlope - 0.1) < 1e-9)
  assert.ok(Math.abs(fit.rollSlope + 0.05) < 1e-9)
})

test('ride surface ignores a wall under one probe', () => {
  const fit = fitRideSurface({ center: 0, front: 3, rear: 0, left: 0, right: 0 })
  assert.equal(fit.pitchSlope, null)
  assert.equal(fit.height, 0)
})

test('ride height keeps up with a steady climb', () => {
  const ride = createRideHeight()
  ride.reset(0)
  let height = 0
  for (let i = 1; i <= 120; i += 1) height = ride.update(i * 0.1, 6, 1 / 60)
  assert.ok(Math.abs(height - 12) < 0.01)
})

test('ride height softens a small step', () => {
  const ride = createRideHeight()
  ride.reset(0)
  assert.ok(ride.update(0.04, 0, 1 / 60) < 0.01)
})

test('line asks for full speed on a wide curve and less in a tight one', () => {
  assert.ok(targetSpeeds(circle(600, 900), 1).every((v) => v > 82))
  assert.ok(targetSpeeds(circle(20, 60), 1).every((v) => v < 50))
})

test('line warns before the corner, not only in it', () => {
  const straight = Array.from({ length: 100 }, (_, i) => [0, i * 4, 0, 0, 0])
  const hairpin = Array.from({ length: 12 }, (_, i) => [15 - 15 * Math.cos(Math.PI * i / 12), 400 + 15 * Math.sin(Math.PI * i / 12), 0, 0, 0])
  const back = Array.from({ length: 100 }, (_, i) => [30, 400 - i * 4, 0, 0, 0])
  const speeds = targetSpeeds([...straight, ...hairpin, ...back], 1)
  assert.ok(speeds[96] < 60)
  assert.ok(speeds[96] < speeds[90])
  assert.ok(speeds[50] > 82)
})

test('smoothest path uses the inside of a corner', () => {
  const points = [
    ...Array.from({ length: 40 }, (_, i) => [0, i * 4]), ...Array.from({ length: 16 }, (_, i) => [40 - 40 * Math.cos(Math.PI * i / 16), 160 + 40 * Math.sin(Math.PI * i / 16)]),
    ...Array.from({ length: 40 }, (_, i) => [80, 160 - i * 4]), ...Array.from({ length: 16 }, (_, i) => [40 + 40 * Math.cos(Math.PI * i / 16), -40 * Math.sin(Math.PI * i / 16)])]
  const low = points.map(() => -5)
  const offsets = smoothestOffsets(points, sideVectors(points), low, points.map(() => 5), 2000)
  assert.ok(Math.abs(offsets[48]) > 4.5)
  assert.ok(offsets.every((v) => v >= -5 && v <= 5))
})

test('every track has a usable line', () => {
  const folder = new URL('../../pages-build212/assets/racing-lines/', import.meta.url)
  const files = readdirSync(folder)
  assert.equal(files.length, 8)
  for (const file of files) {
    const { points, scale } = JSON.parse(readFileSync(new URL(file, folder), 'utf8'))
    const speeds = targetSpeeds(points, scale)
    assert.ok(points.flat().every(Number.isFinite), file)
    assert.ok(speeds.filter((v) => v >= 82).length / speeds.length > 0.6, `${file} is green on the straights`)
    assert.ok(Math.min(...speeds) < 45, `${file} brakes for its slowest corner`)
  }
})

test('tracker measures the distance from the line', () => {
  const tracker = createLineTracker(lineOf(circle(200, 300)))
  assert.ok(Math.abs(Math.abs(tracker.locate(203, 0).offset) - 3) < 0.1)
})

test('running into the car ahead slows the player and speeds that car up', () => {
  const player = car(0, 0, 60)
  const other = car(0, 4, 40)
  const strength = createContactSolver().resolve(player, [other], 1 / 60, 1)
  assert.ok(strength > 0 && player.speed < 40 && other.speed > 40)
  assert.ok(other.pos.z - player.pos.z >= 4.59)
})

test('being hit from behind does not stop the player', () => {
  const player = car(0, 0, 40)
  createContactSolver().resolve(player, [car(0, -4, 60)], 1 / 60, 1)
  assert.ok(player.speed >= 38)
})

test('cars that do not touch are left alone', () => {
  const player = car(0, 0, 60)
  assert.equal(createContactSolver().resolve(player, [car(3, 0, 60), car(0, 9, 10)], 1 / 60, 1), 0)
  assert.equal(player.speed, 60)
})

test('a computer driver slows for a slower car and moves over', () => {
  const self = car(0, 0, 60)
  const plan = planTraffic(self, [self, car(0.2, 12, 30)], { size: 1, laneOffset: 0, passOffset: 0 })
  assert.ok(plan.speedCap < 45)
  assert.notEqual(plan.passGoal, 0)
})

test('place counts the cars ahead', () => assert.equal(placeOf(1, [1.2, 0.9, 1.01]), 3))

test('progress of a car behind the start line begins below zero', () => {
  const progress = createProgress(lineOf(circle(200, 300)))
  assert.ok(progress(-10, 199.7) < 0)
  assert.ok(progress(10, 199.7) > 0)
})

const drive = (speedRatio, miss, wallHits) => {
  const line = lineOf(circle(30, 48))
  const record = createRaceRecord(line)
  let seconds = 0
  line.points.forEach((p, i) => {
    const speed = line.speeds[i] * speedRatio
    const dt = 2 * Math.PI * 30 / 48 / speed
    seconds += dt
    if (i < wallHits) { record.hitWall() }
    record.update(dt, { x: p[0] * (1 + miss / 30), z: p[1] * (1 + miss / 30), speed, onRoad: true, throttle: 1, brake: 0, steer: 0 }, [])
  })
  return record.finish(seconds, 200)
}

test('a tidy lap scores higher than a messy one', () => {
  const tidy = drive(0.98, 0.2, 0).marks
  const messy = drive(0.6, 4, 1).marks
  for (const key of ['pace', 'clean', 'cornering', 'braking', 'racingLine']) assert.ok(tidy[key] > messy[key], key)
})

test('best lap is kept per track', () => {
  const data = new Map()
  const storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
  assert.equal(saveBestLap('spa', 90000, storage), true)
  assert.equal(saveBestLap('spa', 95000, storage), false)
  assert.equal(readBestLap('spa', storage), 90000)
  assert.equal(readBestLap('shanghai', storage), null)
})

test('driver match follows the way of driving', () => {
  const keys = ['pace', 'consistency', 'clean', 'cornering', 'braking', 'racingLine', 'attack', 'defense', 'risk', 'comeback', 'pressure', 'management']
  const marks = (list) => Object.fromEntries(keys.map((key, i) => [key, list[i]]))
  const best = (list) => ['VSTP', 'HMLT', 'ANTO'].sort((a, b) => matchStyle(marks(list), b) - matchStyle(marks(list), a))[0]
  assert.equal(best([97, 89, 87, 95, 79, 79, 59, 80, 49, 50, 74, 74]), 'VSTP')
  assert.equal(best([93, 90, 90, 94, 91, 87, 57, 80, 27, 50, 74, 74]), 'HMLT')
  assert.equal(best([75, 60, 20, 50, 45, 50, 60, 70, 80, 50, 60, 50]), 'ANTO')
})
