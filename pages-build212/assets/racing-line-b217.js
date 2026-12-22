// The racing line: a ribbon on the road that turns yellow and red where the car is too fast for the next corner.

const FILE = (id) => new URL(`racing-lines/${id}-b214.json`, import.meta.url).href

// Handling of the player's car in index-b217.js. Change both together.
const TOP_SPEED = 82
const TURN_RATE = 2.9 * 0.85
const TURN_LOSS = 0.52
const BRAKE = 72
const DRAG = 0.42
/** Share of the car's limit that the line asks for. */
const CORNER_MARGIN = 0.8
const BRAKE_MARGIN = 0.55
const NO_LIMIT = 130
const CURVE_SPAN_M = 12

const wrap = (i, n) => ((i % n) + n) % n
const spacingOf = (points) => points.reduce((sum, p, i) => {
  const next = points[(i + 1) % points.length]
  return sum + Math.hypot(next[0] - p[0], next[1] - p[1])
}, 0) / points.length

/** Corner radius at every point, in metres of the car's own scale. */
export function cornerRadii(points, scale) {
  const reach = Math.max(1, Math.round(CURVE_SPAN_M * scale / spacingOf(points)))
  return points.map((b, i) => {
    const a = points[wrap(i - reach, points.length)]
    const c = points[wrap(i + reach, points.length)]
    const cross = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
    if (cross < 1e-6) return Infinity
    const sides = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) * Math.hypot(c[0] - a[0], c[1] - a[1])
    return sides / (2 * cross) / scale
  })
}

const cornerSpeed = (radius) => {
  if (!Number.isFinite(radius)) return NO_LIMIT
  const turn = radius * TURN_RATE * CORNER_MARGIN
  return Math.min(NO_LIMIT, turn / (1 + TURN_LOSS * turn / TOP_SPEED))
}

/** Highest sensible speed (m/s) at every point, with the braking zone before each corner. */
export function targetSpeeds(points, scale) {
  const n = points.length
  const step = spacingOf(points) / scale
  const speeds = cornerRadii(points, scale).map((radius) => {
    const speed = cornerSpeed(radius)
    return speed >= TOP_SPEED ? NO_LIMIT : speed
  })
  for (let k = 2 * n - 1; k >= 0; k -= 1) {
    const next = speeds[(k + 1) % n]
    const slowing = BRAKE_MARGIN * (BRAKE + DRAG * next)
    speeds[k % n] = Math.min(speeds[k % n], Math.sqrt(next * next + 2 * slowing * step))
  }
  return speeds
}

export async function loadRacingLine(id) {
  try {
    const response = await fetch(FILE(id))
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const data = await response.json()
    if (!Array.isArray(data?.points) || data.points.length < 16 || !(data.scale > 0)) throw new Error('unexpected content')
    return { ...data, speeds: targetSpeeds(data.points, data.scale) }
  } catch (error) {
    console.warn(`[F1S] racing line of ${id} skipped:`, error)
    return null
  }
}

/** Follows a car along the line without searching the whole lap every frame. */
export function createLineTracker({ points, speeds, scale }) {
  const n = points.length
  const SEARCH = 12
  const LOST_M = 45 * scale
  let index = -1
  const distanceTo = (i, x, z) => (points[i][0] - x) ** 2 + (points[i][1] - z) ** 2
  const nearest = (x, z, from, to) => {
    let best = wrap(from, n)
    for (let i = from; i <= to; i += 1) if (distanceTo(wrap(i, n), x, z) < distanceTo(best, x, z)) best = wrap(i, n)
    return best
  }
  return {
    reset() { index = -1 },
    locate(x, z) {
      if (index >= 0) index = nearest(x, z, index - SEARCH, index + SEARCH)
      if (index < 0 || distanceTo(index, x, z) > LOST_M * LOST_M) index = nearest(x, z, 0, n - 1)
      const a = points[wrap(index - 1, n)]
      const b = points[wrap(index + 1, n)]
      const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      const offset = ((x - points[index][0]) * (b[1] - a[1]) - (z - points[index][1]) * (b[0] - a[0])) / length
      return { index, progress: index / n, offset: offset / scale, targetSpeed: speeds[index] }
    },
  }
}

