// The walls of a track, traced from the visible models (tools/walls), and the contact of a car with them.
// Units: positions are track units, `size` is the scale of the cars on the track, sizes in _M are real metres.

const CELL_M = 4
const LEVEL_M = 1.3
const HALF_LENGTH_M = 2.55
const HALF_WIDTH_M = 0.96
const SUBSTEP_M = 0.3
const PASSES = 5
const BOUNCE = 0.15
const FRICTION = 0.3
const TURN_RATE = 7
const NEW_HIT_AFTER_S = 0.35
const HIT_SPEED_MPS = 3
const TOUCH_S = 0.4
const STUCK_AFTER_S = 1.5
const STUCK_SPEED_MPS = 7
const STUCK_MOVE_M = 3
const PEDAL = 0.1
const EDGE_SLACK = 1e-4

const clamp = (value, low, high) => Math.min(high, Math.max(low, value))
const wallsUrl = (id) => new URL(`walls/${id}-b219.json`, import.meta.url).href

/** Loads the walls of a track. Without them the car still drives, so a failed download only leaves the walls open. */
export async function loadWalls(id) {
  try {
    const response = await fetch(wallsUrl(id))
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return parseWalls(await response.json())
  } catch (error) {
    console.warn('[F1S] track walls unavailable:', error)
    return []
  }
}

/**
 * The file holds six whole numbers per wall, in centimetres of the track model: the start as the difference to the
 * start of the wall before, the way to the end, the height as a difference, and 1 for a wall higher than the car.
 */
export function parseWalls({ walls }) {
  let x = 0, z = 0, y = 0
  return Array.from({ length: Math.floor(walls.length / 6) }, (_, i) => {
    const at = i * 6
    x += walls[at]
    z += walls[at + 1]
    y += walls[at + 4]
    return { ax: x / 100, az: z / 100, bx: (x + walls[at + 2]) / 100, bz: (z + walls[at + 3]) / 100, y: y / 100, isTall: walls[at + 5] === 1 }
  })
}

/** The part of a wall that lies inside the car, seen from the car: a is ahead, b is to the side. */
function clipToCar(a0, b0, a1, b1, halfLength, halfWidth) {
  let from = 0
  let to = 1
  for (const [start, delta, half] of [[a0, a1 - a0, halfLength], [b0, b1 - b0, halfWidth]]) {
    if (Math.abs(delta) < 1e-9) {
      if (Math.abs(start) >= half) return null
      continue
    }
    const near = (-half - start) / delta
    const far = (half - start) / delta
    from = Math.max(from, Math.min(near, far))
    to = Math.min(to, Math.max(near, far))
  }
  if (to - from <= EDGE_SLACK && from !== to) return null
  return from > to ? null : [a0 + (a1 - a0) * from, b0 + (b1 - b0) * from, a0 + (a1 - a0) * to, b0 + (b1 - b0) * to]
}

/** The shortest way out of one wall for a car at x, z. Returns null without contact. */
export function wayOut(wall, x, z, sin, cos, halfLength, halfWidth) {
  const ax = wall.ax - x, az = wall.az - z, bx = wall.bx - x, bz = wall.bz - z
  const part = clipToCar(ax * sin + az * cos, ax * cos - az * sin, bx * sin + bz * cos, bx * cos - bz * sin, halfLength, halfWidth)
  if (!part) return null
  const [a0, b0, a1, b1] = part
  const dx = bx - ax, dz = bz - az
  const length = Math.hypot(dx, dz) || 1
  let nx = -dz / length, nz = dx / length
  let gap = -(ax * nx + az * nz)
  if (gap < 0) { nx = -nx; nz = -nz; gap = -gap }
  const reach = halfLength * Math.abs(nx * sin + nz * cos) + halfWidth * Math.abs(nx * cos - nz * sin)
  const options = [[reach - gap, nx, nz]]
  const minA = Math.min(a0, a1), maxA = Math.max(a0, a1), minB = Math.min(b0, b1), maxB = Math.max(b0, b1)
  // The middle of the car stays on its side of the wall, so only an end that sticks in may push along the car.
  if (minB > 0) options.push([halfWidth - minB, -cos, sin])
  if (maxB < 0) options.push([halfWidth + maxB, cos, -sin])
  if (minA > 0) options.push([halfLength - minA, -sin, -cos])
  if (maxA < 0) options.push([halfLength + maxA, sin, cos])
  const [depth, px, pz] = options.reduce((best, option) => (option[0] < best[0] ? option : best))
  return depth > 0 ? { depth, x: px, z: pz } : null
}

