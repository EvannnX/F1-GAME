// Derives gear, revs, shift lights and battery state from the only values the game has:
// speed, throttle and brake. One instance per car. `update` allocates nothing.

const IDLE_RPM = 4000, MAX_RPM = 12500
// Road speed (km/h) at which gears 1-8 reach UPSHIFT_RPM. The car normally tops out at 295 km/h
// and at 353 km/h with the boost, so 7th has to end below 295 and 8th must still be legal at 353.
const UPSHIFT_RPM = 11800
const GEAR_SPEEDS = Object.freeze([0, 100, 138, 174, 206, 236, 264, 290, 340])
const TOP_GEAR = GEAR_SPEEDS.length - 1
// Every upshift point lies above every downshift point, which is what prevents hunting.
const LIGHT_THROTTLE_UPSHIFT_RPM = 11000, BRAKING_DOWNSHIFT_RPM = 10600, COASTING_DOWNSHIFT_RPM = 8600
const UPSHIFT_INTERVAL_S = 0.09, DOWNSHIFT_INTERVAL_S = 0.08
const UPSHIFT_CUT_S = 0.04, UPSHIFT_CUT_RPM = 500
const RPM_FOLLOW_S = 0.022
// The clutch slips off the line, so the engine stays above the revs the wheels would give.
const LAUNCH_RPM = 9200, ROLLING_RPM = 4600
const NEUTRAL_BELOW_KMH = 1, FIRST_GEAR_ABOVE_KMH = 3

const LIGHT_COUNT = 15, FIRST_LIGHT_RPM = 9600, LAST_LIGHT_RPM = 11500
const FLASH_RPM = 11550, FLASH_HOLD_S = 0.1

// Player physics in index-b213.js: dv/dt = 48 * throttle - 0.42 * v (m/s). Solving it for throttle shows
// when the car is being driven even though no pedal is held (the automatic 120 km/h cruise) and
// lets opponents, which have only a speed, use this module too.
const ENGINE_ACCELERATION = 48, DRAG_PER_SECOND = 0.42, KMH_PER_MS = 3.6
const ACCELERATION_FOLLOW_S = 0.05

const PEDAL_ON = 0.05, FULL_THROTTLE = 0.9
const BRAKE_HARVEST_ABOVE_KMH = 15, LIFT_HARVEST_ABOVE_KMH = 80, DEPLOY_ABOVE_KMH = 60
const HARVEST_HOLD_S = 0.25
const START_CHARGE = 0.95
// Battery share per second.
const DEPLOY_RATE = 1 / 15, BRAKE_HARVEST_RATE = 1 / 4.5, LIFT_HARVEST_RATE = 1 / 9
const CLIP_HARVEST_RATE = 1 / 18, ENGINE_CHARGE_RATE = 1 / 45
// When the battery is nearly empty on a straight, the motor charges it against the engine ("clipping").
const CLIP_BELOW = 0.06, CLIP_UNTIL = 0.2, DEPLOY_AGAIN_ABOVE = 0.55
const MAX_STEP_S = 1

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const finiteOr = (value, fallback) => (Number.isFinite(value) ? value : fallback)
const follow = (current, target, dt, timeS) => current + (target - current) * (1 - Math.exp(-dt / timeS))
const wheelRpm = (gear, speedKmh) => (speedKmh / GEAR_SPEEDS[gear]) * UPSHIFT_RPM

/**
 * `update` and `reset` return the same object every time: read it, or copy it, but do not keep it.
 * Pass dt = 0 while the game is paused. `throttle` and `brake` may be left out (opponents).
 * The returned `throttle` is the one the engine is really giving, so it is above zero while the game drives by itself.
 */
