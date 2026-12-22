// The driver's sleeves in the cockpit view. Each sleeve is one bent tube from the shoulder over the
// elbow into the glove, rebuilt when the steering wheel turns, so glove and arm never come apart.
// Lengths are metres in car space: +X is the driver's left, +Y up, +Z forward.

const UPPER_ARM = 0.3
const FOREARM = 0.27
const SHOULDER = { x: 0.16, y: 0.54, z: -0.28 }
const ELBOW_DIRECTION = { x: 0.12, y: -1, z: -0.1 }
// How far the elbow swings about the line from shoulder to wrist at full lock, in radians: out and up
// with the hand that rises, inwards with the one that sinks. Without it the wrist has to fold.
const ELBOW_SWING = { rising: 2.18, sinking: -1.05 }
const RINGS = 40
const SIDES = 18
// Points the arm runs through, in metres from its start inside the glove: start, just outside the
// cuff, end of the straight wrist, forearm, elbow, shoulder. The first three lie on one line, so the
// sleeve leaves the glove without touching its edge.
const CUFF_INSET = 0.012
const CUFF_CLEAR = 0.014
const CUFF_STRAIGHT = 0.032
const STATIONS = [0, 0.026, 0.044, 0.19, 0.28, 0.58]
const FOREARM_POINT = 0.62
// Sleeve radius by share of the length of the arm. The inside of the glove cuff is 32.7 mm or more.
const RADII = [[0, 0.029], [0.05, 0.0292], [0.1, 0.0335], [0.33, 0.0405], [0.5, 0.046], [1, 0.058]]
const SMOOTH_UNTIL = 0.05 // no folds inside the cuff
// The cockpit walls: how far out the middle of the arm may go, at the rim and below it.
// Above the rim the arm is free to swing out.
const WALL = { rim: 0.118, rimHeight: 0.57, low: 0.16, lowHeight: 0.46, open: 0.24, openHeight: 0.72, give: 0.15 }
const CREASES = { depth: 0.0028, count: 13 }

const clamp01 = (value) => Math.min(1, Math.max(0, value))
const smoothstep = (value) => value * value * (3 - 2 * value)

// `rise` runs from -1 (hand at the bottom, full lock) to 1 (hand at the top).
function elbowSwing(rise) {
  return smoothstep(clamp01(Math.abs(rise))) * (rise > 0 ? ELBOW_SWING.rising : ELBOW_SWING.sinking)
}

function radiusAt(t) {
  const next = RADII.findIndex(([at]) => at >= t)
  if (next <= 0) return RADII[0][1]
  const [fromAt, from] = RADII[next - 1]
  const [toAt, to] = RADII[next]
  return from + ((to - from) * (t - fromAt)) / (toAt - fromAt)
}

// Uneven folds that gather at the cuff and the elbow, as on a race suit.
function creaseAt(t, angle) {
  if (t <= SMOOTH_UNTIL) return 0
  const start = Math.min(1, (t - SMOOTH_UNTIL) / 0.08)
  const gather = Math.exp(-(((t - 0.5) / 0.16) ** 2)) + 0.8 * Math.exp(-(((t - 0.13) / 0.1) ** 2)) + 0.25
  return start * CREASES.depth * gather * Math.sin(t * CREASES.count * 2 * Math.PI + 1.7 * Math.sin(angle) + 0.9 * Math.sin(2 * angle + t * 9))
}

function keepInside(point, t) {
  const below = clamp01((WALL.rimHeight - point.y) / (WALL.rimHeight - WALL.lowHeight))
  const above = clamp01((point.y - WALL.rimHeight) / (WALL.openHeight - WALL.rimHeight))
  const limit = WALL.rim + (WALL.low - WALL.rim) * below + (WALL.open - WALL.rim) * above
  const beyond = Math.abs(point.x) - limit
  if (beyond <= 0) return
  const ease = Math.min(1, Math.max(0, t - SMOOTH_UNTIL) / 0.1) // the cuff itself stays in the glove
  point.x -= Math.sign(point.x) * beyond * (1 - WALL.give) * ease * ease * (3 - 2 * ease)
}