export function createWalls(list, size) {
  const cell = CELL_M * size
  const halfLength = HALF_LENGTH_M * size
  const halfWidth = HALF_WIDTH_M * size
  const grid = new Map()
  const key = (i, j) => i * 100003 + j
  for (const wall of list) {
    const steps = Math.max(1, Math.ceil(Math.hypot(wall.bx - wall.ax, wall.bz - wall.az) / (cell / 4)))
    const seen = new Set()
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps
      seen.add(key(Math.floor((wall.ax + (wall.bx - wall.ax) * t) / cell), Math.floor((wall.az + (wall.bz - wall.az) * t) / cell)))
    }
    for (const k of seen) {
      if (grid.has(k)) grid.get(k).push(wall)
      else grid.set(k, [wall])
    }
  }

  const near = (x, z, radius, y, level = LEVEL_M * size) => {
    const found = new Set()
    for (let i = Math.floor((x - radius) / cell); i <= Math.floor((x + radius) / cell); i += 1) {
      for (let j = Math.floor((z - radius) / cell); j <= Math.floor((z + radius) / cell); j += 1) {
        for (const wall of grid.get(key(i, j)) ?? []) if (Math.abs(wall.y - y) < level) found.add(wall)
      }
    }
    return found
  }

  /** Moves the car out of every wall it touches. Returns the direction it was pushed in, or null. */
  const separate = (position, heading, y) => {
    const sin = Math.sin(heading), cos = Math.cos(heading)
    const walls = near(position.x, position.z, halfLength + halfWidth, y)
    if (walls.size === 0) return null
    let pushX = 0, pushZ = 0
    for (let pass = 0; pass < PASSES; pass += 1) {
      let deepest = null
      for (const wall of walls) {
        const out = wayOut(wall, position.x, position.z, sin, cos, halfLength, halfWidth)
        if (out && (!deepest || out.depth > deepest.depth)) deepest = out
      }
      if (!deepest) break
      const push = deepest.depth + 0.002 * size
      position.x += deepest.x * push
      position.z += deepest.z * push
      pushX += deepest.x * push
      pushZ += deepest.z * push
    }
    const length = Math.hypot(pushX, pushZ)
    return length > 1e-6 ? { x: pushX / length, z: pushZ / length } : null
  }

  /** Drives from `from` to `to` in steps shorter than a car is wide, so no wall can be jumped over. */
  const sweep = (from, to, heading, y) => {
    const dx = to.x - from.x, dz = to.z - from.z
    const steps = clamp(Math.ceil(Math.hypot(dx, dz) / (SUBSTEP_M * size)), 1, 40)
    const position = { x: from.x, z: from.z }
    let normal = null
    for (let i = 0; i < steps; i += 1) {
      let stepX = dx / steps, stepZ = dz / steps
      if (normal) {
        const into = Math.min(0, stepX * normal.x + stepZ * normal.z)
        stepX -= normal.x * into
        stepZ -= normal.z * into
      }
      position.x += stepX
      position.z += stepZ
      normal = separate(position, heading, y) ?? normal
    }
    return { position, normal }
  }

  return { count: list.length, near, separate, sweep }
}

