import test from 'node:test'
import assert from 'node:assert/strict'
import { createRescue, createWallContact, createWalls, parseWalls, wayOut } from '../../pages-build212/assets/walls-b219.js'
import { clearLine, encodeWalls, mergeWalls } from './merge.mjs'

const HALF_WIDTH = 0.96
const wallAt = (x, z0 = -100, z1 = 100, y = 0) => ({ ax: x, az: z0, bx: x, bz: z1, y, isTall: true })
const car = (values = {}) => ({ pos: { x: 0, y: 0, z: 0 }, heading: 0, speed: 50, ...values })

test('stored walls come back as they were', () => {
  const walls = [[100, 200, 300, 400, 50, 1], [-500, 2600, -100, 2700, 80, 0]]
  const parsed = parseWalls({ walls: encodeWalls(walls) })
  assert.equal(parsed.length, 2)
  assert.deepEqual(parsed.find(({ isTall }) => isTall), { ax: 1, az: 2, bx: 3, bz: 4, y: 0.5, isTall: true })
  assert.deepEqual(parsed.find(({ isTall }) => !isTall), { ax: -5, az: 26, bx: -1, bz: 27, y: 0.8, isTall: false })
})

test('straight pieces become one wall and doubles are left out', () => {
  const merged = mergeWalls([[0, 0, 1, 0, 0, 1], [1, 0, 2, 0, 0, 1], [2, 0, 3, 0, 0, 1], [0, 0, 1, 0, 0, 1]])
  assert.equal(merged.length, 1)
  assert.equal(Math.abs(merged[0][2] - merged[0][0]), 300)
})

test('a wall beside the car is no contact, a wall inside it is', () => {
  assert.equal(wayOut(wallAt(1.2), 0, 0, 0, 1, 2.55, HALF_WIDTH), null)
  const out = wayOut(wallAt(0.8), 0, 0, 0, 1, 2.55, HALF_WIDTH)
  assert.ok(Math.abs(out.depth - 0.16) < 1e-6 && out.x === -1)
})

test('the car body stops at the wall instead of its middle', () => {
  const walls = createWalls([wallAt(3)], 1)
  const { position, normal } = walls.sweep({ x: 0, z: 0 }, { x: 3, z: 0 }, 0, 0)
  assert.ok(position.x <= 3 - HALF_WIDTH + 1e-6)
  assert.ok(normal.x < 0)
})

test('a fast car cannot jump over a wall', () => {
  const walls = createWalls([wallAt(5)], 1)
  assert.ok(walls.sweep({ x: 0, z: 0 }, { x: 10, z: 0 }, Math.PI / 2, 0).position.x < 5)
})

test('walls on another level are ignored', () => {
  const walls = createWalls([wallAt(1, -100, 100, 6)], 1)
  assert.equal(walls.sweep({ x: 0, z: 0 }, { x: 3, z: 0 }, 0, 0).normal, null)
})

test('a glancing hit keeps most speed and turns the car along the wall', () => {
  const contact = createWallContact(createWalls([wallAt(2)], 1))
  const one = car({ heading: 0.2 })
  let hits = 0
  for (let i = 0; i < 60; i += 1) {
    const from = { ...one.pos }
    one.pos.x += Math.sin(one.heading) * one.speed / 60
    one.pos.z += Math.cos(one.heading) * one.speed / 60
    hits += contact.resolve(one, from, 1 / 60) ? 1 : 0
  }
  assert.ok(one.speed > 35 && one.speed < 50)
  assert.ok(Math.abs(one.heading) < 0.05)
  assert.equal(hits, 1)
})

test('a head-on hit takes nearly all speed', () => {
  const contact = createWallContact(createWalls([{ ax: -50, az: 5, bx: 50, bz: 5, y: 0, isTall: true }], 1))
  const one = car({ pos: { x: 0, y: 0, z: 2.8 } })
  contact.resolve(one, { x: 0, y: 0, z: 2.2 }, 1 / 60)
  assert.ok(one.speed < 5)
})

test('a wedged car goes back to the racing line, a parked one stays', () => {
  const points = [[10, 0, 0], [10, 5, 0], [10, 10, 0], [10, 15, 0]]
  const run = (state) => {
    const rescue = createRescue(points, 1)
    return Array.from({ length: 150 }, () => rescue.update(car({ speed: 0 }), state, 1 / 60)).find(Boolean)
  }
  const place = { x: 10, z: 0, y: 0, heading: 0 }
  assert.deepEqual(run({ isTouching: true, throttle: 1, brake: 0 }), place)
  assert.deepEqual(run({ isTouching: true, throttle: 0, brake: 1 }), place)
  assert.deepEqual(run({ isTouching: false, throttle: 1, brake: 0 }), place)
  assert.equal(run({ isTouching: true, throttle: 0, brake: 0 }), undefined)
  assert.equal(run({ isTouching: false, throttle: 0, brake: 1 }), undefined)
})

test('only what stands across the racing line on its level is left out', () => {
  const points = [[0, -10, 0], [0, 10, 0], [50, 10, 0], [50, -10, 0]]
  const across = [-100, 0, 100, 0, 0, 0], beside = [200, -500, 200, 500, 0, 1], above = [-100, 0, 100, 0, 600, 1]
  assert.deepEqual(clearLine([across, beside, above], points), [beside, above])
})