export function createCarTelemetry() {
  const state = {
    gear: 0, rpm: IDLE_RPM, shiftLights: 0, isShiftFlash: false, isHarvesting: false, isDeploying: false,
    charge: START_CHARGE, throttle: 0, brake: 0, speedKmh: 0,
  }
  let shiftAgeS, flashLeftS, cutLeftS, flagAgeS, acceleration, hasSpeed, isSpent, isClipping

  const reset = () => {
    state.gear = 0; state.rpm = IDLE_RPM; state.shiftLights = 0
    state.isShiftFlash = false; state.isHarvesting = false; state.isDeploying = false
    state.charge = START_CHARGE; state.throttle = 0; state.brake = 0; state.speedKmh = 0
    shiftAgeS = 1; flashLeftS = 0; cutLeftS = 0; flagAgeS = HARVEST_HOLD_S; acceleration = 0
    hasSpeed = false; isSpent = false; isClipping = false
    return state
  }

  const readInputs = (dt, input) => {
    const speedKmh = Math.max(0, finiteOr(input.speedKmh, state.speedKmh))
    if (hasSpeed) acceleration = follow(acceleration, (speedKmh - state.speedKmh) / KMH_PER_MS / dt, dt, ACCELERATION_FOLLOW_S)
    hasSpeed = true
    state.speedKmh = speedKmh
    state.brake = clamp(finiteOr(input.brake, 0), 0, 1)
    const neededThrottle = speedKmh < NEUTRAL_BELOW_KMH || state.brake > PEDAL_ON ? 0
      : (acceleration + DRAG_PER_SECOND * speedKmh / KMH_PER_MS) / ENGINE_ACCELERATION
    state.throttle = clamp(Math.max(finiteOr(input.throttle, 0), neededThrottle), 0, 1)
  }

  const nextGear = () => {
    const { gear, speedKmh, brake, throttle } = state
    if (gear === 0) return speedKmh > FIRST_GEAR_ABOVE_KMH ? 1 : 0
    if (speedKmh < NEUTRAL_BELOW_KMH) return gear - 1
    const isBraking = brake > PEDAL_ON
    const upshiftRpm = LIGHT_THROTTLE_UPSHIFT_RPM + (UPSHIFT_RPM - LIGHT_THROTTLE_UPSHIFT_RPM) * throttle
    if (!isBraking && gear < TOP_GEAR && wheelRpm(gear, speedKmh) >= upshiftRpm) return gear + 1
    const downshiftRpm = isBraking ? BRAKING_DOWNSHIFT_RPM : COASTING_DOWNSHIFT_RPM
    return gear > 1 && wheelRpm(gear - 1, speedKmh) <= downshiftRpm ? gear - 1 : gear
  }

  // Sequential box: one gear at a time, but a long step (a hidden tab) may contain several shifts.
  const shift = (dt) => {
    shiftAgeS += dt
    for (let gear = nextGear(); gear !== state.gear; gear = nextGear()) {
      const isUpshift = gear > state.gear, interval = isUpshift ? UPSHIFT_INTERVAL_S : DOWNSHIFT_INTERVAL_S
      if (shiftAgeS < interval) return
      if (isUpshift && state.gear > 0) cutLeftS = UPSHIFT_CUT_S
      shiftAgeS = Math.min(shiftAgeS - interval, dt)
      state.gear = gear
    }
  }

  const turnEngine = (dt) => {
    const slipRpm = ROLLING_RPM + (LAUNCH_RPM - ROLLING_RPM) * state.throttle
    const drivenRpm = state.gear === 0 ? IDLE_RPM
      : Math.max(state.gear === 1 ? slipRpm : IDLE_RPM, wheelRpm(state.gear, state.speedKmh))
    const target = cutLeftS > 0 ? drivenRpm - UPSHIFT_CUT_RPM : drivenRpm
    cutLeftS = Math.max(0, cutLeftS - dt)
    state.rpm = clamp(follow(state.rpm, target, dt, RPM_FOLLOW_S), IDLE_RPM, MAX_RPM)
  }

  const lightShiftLeds = (dt) => {
    const share = (state.rpm - FIRST_LIGHT_RPM) / (LAST_LIGHT_RPM - FIRST_LIGHT_RPM)
    flashLeftS = state.rpm >= FLASH_RPM && state.throttle > PEDAL_ON ? FLASH_HOLD_S : Math.max(0, flashLeftS - dt)
    state.isShiftFlash = flashLeftS > 0
    state.shiftLights = state.isShiftFlash ? LIGHT_COUNT : clamp(Math.ceil(share * LIGHT_COUNT), 0, LIGHT_COUNT)
  }

  const runBattery = (dt) => {
    const { speedKmh, throttle, brake } = state
    const isBraking = brake > PEDAL_ON && speedKmh > BRAKE_HARVEST_ABOVE_KMH
    const isLifted = !isBraking && throttle < PEDAL_ON && speedKmh > LIFT_HARVEST_ABOVE_KMH
    const isFlatOut = !isBraking && throttle > FULL_THROTTLE && speedKmh > DEPLOY_ABOVE_KMH
    if (!isFlatOut) isSpent = isClipping = false
    else if (!isSpent && state.charge <= CLIP_BELOW) isSpent = isClipping = true
    else if (isClipping && state.charge >= CLIP_UNTIL) isClipping = false
    else if (isSpent && state.charge >= DEPLOY_AGAIN_ABOVE) isSpent = false

    flagAgeS += dt
    const shouldHarvest = isBraking || isLifted || isClipping
    if (shouldHarvest !== state.isHarvesting && flagAgeS >= HARVEST_HOLD_S) {
      state.isHarvesting = shouldHarvest
      flagAgeS = 0
    }
    state.isDeploying = isFlatOut && !isSpent && !state.isHarvesting
    const rate = isBraking ? BRAKE_HARVEST_RATE * brake : isLifted ? LIFT_HARVEST_RATE : isClipping ? CLIP_HARVEST_RATE
      : state.isDeploying ? -DEPLOY_RATE : speedKmh > DEPLOY_ABOVE_KMH ? ENGINE_CHARGE_RATE : 0
    state.charge = clamp(state.charge + rate * dt, 0, 1)
  }

  const update = (dtSeconds, input) => {
    if (!(dtSeconds > 0)) return state
    const dt = Math.min(dtSeconds, MAX_STEP_S)
    readInputs(dt, input)
    shift(dt)
    turnEngine(dt)
    lightShiftLeds(dt)
    runBattery(dt)
    return state
  }

  reset()
  return { update, reset }
}
