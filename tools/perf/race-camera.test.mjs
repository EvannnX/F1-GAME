import test from 'node:test'
import assert from 'node:assert/strict'
import { CAMERA_VIEWS, createCameraFollow } from '../../pages-build212/assets/race-camera-b214.js'

const DT = 1 / 60
const run = (follow, seconds, headingAt, speed) => {
  for (let t = 0; t < seconds; t += DT) follow.update(DT, headingAt(t), speed)
}

test('the lens is at rest when standing and fully open at top speed', () => {
  const follow = createCameraFollow()
  run(follow, 1, () => 0, 0)
  assert.equal(follow.settings(CAMERA_VIEWS.chase).fov, CAMERA_VIEWS.chase.fov)
  run(follow, 5, () => 0, 1)
  assert.ok(Math.abs(follow.settings(CAMERA_VIEWS.chase).fov - CAMERA_VIEWS.chase.topFov) < 0.01)
})

test('the chase camera trails the car in a corner by a limited angle and catches up afterwards', () => {
  const follow = createCameraFollow()
  run(follow, 2, (t) => t, 0.5)
  const behind = 2 - follow.heading(CAMERA_VIEWS.chase)
  assert.ok(behind > 0.05 && behind < 0.15, String(behind))
  run(follow, 2, () => 2, 0.5)
  assert.ok(Math.abs(2 - follow.heading(CAMERA_VIEWS.chase)) < 0.001)
})

test('a camera fixed to the car does not trail it', () => {
  const follow = createCameraFollow()
  run(follow, 1, (t) => t, 0.5)
  const { heading } = follow
  assert.ok(Math.abs(heading(CAMERA_VIEWS.tvPod) - 1) < 0.03)
})

test('crossing from +180 to -180 degrees or being put elsewhere does not swing the camera', () => {
  const follow = createCameraFollow()
  follow.update(DT, 3.14, 0.5)
  follow.update(DT, -3.14, 0.5)
  assert.ok(Math.abs(-3.14 - follow.heading(CAMERA_VIEWS.chase)) < 0.01)
  follow.update(DT, 0, 0.5)
  assert.equal(Math.abs(follow.heading(CAMERA_VIEWS.chase)), 0)
})
