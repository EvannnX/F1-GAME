// Cameras outside the cockpit, matched to EA's F1 25: low and close behind the car with a calm lens that opens a little
// with speed. From behind the car fills a third of the picture and the horizon lies just above the middle. The
// chase cameras turn a moment after the car, so the car is seen turning.

/** Distances in metres on a full-size car, angles in degrees. `topFov` is the lens at top speed. */
export const CAMERA_VIEWS = {
  chase: { backDistance: 5.6, upDistance: 1.55, lookAhead: 18, lookUp: 0.5, fov: 43, topFov: 45, stretch: 0.15, turnLag: 1 },
  chaseFar: { backDistance: 8.4, upDistance: 2.1, lookAhead: 20, lookUp: 0.75, fov: 43, topFov: 47, stretch: 0.4, turnLag: 1 },
  // In the T-shaped camera mount, looking over the halo. `near` leaves out the mount itself, as the real lens does.
  tvPod: { backDistance: 0.68, upDistance: 1.1, lookAhead: 15, lookUp: 0.3, fov: 50, topFov: 52, stretch: 0, turnLag: 0, near: 0.5 },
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
