// Rear lights of every car: LED red that flashes hard on and off while the car harvests energy,
// and a dark red lens while it is under power.
// `T` carries the Three.js classes of the main bundle: Mesh, BufferGeometry, BufferAttribute,
// MeshStandardMaterial, Matrix4, Vector3, Box3.

const FLASH_PERIOD_MS = 220 // about 4.5 flashes a second
const FLASH_ON_MS = 110

// Linear light. Kept below 1 on purpose: the game tone maps (ACES) after the frame is drawn,
// which turns a brighter red into orange. It also stays under the bloom threshold, so no glow.
const LED_RED = [0.85, 0, 0]
const LENS_RED = [0.07, 0.006, 0.01]
const DARK = [0, 0, 0]
const LENS_ROUGHNESS = 0.3

// Meshes that are lamps as a whole, by material name: Audi / FOM, Red Bull, Ferrari, Mercedes race.
// The Audi and Ferrari meshes include the two strips on the rear wing endplates.
const LAMP_MATERIALS = new Set(['rear_light', 'baked_REAR_LIGHT', 'ERS_LIGHTS', 'GlassLight'])

// Lenses that are part of a bigger mesh. Their faces are the only ones of that material inside these
// limits, so they can be cut out. The limits are values of the model files and do not depend on
// where the car stands.
const LENS_CUTS = [
  // Red Bull, both models: the panel in the frame of the crash structure. It covers the modelled LEDs.
  { material: 'GEARBOX', attribute: 'position', min: [-0.24, -0.9902, -0.28], max: [0.24, -0.988, -0.02] },
  // Mercedes, race model: the glass over the LEDs and the two endplate lights, all facing the rear.
  { material: 'Glass', attribute: 'position', min: [-1, 1.65, -1], max: [1, 1.67, 1] },
  // Mercedes, detailed model: one painted mesh, the LEDs are a drawing in its texture.
  { material: 'Body', attribute: 'uv', min: [0.0626, 0.97585], max: [0.0764, 0.9968] },
]

// LED strips on the trailing edges of the rear wing endplates, in metres on the 5 m car
// (+Z forward, +Y up). Every car gets the same ones, on the edge measured from its own endplate.
// The strip is a slim cover around the edge: 13 mm wide at the back, closing onto the plate in front.
const STRIP = { bottom: 0.58, top: 0.785, steps: 6, minSide: 0.38, maxSide: 0.66, behind: -2.38, edgeDepth: 0.005 }
const STRIP_SECTION = [[-0.0065, -0.003], [0.0065, -0.003], [0.0065, 0.006], [0.001, 0.016], [-0.001, 0.016], [-0.0065, 0.006]]
// The Mercedes race model already has wide endplate lights, cut from its glass.
const HAS_ENDPLATE_LIGHTS = 'GlassLight'

// A material of its own for every lamp: opponents share theirs between clones.
function createLampMaterial(T, original) {
  const material = new T.MeshStandardMaterial({ side: original.side, toneMapped: false })
  material.name = original.name || 'rear-light'
  return material
}

// Only uniforms change here, so a flash never compiles a shader or allocates.
// Lit: a black metal with emission, so daylight cannot wash the red out.
function setLit(material, isLit) {
  material.color.setRGB(...(isLit ? DARK : LENS_RED))
  material.emissive.setRGB(...(isLit ? LED_RED : DARK))
  material.metalness = isLit ? 1 : 0
  material.roughness = isLit ? 1 : LENS_ROUGHNESS
}

function withIndex(T, source, index) {
  const geometry = new T.BufferGeometry()
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
  geometry.setIndex(index)
  return geometry
}

function splitFaces(geometry, { attribute, min, max }) {
  const values = geometry.getAttribute(attribute)
  const index = geometry.index
  const lamp = []
  const body = []
  if (!index || !values) return { lamp, body }
  const isLampCorner = (i) => min.every((low, axis) => {
    const value = values.getComponent(i, axis)
    return value >= low && value <= max[axis]
  })
  for (let start = 0; start < index.count; start += 3) {
    const face = [index.getX(start), index.getX(start + 1), index.getX(start + 2)]
    const target = face.every(isLampCorner) ? lamp : body
    target.push(...face)
  }
  return { lamp, body }
}

// The whole mesh is a lamp: give it the lamp material.
function replaceLamp(T, mesh) {
  const original = mesh.material
  const material = createLampMaterial(T, original)
  mesh.material = material
  return {
    material,
    restore() {
      mesh.material = original
      material.dispose()
    },
  }
}

// The lens is part of a bigger mesh: move its faces to a mesh of their own, in the same place.
function cutLamp(T, mesh, cut) {
  const faces = splitFaces(mesh.geometry, cut)
  if (faces.lamp.length === 0) return null
  const original = mesh.geometry
  const body = withIndex(T, original, faces.body)
  const material = createLampMaterial(T, mesh.material)
  const lamp = new T.Mesh(withIndex(T, original, faces.lamp), material)
  lamp.name = 'rear-light'
  mesh.geometry = body
  mesh.add(lamp)
  return {
    material,
    restore() {
      mesh.remove(lamp)
      mesh.geometry = original
      body.dispose()
      lamp.geometry.dispose()
      material.dispose()
    },
  }
}

function findLamps(T, root) {
  const meshes = []
  root.traverse((object) => object.isMesh && meshes.push(object))
  return meshes.flatMap((mesh) => {
    const name = mesh.material?.name
    if (LAMP_MATERIALS.has(name)) return [replaceLamp(T, mesh)]
    const cut = LENS_CUTS.find(({ material }) => material === name)
    const lamp = cut ? cutLamp(T, mesh, cut) : null
    return lamp ? [lamp] : []
  })
}

