// Cameras outside the cockpit. As in a broadcast or EA's F1 games the lens is wide, opens with speed, and the
// chase cameras turn a moment after the car, so the car is seen turning.

/** Distances in metres on a full-size car, angles in degrees. `topFov` is the lens at top speed. */
export const CAMERA_VIEWS = {
  chase: { backDistance: 6.2, upDistance: 2.2, lookAhead: 18, lookUp: -0.25, fov: 50, topFov: 61, stretch: 0.45, turnLag: 1 },
  chaseFar: { backDistance: 10.4, upDistance: 3.3, lookAhead: 22, lookUp: -0.1, fov: 47, topFov: 58, stretch: 0.8, turnLag: 1 },
  // On the T-shaped camera mount above the engine intake.
  tvPod: { backDistance: 0.4, upDistance: 1.2, lookAhead: 15, lookUp: -1.9, fov: 54, topFov: 62, stretch: 0, turnLag: 0 },
  sidepod: { backDistance: 2.2, upDistance: 0.94, side: 1, sideAim: 0.5, lookAhead: 23, lookUp: -0.28, fov: 46, topFov: 54, stretch: 0, turnLag: 0 },
}

const SPEED_FOLLOW = 3 // per second
const TURN_FOLLOW = 7 // per second
const MAX_TURN_LAG = 0.11 // radians
const JUMP = 0.6 // a larger change of heading is a new position, not a corner

const wrap = (angle) => Math.atan2(Math.sin(angle), Math.cos(angle))

/** Follows speed and heading, and gives the settings of a view for this moment. */
export function createCameraFollow() {
  let speed = 0
  let lag = 0
  let lastHeading = null

  return {
    update(dt, heading, speedRatio) {
      speed += (Math.min(1, Math.max(0, speedRatio)) - speed) * (1 - Math.exp(-SPEED_FOLLOW * dt))
      const turned = lastHeading === null ? 0 : wrap(heading - lastHeading)
      lastHeading = heading
      lag = Math.abs(turned) > JUMP ? 0 : (lag + turned) * Math.exp(-TURN_FOLLOW * dt)
      lag = Math.min(MAX_TURN_LAG, Math.max(-MAX_TURN_LAG, lag))
    },
    settings(view, carScale = 1) {
      const { topFov = view.fov, stretch = 0 } = view
      return { ...view, fov: view.fov + (topFov - view.fov) * speed, backDistance: view.backDistance + stretch * speed, carScale }
    },
    heading: (view) => (lastHeading ?? 0) - lag * (view.turnLag ?? 0),
  }
}
