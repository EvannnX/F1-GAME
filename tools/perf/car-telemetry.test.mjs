// node --test tools/perf/car-telemetry.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCarTelemetry } from '../../pages-build212/assets/car-telemetry-b213.js'
import { createWheelDisplay, SHIFT_LIGHT_COLORS } from '../../pages-build212/assets/wheel-display-b213.js'

const DT = 1 / 60, KMH = 3.6
const CRUISE = 120 / KMH, TOP = 82, BOOST_TOP = 98

// Same longitudinal physics as the player car in index-b213.js (flat road).
const stepSpeed = (v, { throttle = 0, brake = 0, manual = true, boost = 0 }, dt) => {
  let next = v + (48 * throttle + 30 * boost - 72 * brake) * dt
  next -= 0.42 * next * dt
  if (!manual && brake < 0.05 && next < CRUISE) next = Math.min(CRUISE, next + 24 * dt)
  if (!manual && next > CRUISE) next = Math.max(CRUISE, next - 18 * dt)
  return Math.min(boost ? BOOST_TOP : TOP, Math.max(0, next))
}

const drive = (car, startKmh, seconds, controls, dt = DT) => {
  const samples = []
  let v = startKmh / KMH
  for (let t = 0; t < seconds; t += dt) {
    v = stepSpeed(v, controls, dt)
    samples.push({ ...car.update(dt, { speedKmh: v * KMH, throttle: controls.throttle ?? 0, brake: controls.brake ?? 0 }) })
  }
  return samples
}

const hold = (car, speedKmh, seconds, throttle, brake = 0) => {
  const samples = []
  for (let t = 0; t < seconds; t += DT) samples.push({ ...car.update(DT, { speedKmh, throttle, brake }) })
  return samples
}
const countChanges = (samples, key) => samples.slice(1).filter((s, i) => s[key] !== samples[i][key]).length
const assertInRange = (s) => {
  assert.ok(Object.values(s).every((v) => typeof v === 'boolean' || Number.isFinite(v)), JSON.stringify(s))
  assert.ok(s.rpm >= 4000 && s.rpm <= 12500, `rpm ${s.rpm}`)
  assert.ok(Number.isInteger(s.gear) && s.gear >= 0 && s.gear <= 8, `gear ${s.gear}`)
  assert.ok(Number.isInteger(s.shiftLights) && s.shiftLights >= 0 && s.shiftLights <= 15)
  assert.ok(s.charge >= 0 && s.charge <= 1, `charge ${s.charge}`)
  assert.ok(!(s.isHarvesting && s.isDeploying))
}

test('stands in neutral at idle with no lights', () => {
  const s = hold(createCarTelemetry(), 0, 1, 0, 1).at(-1)
  assert.equal(s.gear, 0)
  assert.equal(s.shiftLights, 0)
  assert.equal(s.isHarvesting, false)
  assert.ok(s.rpm >= 4000 && s.rpm < 5000)
})

test('gear never hunts at any constant speed or throttle', () => {
  for (let kmh = 0; kmh <= 330; kmh += 1) {
    for (const throttle of [0, 0.3, 1]) {
      const car = createCarTelemetry()
      hold(car, kmh, 2, throttle)
      const settled = hold(car, kmh, 3, throttle)
      assert.equal(countChanges(settled, 'gear'), 0, `${kmh} km/h at throttle ${throttle}`)
    }
  }
})

test('gear does not hunt when the speed wobbles by 1 km/h', () => {
  for (let kmh = 20; kmh <= 330; kmh += 1) {
    const car = createCarTelemetry()
    hold(car, kmh, 2, 1)
    const gears = []
    for (let i = 0; i < 240; i++) gears.push({ ...car.update(DT, { speedKmh: kmh + Math.sin(i / 3), throttle: 1, brake: 0 }) })
    assert.ok(countChanges(gears, 'gear') <= 1, `${kmh}`)
  }
})

test('a full-throttle pull goes up through every gear once, with the lights filling', () => {
  for (const dt of [1 / 120, 1 / 60, 1 / 30]) {
    const pull = drive(createCarTelemetry(), 0, 5, { throttle: 1 }, dt)
    pull.forEach(assertInRange)
    const gears = pull.map((s) => s.gear)
    assert.ok(gears.every((g, i) => i === 0 || (g >= gears[i - 1] && g - gears[i - 1] <= 1)))
    assert.deepEqual([...new Set(gears.filter(Boolean))], [1, 2, 3, 4, 5, 6, 7, 8])
    assert.ok(pull.some((s) => s.isShiftFlash))
    assert.ok(Math.max(...pull.map((s) => s.shiftLights)) === 15)
  }
})