const HALF_WIDTH_M = 0.45
const LIFT_M = 0.05
const VISIBLE_M = 230

const buildGeometry = (T, { points, speeds, scale }) => {
  const n = points.length
  const step = spacingOf(points) / scale
  const position = new Float32Array((n + 1) * 6)
  const guide = new Float32Array((n + 1) * 6)
  for (let i = 0; i <= n; i += 1) {
    const p = points[i % n]
    const a = points[wrap(i - 1, n)]
    const b = points[(i + 1) % n]
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
    const side = [(b[1] - a[1]) / length, -(b[0] - a[0]) / length]
    ;[-1, 1].forEach((edge, k) => {
      const reach = edge * HALF_WIDTH_M * scale
      position.set([p[0] + side[0] * reach, p[edge < 0 ? 2 : 4] + LIFT_M, p[1] + side[1] * reach], i * 6 + k * 3)
      guide.set([edge, i * step, speeds[i % n]], i * 6 + k * 3)
    })
  }
  const index = []
  for (let i = 0; i < n; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(position, 3))
  geometry.setAttribute('aGuide', new T.BufferAttribute(guide, 3))
  geometry.setIndex(index)
  return geometry
}

const LINE_START_M = 1.6 // the line fades in between one and about three of these ahead of the car

/** The visible ribbon. T holds the three.js classes of the game bundle. */
export function createRacingLine(T, data) {
  const uniforms = { uSpeed: { value: 0 }, uTime: { value: 0 }, uRange: { value: VISIBLE_M * data.scale }, uCar: { value: new T.Vector3() }, uAhead: { value: new T.Vector3(0, 0, 1) } }
  const material = new T.MeshBasicMaterial({
    color: 0xffffff, transparent: true, depthWrite: false, side: 2, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aGuide;\nvarying vec3 vGuide;\nvarying float vDepth;\nvarying vec3 vPlace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvGuide = aGuide;\nvDepth = -mvPosition.z;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSpeed;\nuniform float uTime;\nuniform float uRange;\nuniform vec3 uCar;\nuniform vec3 uAhead;\nvarying vec3 vPlace;\nvarying vec3 vGuide;\nvarying float vDepth;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', `
        float excess = uSpeed / max(vGuide.z, 1.0);
        vec3 calm = vec3(0.03, 0.72, 0.24);
        vec3 warn = vec3(1.0, 0.62, 0.02);
        vec3 brake = vec3(0.95, 0.03, 0.02);
        vec3 tint = mix(calm, warn, smoothstep(0.93, 1.02, excess));
        tint = mix(tint, brake, smoothstep(1.06, 1.2, excess));
        float across = abs(vGuide.x);
        float edge = 1.0 - smoothstep(0.78, 1.0, across);
        float arrow = fract((vGuide.y + across * 1.3) / 5.0 - uTime * 0.9);
        float chevron = smoothstep(0.0, 0.06, arrow) * (1.0 - smoothstep(0.42, 0.5, arrow));
        float far = 1.0 - smoothstep(uRange * 0.45, uRange, vDepth);
        // Nothing under or behind the car: the line starts in front of the nose.
        far *= smoothstep(1.0, 3.2, dot(vPlace - uCar, uAhead));
        vec4 diffuseColor = vec4( tint * 0.7, edge * far * mix(0.14, 0.5, chevron) );`)
  }
  material.customProgramCacheKey = () => 'f1s-racing-line-b217'
  const mesh = new T.Mesh(buildGeometry(T, data), material)
  mesh.name = 'racing-line'
  mesh.renderOrder = 4
  mesh.frustumCulled = false
  return {
    mesh,
    update(speed, seconds, car, heading, scale) {
      uniforms.uCar.value.copy(car)
      uniforms.uAhead.value.set(Math.sin(heading), 0, Math.cos(heading)).divideScalar(LINE_START_M * scale)
      uniforms.uSpeed.value = speed
      uniforms.uTime.value = seconds
    },
  }
}