// Share of the arm length at a ring. The rings are spread evenly over the stations, not the length.
function lengthAt(ring) {
  const scaled = (ring / RINGS) * (STATIONS.length - 1)
  const i = Math.min(Math.floor(scaled), STATIONS.length - 2)
  return (STATIONS[i] + (STATIONS[i + 1] - STATIONS[i]) * (scaled - i)) / STATIONS[STATIONS.length - 1]
}

// Radius and slope of every point of the sleeve. They do not change when the arm moves.
function createProfile() {
  const radii = new Float32Array((RINGS + 1) * (SIDES + 1))
  const slopes = new Float32Array(radii.length)
  const lengths = Float32Array.from({ length: RINGS + 1 }, (_, ring) => lengthAt(ring))
  for (let ring = 0; ring <= RINGS; ring++) {
    const t = lengths[ring]
    for (let k = 0; k <= SIDES; k++) {
      const angle = (k / SIDES) * 2 * Math.PI
      const at = ring * (SIDES + 1) + k
      radii[at] = radiusAt(t) + creaseAt(t, angle)
      slopes[at] = (creaseAt(t + 0.004, angle) - creaseAt(t - 0.004, angle)) / (0.008 * (UPPER_ARM + FOREARM))
    }
  }
  return { radii, slopes, lengths }
}