test('revs drop on an upshift and rise on a downshift', () => {
  const car = createCarTelemetry()
  const pull = drive(car, 0, 5, { throttle: 1 })
  const up = pull.findIndex((s, i) => i > 0 && s.gear === 5 && pull[i - 1].gear === 4)
  assert.ok(Math.min(...pull.slice(up, up + 6).map((s) => s.rpm)) < pull[up - 1].rpm - 1000)
  const stop = drive(car, pull.at(-1).speedKmh, 1.2, { brake: 1 })
  const down = stop.findIndex((s, i) => i > 0 && s.gear < stop[i - 1].gear)
  assert.ok(Math.max(...stop.slice(down, down + 5).map((s) => s.rpm)) > stop[down].rpm + 200)
  stop.forEach(assertInRange)
})

test('braking steps down through the gears to neutral', () => {
  const car = createCarTelemetry()
  drive(car, 0, 5, { throttle: 1 })
  const stop = drive(car, 295, 3, { brake: 1 })
  const gears = stop.map((s) => s.gear)
  assert.ok(gears.every((g, i) => i === 0 || (g <= gears[i - 1] && gears[i - 1] - g <= 1)))
  assert.equal(gears.at(-1), 0)
})

test('revs stay legal at the boosted top speed', () => {
  const car = createCarTelemetry()
  drive(car, 0, 8, { throttle: 1, boost: 1 }).forEach(assertInRange)
  const s = hold(car, BOOST_TOP * KMH, 1, 1).at(-1)
  assert.equal(s.gear, 8)
  assertInRange(s)
})

test('harvests while braking, not while standing on the brake', () => {
  const car = createCarTelemetry()
  drive(car, 0, 4, { throttle: 1 })
  assert.ok(drive(car, 290, 0.5, { brake: 1 }).at(-1).isHarvesting)
  hold(car, 0, 1, 0, 1)
  assert.equal(hold(car, 0, 1, 0, 1).at(-1).isHarvesting, false)
})

test('harvests on a lift at speed but not when the game cruises by itself', () => {
  const car = createCarTelemetry()
  drive(car, 0, 4, { throttle: 1 })
  const lift = drive(car, 290, 6, { manual: false })
  assert.ok(lift[20].isHarvesting)
  assert.equal(Math.round(lift.at(-1).speedKmh), 120)
  assert.equal(lift.at(-1).isHarvesting, false)
  const autoLaunch = drive(createCarTelemetry(), 0, 3, { manual: false })
  assert.ok(autoLaunch.every((s) => !s.isHarvesting))
  assert.ok(autoLaunch.slice(10, 40).every((s) => s.throttle > 0.4))
})

test('does not harvest on a slow lift', () => {
  const car = createCarTelemetry()
  hold(car, 70, 1, 0.5)
  assert.ok(drive(car, 70, 1, { throttle: 0 }).every((s) => !s.isHarvesting))
})

test('clips at the end of a long full-throttle run, then stops', () => {
  const car = createCarTelemetry()
  const run = drive(car, 0, 40, { throttle: 1 })
  run.forEach(assertInRange)
  const first = run.findIndex((s) => s.isHarvesting)
  assert.ok(first * DT > 8, `clipping began at ${first * DT}s`)
  assert.ok(run[first].charge < 0.1)
  assert.ok(run.slice(first + 60 * 8).some((s) => !s.isHarvesting))
  assert.ok(run.slice(60, 300).every((s) => s.isDeploying))
})

test('harvest flag never changes twice within the hold time', () => {
  const car = createCarTelemetry()
  let v = 60, lastFlag = false, since = 99, changes = 0
  for (let i = 0; i < 20000; i++) {
    const pick = Math.sin(i * 12.9898) * 43758.5453 % 1
    const controls = { throttle: pick > 0.2 ? 1 : 0, brake: pick < -0.5 ? 1 : 0 }
    v = Math.max(30, stepSpeed(v, controls, DT))
    const s = car.update(DT, { speedKmh: v * KMH, ...controls })
    since += DT
    if (s.isHarvesting !== lastFlag) {
      assert.ok(since >= 0.25 - 1e-6, `changed after ${since}`)
      lastFlag = s.isHarvesting; since = 0; changes++
    }
    assertInRange(s)
  }
  assert.ok(changes > 10)
})

test('charge drains on throttle and recovers under braking', () => {
  const car = createCarTelemetry()
  const start = car.update(0, { speedKmh: 0, throttle: 0, brake: 0 }).charge
  const low = drive(car, 0, 6, { throttle: 1 }).at(-1).charge
  assert.ok(low < start - 0.15)
  assert.ok(drive(car, 295, 0.8, { brake: 1 }).at(-1).charge > low + 0.03)
})

test('works from speed alone, as opponents call it', () => {
  const car = createCarTelemetry()
  let v = 0
  for (let i = 0; i < 300; i++) { v = Math.min(70, v + 18 * DT); assertInRange(car.update(DT, { speedKmh: v * KMH })) }
  assert.ok(car.update(DT, { speedKmh: v * KMH }).gear >= 6)
  let isHarvesting = false
  for (let i = 0; i < 30; i++) { v -= 32 * DT; isHarvesting = car.update(DT, { speedKmh: v * KMH }).isHarvesting }
  assert.ok(isHarvesting)
})