/** The contact of the player's car with the walls: it slides along, loses the speed that went into the wall and turns with it. */
export function createWallContact(walls) {
  let sinceContact = Infinity
  return {
    reset() { sinceContact = Infinity },
    isTouching: () => sinceContact < TOUCH_S,
    /** Changes `car` (pos, heading, speed) after it moved from `from`. Returns true on a new, audible hit. */
    resolve(car, from, dt) {
      const { position, normal } = walls.sweep(from, car.pos, car.heading, from.y)
      car.pos.x = position.x
      car.pos.z = position.z
      if (!normal) {
        sinceContact += dt
        return false
      }
      const isNew = sinceContact > NEW_HIT_AFTER_S
      sinceContact = 0
      const forwardX = Math.sin(car.heading), forwardZ = Math.cos(car.heading)
      const into = -(forwardX * normal.x + forwardZ * normal.z)
      if (into <= 0) return false
      const hitSpeed = car.speed * into
      const kept = isNew ? 1 - into * into * (1 + BOUNCE) : Math.sqrt(Math.max(0, 1 - into * into))
      car.speed = Math.max(0, car.speed * kept * Math.exp(-FRICTION * dt))
      // A car that hits the wall head-on turns to either side too, so it never stays stuck against it.
      const side = forwardX * -normal.z + forwardZ * normal.x < 0 ? -1 : 1
      const alongX = -normal.z * side, alongZ = normal.x * side
      const angle = Math.atan2(alongX * forwardZ - alongZ * forwardX, alongX * forwardX + alongZ * forwardZ)
      car.heading += angle * (1 - Math.exp(-TURN_RATE * dt))
      walls.separate(car.pos, car.heading, from.y)
      return isNew && hitSpeed > HIT_SPEED_MPS
    },
  }
}

/** Finds a car that no longer gets away from a wall. `points` is the racing line: [x, z, y] per point. */
export function createRescue(points, size) {
  let stuckFor = 0
  let anchor = null
  const nearest = ({ x, y, z }) => points.reduce((best, p, i) => {
    const distance = (p[0] - x) ** 2 + (p[1] - z) ** 2 + 9 * (p[2] - y) ** 2
    return distance < best.distance ? { distance, i } : best
  }, { distance: Infinity, i: 0 }).i
  return {
    /** Returns where to put the car, or null while it can still move. */
    update(car, { isTouching, throttle, brake }, dt) {
      // Where the ground ends there is no wall to touch; full throttle without moving is enough of a sign there.
      const isTrying = throttle > PEDAL || (isTouching && brake > PEDAL)
      const isHeld = isTouching || brake <= PEDAL
      const hasMoved = !anchor || Math.hypot(car.pos.x - anchor.x, car.pos.z - anchor.z) > STUCK_MOVE_M * size
      if (hasMoved || !isTrying || !isHeld || car.speed > STUCK_SPEED_MPS) {
        stuckFor = 0
        anchor = { x: car.pos.x, z: car.pos.z }
        return null
      }
      stuckFor += dt
      if (stuckFor < STUCK_AFTER_S) return null
      stuckFor = 0
      anchor = null
      const i = nearest(car.pos)
      const [x, z, y] = points[i]
      const ahead = points[(i + 3) % points.length]
      return { x, z, y, heading: Math.atan2(ahead[0] - x, ahead[1] - z) }
    },
  }
}

/** The answer the chase camera needs: the first tall wall between two points. */
export function createSightCheck(walls, Vector) {
  return {
    sampleObstacleBetween(from, to, { radius = 0.3 } = {}) {
      const dx = to.x - from.x, dz = to.z - from.z
      const length = Math.hypot(dx, dz)
      if (length < 1e-6) return null
      let first = null
      for (const wall of walls.near((from.x + to.x) / 2, (from.z + to.z) / 2, length / 2 + radius, from.y, 3)) {
        if (!wall.isTall) continue
        const ex = wall.bx - wall.ax, ez = wall.bz - wall.az
        const area = dx * ez - dz * ex
        if (Math.abs(area) < 1e-9) continue
        const t = ((wall.ax - from.x) * ez - (wall.az - from.z) * ex) / area
        const u = ((wall.ax - from.x) * dz - (wall.az - from.z) * dx) / area
        const slack = radius / (Math.hypot(ex, ez) || 1)
        if (t < 0 || t > 1 || u < -slack || u > 1 + slack || (first !== null && t >= first)) continue
        first = t
      }
      return first === null ? null : { point: new Vector(from.x + dx * first, from.y + (to.y - from.y) * first, from.z + dz * first) }
    },
  }
}
