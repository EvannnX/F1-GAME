// Places the camera at the driver's eyes. The head is strapped to the car but not rigid: it leans a
// little in corners, dips under braking and looks towards the corner, as in real helmet footage.

const FOV = 60
const TOP_SPEED_FOV = 66
const NEAR_M = 0.07
const PITCH = -0.115 // looking slightly down at the road, so the wheel stays in view
const HEAD = { sway: 0.018, roll: 0.022, look: 0.085, brakeDip: 0.02, brakeForward: 0.014, buzz: 0.0007 }
const FOLLOW_PER_SECOND = 5

export function createDriverView(T) {
  const forwardTurn = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), Math.PI)
  const tilt = new T.Quaternion()
  const euler = new T.Euler(0, 0, 0, 'YXZ')
  const offset = new T.Vector3()
  const scale = new T.Vector3()
  const head = { side: 0, brake: 0 }

  return {
    place(camera, eye, { dt, nowMs, steer, brake, speedRatio }) {
      const follow = 1 - Math.exp(-FOLLOW_PER_SECOND * dt)
      const load = Math.min(1, speedRatio * 2)
      head.side += (steer * load - head.side) * follow
      head.brake += (brake * load - head.brake) * follow
      eye.updateWorldMatrix(true, false)
      eye.matrixWorld.decompose(camera.position, camera.quaternion, scale)
      const buzz = HEAD.buzz * speedRatio * Math.sin(nowMs * 0.19) * Math.sin(nowMs * 0.031)
      // Right-hand corners push the head to the driver's left, which is +X.
      offset.set(head.side * HEAD.sway, buzz, head.brake * HEAD.brakeForward).multiply(scale).applyQuaternion(camera.quaternion)
      camera.position.add(offset)
      euler.set(PITCH - head.brake * HEAD.brakeDip, -head.side * HEAD.look, head.side * HEAD.roll)
      camera.quaternion.multiply(forwardTurn).multiply(tilt.setFromEuler(euler))
      const near = NEAR_M * scale.x
      const fov = FOV + (TOP_SPEED_FOV - FOV) * Math.min(1, speedRatio)
      if (camera.near === near && camera.fov === fov) return
      camera.near = near
      camera.fov = fov
      camera.updateProjectionMatrix()
    },
  }
}