// Triangles of the car around the rear wing endplates, in the space the car model is placed in.
function endplateTriangles(T, root, meshes) {
  const toCar = new T.Matrix4()
  if (root.parent) toCar.copy(root.parent.matrixWorld).invert()
  return meshes.flatMap((mesh) => {
    const matrix = new T.Matrix4().multiplyMatrices(toCar, mesh.matrixWorld)
    const { index, attributes: { position } } = mesh.geometry
    if (!index || new T.Box3().setFromBufferAttribute(position).applyMatrix4(matrix).min.z > STRIP.behind) return []
    const points = Array.from({ length: position.count }, (_, i) => new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix))
    const isNear = ({ x, z }) => z < STRIP.behind && Math.abs(x) > STRIP.minSide && Math.abs(x) < STRIP.maxSide
    const triangles = []
    for (let start = 0; start < index.count; start += 3) {
      const corners = [0, 1, 2].map((corner) => points[index.getX(start + corner)])
      if (corners.some(isNear)) triangles.push(corners)
    }
    return triangles
  })
}

// Middle of the trailing edge at a height: where the triangles cross it, the rearmost few millimetres.
function trailingEdgeAt(triangles, side, y) {
  const crossings = []
  for (const corners of triangles) {
    for (let i = 0; i < 3; i++) {
      const a = corners[i]
      const b = corners[(i + 1) % 3]
      if ((a.y < y) === (b.y < y)) continue
      const t = (y - a.y) / (b.y - a.y)
      const x = a.x + (b.x - a.x) * t
      if (x * side > STRIP.minSide && x * side < STRIP.maxSide) crossings.push({ x, z: a.z + (b.z - a.z) * t })
    }
  }
  const z = crossings.reduce((rear, crossing) => Math.min(rear, crossing.z), Infinity)
  const across = crossings.filter((crossing) => crossing.z < z + STRIP.edgeDepth).map((crossing) => crossing.x)
  return z < STRIP.behind ? { x: (Math.min(...across) + Math.max(...across)) / 2, y, z } : null
}

// Corners of the strip section at one point of the edge, square to the edge as seen from behind.
function sectionAt(edge, i) {
  const from = edge[Math.max(0, i - 1)]
  const to = edge[Math.min(edge.length - 1, i + 1)]
  const length = Math.hypot(to.x - from.x, to.y - from.y)
  const across = { x: (to.y - from.y) / length, y: (from.x - to.x) / length }
  return STRIP_SECTION.map(([width, depth]) => [edge[i].x + across.x * width, edge[i].y + across.y * width, edge[i].z + depth])
}

function stripGeometry(T, edge, toRoot) {
  const sections = edge.map((_, i) => sectionAt(edge, i))
  const sides = STRIP_SECTION.length
  const walls = sections.slice(1).flatMap((upper, i) => upper.flatMap((_, k) => {
    const next = (k + 1) % sides
    const lower = sections[i]
    return [lower[k], lower[next], upper[next], lower[k], upper[next], upper[k]]
  }))
  const caps = [sections[0], sections.at(-1)].flatMap((ring) => ring.slice(2).flatMap((corner, k) => [ring[0], ring[k + 1], corner]))
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array([...walls, ...caps].flat()), 3))
  geometry.applyMatrix4(toRoot)
  geometry.computeVertexNormals()
  return geometry
}

function addStrip(T, root, triangles, side) {
  const height = (STRIP.top - STRIP.bottom) / STRIP.steps
  const edge = Array.from({ length: STRIP.steps + 1 }, (_, i) => trailingEdgeAt(triangles, side, STRIP.bottom + height * i))
  if (edge.includes(null)) return null
  const material = createLampMaterial(T, { side: 2 })
  const strip = new T.Mesh(stripGeometry(T, edge, new T.Matrix4().copy(root.matrix).invert()), material)
  strip.name = 'rear-light-strip'
  root.add(strip)
  return {
    material,
    restore() {
      root.remove(strip)
      strip.geometry.dispose()
      material.dispose()
    },
  }
}

function addEndplateStrips(T, root) {
  const meshes = []
  root.updateMatrixWorld(true)
  root.traverse((object) => object.isMesh && meshes.push(object))
  if (meshes.some((mesh) => mesh.material?.name === HAS_ENDPLATE_LIGHTS)) return []
  const triangles = endplateTriangles(T, root, meshes)
  return [1, -1].map((side) => addStrip(T, root, triangles, side)).filter(Boolean)
}

export function createRearLights(T, root, { carId } = {}) {
  const strips = addEndplateStrips(T, root) // first, so it measures the car as it came
  const lamps = [...findLamps(T, root), ...strips]
  if (lamps.length === 0) console.warn(`[F1S] no rear light found on car "${carId ?? root.name}"`)

  let isLit = false
  let flashStart = null // a flash starts bright at the moment harvesting starts
  lamps.forEach((lamp) => setLit(lamp.material, false))

  const isOnAt = (timeMs) => {
    if (flashStart === null || timeMs < flashStart) flashStart = timeMs
    return (timeMs - flashStart) % FLASH_PERIOD_MS < FLASH_ON_MS
  }

  return {
    lampCount: lamps.length,
    update(timeMs, isHarvesting) {
      if (!isHarvesting) flashStart = null
      const shouldBeLit = Boolean(isHarvesting) && isOnAt(timeMs)
      if (shouldBeLit === isLit) return
      isLit = shouldBeLit
      for (const lamp of lamps) setLit(lamp.material, isLit)
    },
    dispose() {
      lamps.forEach((lamp) => lamp.restore())
    },
  }
}