test('dt of zero freezes, huge dt and bad input stay valid', () => {
  const car = createCarTelemetry()
  drive(car, 0, 2, { throttle: 1 })
  const before = { ...car.update(0, { speedKmh: 200, throttle: 1, brake: 0 }) }
  assert.deepEqual({ ...car.update(0, { speedKmh: 200, throttle: 1, brake: 0 }) }, before)
  for (const dt of [5, 1e6, -1, NaN, Infinity]) assertInRange(car.update(dt, { speedKmh: 250, throttle: 1, brake: 0 }))
  assertInRange(car.update(DT, { speedKmh: NaN, throttle: NaN, brake: NaN }))
  assertInRange(car.update(DT, { speedKmh: -30, throttle: 9, brake: -4 }))
})

test('reset returns to the starting state and the state object is reused', () => {
  const car = createCarTelemetry()
  const fresh = { ...car.reset() }
  const state = car.update(DT, { speedKmh: 200, throttle: 1, brake: 0 })
  drive(car, 200, 3, { throttle: 1 })
  assert.equal(car.reset(), state)
  assert.deepEqual({ ...state }, fresh)
})

// --- wheel display -------------------------------------------------------

const createStubCanvas = () => {
  const calls = { texts: [], draws: 0 }
  const ctx = new Proxy({}, {
    get: (store, key) => key === 'fillText' ? (text) => calls.texts.push(String(text))
      : key === 'measureText' ? () => ({ width: 100 })
      : key === 'fillRect' ? () => { calls.draws++ }
      : store[key] ?? (() => undefined),
    set: (store, key, value) => { store[key] = value; return true },
  })
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, calls }
}
const DATA = Object.freeze({ gear: 4, rpm: 11000, shiftLights: 0, isShiftFlash: false, isHarvesting: false, isDeploying: true, charge: 0.5, throttle: 1, brake: 0, speedKmh: 200, lapTimeMs: 61234, bestLapMs: null, lap: 1, totalLaps: 3, position: null, isRaceRunning: true })

test('the screen redraws only on change and at most about 15 times a second', () => {
  const { canvas, calls } = createStubCanvas()
  const display = createWheelDisplay({ createCanvas: () => canvas })
  assert.equal(canvas.width, 800)
  assert.equal(canvas.height, 480)
  assert.equal(display.update(0, DATA).screenChanged, true)
  assert.equal(display.update(500, DATA).screenChanged, false)
  let redraws = 0
  for (let ms = 1000; ms < 2000; ms += 1000 / 60) if (display.update(ms, { ...DATA, lapTimeMs: ms }).screenChanged) redraws++
  assert.ok(redraws >= 10 && redraws <= 16, `${redraws}`)
  calls.texts.length = 0
  display.update(3000, { ...DATA, gear: 0 })
  assert.ok(calls.texts.includes('N'))
})

test('unknown best lap and position are left out', () => {
  const { canvas, calls } = createStubCanvas()
  createWheelDisplay({ createCanvas: () => canvas }).update(0, DATA)
  assert.ok(!calls.texts.some((t) => /BEST|DELTA|POS|NaN|null|undefined/.test(t)), calls.texts.join(' '))
  createWheelDisplay({ createCanvas: () => canvas }).update(0, { ...DATA, bestLapMs: 60000, position: 2 })
  assert.ok(calls.texts.includes('BEST') && calls.texts.includes('POS'))
})

test('lights fill from the left and change at once', () => {
  const display = createWheelDisplay({ createCanvas: () => createStubCanvas().canvas })
  display.update(0, DATA)
  assert.deepEqual(display.update(1, { ...DATA, shiftLights: 6 }), { screenChanged: false, ledsChanged: true })
  const led = (i) => [...display.ledPixels.subarray(i * 4, i * 4 + 3)]
  assert.deepEqual(led(0), [...SHIFT_LIGHT_COLORS[0]])
  assert.deepEqual(led(5), [...SHIFT_LIGHT_COLORS[5]])
  assert.ok(led(6).every((c) => c < 24))
  assert.equal(display.ledPixels[3], 255)
})

test('all lights flash about ten times a second at the shift point', () => {
  const display = createWheelDisplay({ createCanvas: () => createStubCanvas().canvas })
  let toggles = 0, wasLit = null
  for (let ms = 0; ms < 1000; ms += 5) {
    display.update(ms, { ...DATA, shiftLights: 15, isShiftFlash: true })
    const lit = [0, 7, 14].map((i) => display.ledPixels[i * 4 + 2] > 100)
    assert.ok(lit.every((v) => v === lit[0]))
    if (wasLit !== null && lit[0] !== wasLit) toggles++
    wasLit = lit[0]
  }
  assert.ok(toggles >= 18 && toggles <= 21, `${toggles}`)
})