function createSleeve(T, material, side, { radii, slopes, lengths }) {
  const positions = new Float32Array((RINGS + 1) * (SIDES + 1) * 3)
  const normals = new Float32Array(positions.length)
  const uvs = new Float32Array((RINGS + 1) * (SIDES + 1) * 2)
  const indices = []
  for (let ring = 0; ring <= RINGS; ring++) {
    for (let k = 0; k <= SIDES; k++) {
      // Mirrored, so the seam is on the outside of both arms.
      uvs.set([side > 0 ? k / SIDES : 0.5 - k / SIDES, 1 - lengths[ring]], (ring * (SIDES + 1) + k) * 2)
      if (ring === RINGS || k === SIDES) continue
      const a = ring * (SIDES + 1) + k
      const b = a + SIDES + 1
      indices.push(a, a + 1, b, b, a + 1, b + 1)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3))
  geometry.setAttribute('normal', new T.BufferAttribute(normals, 3))
  geometry.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  const mesh = new T.Mesh(geometry, material)
  mesh.name = side > 0 ? 'sleeve-left' : 'sleeve-right'
  mesh.frustumCulled = false

  const v = () => new T.Vector3()
  const shoulder = new T.Vector3(side * SHOULDER.x, SHOULDER.y, SHOULDER.z)
  const pole = new T.Vector3(side * ELBOW_DIRECTION.x, ELBOW_DIRECTION.y, ELBOW_DIRECTION.z).normalize()
  const wrist = v(), reach = v(), bend = v(), aslant = v(), elbow = v(), start = v()
  const point = v(), previous = v(), tangent = v(), across = v(), up = v(), out = v()
  const path = [start, v(), v(), v(), v(), shoulder]
  const pathSlopes = path.map(v)
  const gaps = new Float32Array(path.length - 1)
  const gap = v()

  const placeElbow = (rise) => {
    reach.subVectors(wrist, shoulder)
    const distance = Math.min(reach.length(), (UPPER_ARM + FOREARM) * 0.995)
    reach.normalize()
    const along = (UPPER_ARM ** 2 - FOREARM ** 2 + distance ** 2) / (2 * distance)
    const aside = Math.sqrt(Math.max(0, UPPER_ARM ** 2 - along ** 2))
    bend.copy(pole).addScaledVector(reach, -pole.dot(reach)).normalize()
    aslant.crossVectors(reach, bend)
    const swing = side * elbowSwing(rise)
    elbow.copy(shoulder).addScaledVector(reach, along)
      .addScaledVector(bend, aside * Math.cos(swing))
      .addScaledVector(aslant, aside * Math.sin(swing))
  }
  // Smooth curve through glove, wrist, forearm, elbow and shoulder. The slopes go by the real distances:
  // the points at the cuff are close together, and even steps would make the sleeve double back there.
  const measurePath = () => {
    for (let i = 1; i < path.length; i++) gaps[i - 1] = Math.max(1e-4, gap.subVectors(path[i], path[i - 1]).length())
    path.forEach((_, i) => {
      const from = Math.max(0, i - 1), to = Math.min(path.length - 1, i + 1)
      const span = (i > 0 ? gaps[i - 1] : 0) + (to > i ? gaps[i] : 0)
      pathSlopes[i].subVectors(path[to], path[from]).multiplyScalar(1 / span)
    })
  }
  const samplePath = (t, target) => {
    const scaled = Math.min(t * (path.length - 1), path.length - 1 - 1e-6)
    const i = Math.floor(scaled)
    const f = scaled - i
    const f2 = f * f, f3 = f2 * f
    return target.set(0, 0, 0)
      .addScaledVector(path[i], 2 * f3 - 3 * f2 + 1)
      .addScaledVector(pathSlopes[i], (f3 - 2 * f2 + f) * gaps[i])
      .addScaledVector(path[i + 1], 3 * f2 - 2 * f3)
      .addScaledVector(pathSlopes[i + 1], (f3 - f2) * gaps[i])
  }

  const update = (wristPosition, wristDirection, wristAcross, rise) => {
    wrist.copy(wristPosition)
    placeElbow(rise)
    start.copy(wrist).addScaledVector(wristDirection, -CUFF_INSET)
    path[1].copy(wrist).addScaledVector(wristDirection, CUFF_CLEAR)
    path[2].copy(wrist).addScaledVector(wristDirection, CUFF_STRAIGHT)
    path[3].lerpVectors(wrist, elbow, FOREARM_POINT)
    path[4].copy(elbow)
    measurePath()
    across.copy(wristAcross)
    samplePath(0, previous)
    tangent.copy(wristDirection)
    for (let ring = 0; ring <= RINGS; ring++) {
      const t = ring / RINGS
      samplePath(t, point)
      keepInside(point, lengths[ring])
      if (ring > 0) tangent.subVectors(point, previous).normalize()
      previous.copy(point)
      across.addScaledVector(tangent, -across.dot(tangent)).normalize()
      up.crossVectors(tangent, across)
      for (let k = 0; k <= SIDES; k++) {
        const angle = (k / SIDES) * 2 * Math.PI
        const radius = radii[ring * (SIDES + 1) + k]
        out.copy(across).multiplyScalar(Math.cos(angle)).addScaledVector(up, Math.sin(angle))
        const at = (ring * (SIDES + 1) + k) * 3
        positions[at] = point.x + out.x * radius
        positions[at + 1] = point.y + out.y * radius
        positions[at + 2] = point.z + out.z * radius
        // The slope of the folds tips the normal along the arm; that is what makes them visible.
        out.addScaledVector(tangent, -slopes[ring * (SIDES + 1) + k]).normalize()
        normals[at] = out.x
        normals[at + 1] = out.y
        normals[at + 2] = out.z
      }
    }
    geometry.attributes.position.needsUpdate = true
    geometry.attributes.normal.needsUpdate = true
  }
  return { mesh, update, dispose: () => geometry.dispose() }
}

export function createDriverArms(T, material) {
  const profile = createProfile()
  const sleeves = { left: createSleeve(T, material, 1, profile), right: createSleeve(T, material, -1, profile) }
  const position = new T.Vector3(), direction = new T.Vector3(), across = new T.Vector3()
  return {
    meshes: [sleeves.left.mesh, sleeves.right.mesh],
    // Both matrices are the wrist nodes of the gloves in car space; their +Z runs along the forearm.
    // `lock` runs from -1 (full lock left) to 1 (right); to the right, the left hand rises.
    update(leftWrist, rightWrist, lock) {
      for (const [sleeve, matrix, rise] of [[sleeves.left, leftWrist, lock], [sleeves.right, rightWrist, -lock]]) {
        const e = matrix.elements
        position.set(e[12], e[13], e[14])
        direction.set(e[8], e[9], e[10]).normalize()
        across.set(e[0], e[1], e[2]).normalize()
        sleeve.update(position, direction, across, rise)
      }
    },
    dispose() {
      sleeves.left.dispose()
      sleeves.right.dispose()
    },
  }
}
