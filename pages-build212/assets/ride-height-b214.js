// Ride height and tilt of the player's car. The track models are made of flat triangles with small steps between
// them, so the car follows a filtered surface instead of every edge.

/** Distance of the ground probes from the middle of the car. */
export const PROBE_LENGTH_M = 4.2
export const PROBE_WIDTH_M = 1.8

const MAX_SLOPE = 0.45
const MAX_LONG_BEND_M = 0.45
const MAX_SIDE_BEND_M = 0.22
const LONG_WEIGHT = 0.4
const SIDE_WEIGHT = 0.2

const pairFit = (center, a, b, halfSpan, maxBend) => {
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null
  const middle = (a + b) / 2
  const slope = (a - b) / (2 * halfSpan)
  // A wall, a bridge or a deck below is not part of the road under the car.
  if (Math.abs(middle - center) > maxBend || Math.abs(slope) > MAX_SLOPE) return null
  return { middle, slope }
}

/**
 * Fits the surface under the car from five heights. A slope is null when its two probes do not belong to the road.
 * pitchSlope rises towards the front, rollSlope towards the right.
 */
export function fitRideSurface({ center, front, rear, left, right }) {
  const long = pairFit(center, front, rear, PROBE_LENGTH_M, MAX_LONG_BEND_M)
  const side = pairFit(center, left, right, PROBE_WIDTH_M, MAX_SIDE_BEND_M)
  const longWeight = long ? LONG_WEIGHT : 0
  const sideWeight = side ? SIDE_WEIGHT : 0
  const height = center * (1 - longWeight - sideWeight)
    + (long?.middle ?? 0) * longWeight + (side?.middle ?? 0) * sideWeight
  return { height, pitchSlope: long?.slope ?? null, rollSlope: side ? -side.slope : null }
}

const STIFFNESS = 13
const MAX_BELOW_M = 0.05
const MAX_ABOVE_M = 0.12
const MAX_STEP_S = 1 / 120

/** Critically damped spring that knows the slope, so the car neither lags on a hill nor copies single edges. */
export function createRideHeight(stiffness = STIFFNESS) {
  let height = 0
  let velocity = 0
  return {
    reset(value) {
      height = value
      velocity = 0
    },
    update(target, slopeVelocity, dt) {
      const steps = Math.max(1, Math.ceil(dt / MAX_STEP_S))
      const step = dt / steps
      const from = target - slopeVelocity * dt
      for (let i = 1; i <= steps; i += 1) {
        const goal = from + slopeVelocity * step * (i - 1)
        const pull = stiffness * stiffness * (goal - height) + 2 * stiffness * (slopeVelocity - velocity)
        velocity += pull * step
        height += velocity * step
      }
      const limited = Math.min(target + MAX_ABOVE_M, Math.max(target - MAX_BELOW_M, height))
      if (limited !== height) {
        height = limited
        velocity = slopeVelocity
      }
      return height
    },
  }
}
