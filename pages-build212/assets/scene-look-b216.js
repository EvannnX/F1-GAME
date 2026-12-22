// What makes the picture look like a photo rather than a toy: a sky with a real ground under it, car materials that
// differ from each other, a soft shadow under every car, and roads and walls that catch some light.

const GROUND_COLOUR = [66, 64, 60] // sun-bleached asphalt and grass, seen from the car
const HORIZON_FADE = 0.03 // share of the picture's height over which the ground begins
const UNSET_ROUGHNESS = 0.6 // what a model has where its maker set nothing

/**
 * The sky picture as a canvas: its bright water becomes ground, so nothing is lit from below by it, and it is turned
 * until its sun stands where the light of the scene comes from.
 */
export function groundedSky(image, sun, sunInPicture = 0.5135, { near = GROUND_COLOUR, haze = GROUND_COLOUR.map((v, i) => v + [70, 78, 88][i]) } = {}) {
  const { width, height } = image
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const pen = canvas.getContext('2d')
  const wanted = Math.atan2(sun.z, sun.x) / (2 * Math.PI) + 0.5
  const shift = Math.round((((wanted - sunInPicture) % 1) + 1) % 1 * width)
  pen.drawImage(image, shift, 0)
  pen.drawImage(image, shift - width, 0)
  const horizon = height * 0.5
  const fade = pen.createLinearGradient(0, horizon - height * 0.008, 0, horizon + height * HORIZON_FADE)
  fade.addColorStop(0, `rgba(${haze},0)`)
  fade.addColorStop(0.3, `rgba(${haze},1)`)
  fade.addColorStop(1, `rgb(${near})`)
  pen.fillStyle = fade
  pen.fillRect(0, horizon - height * 0.008, width, height)
  return canvas
}

// First match wins. "plain" rules only touch materials the maker of the model left at the default.
const CAR_RULES = [
  { name: /tread|sidewall|tire_|tyre|rubber/i, roughness: 0.88, metalness: 0, clearcoat: 0, roughnessMap: null, metalnessMap: null },
  { name: /^livery_audi_01$|^boya$|dummy_decal/i, plain: true, roughness: 0.42, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.09 },
  { name: /^CAR_CHASSIS$|^DRIVER_COLOR$/, roughness: 0.55, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.12 },
  { name: /mirror|chrome|hub_nut|cockpit_metal|discs|pedals/i, plain: true, roughness: 0.28, metalness: 0.9 },
  { name: /carbon|generics|detail/i, plain: true, roughness: 0.46, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.2 },
  { name: /glass|lcd|revs|LED/, plain: true, roughness: 0.12, metalness: 0 },
  { name: /cinture|plastic|black/i, plain: true, roughness: 0.82, metalness: 0 },
]

const isPlain = (material) => Math.abs(material.roughness - UNSET_ROUGHNESS) < 0.01 && material.metalness === 0
const materialsOf = (root) => {
  const found = new Set()
  root.traverse((mesh) => mesh.isMesh && [mesh.material].flat().forEach((one) => one?.isMeshStandardMaterial && found.add(one)))
  return found
}

/** Logos are thin sheets just above the paint: they must not hide each other. */
export function layDecals(root) {
  for (const material of materialsOf(root)) {
    if (material.transparent) material.depthWrite = false
  }
}

/** Rubber, paint, carbon and metal each answer the light in their own way. */
export function finishCar(root) {
  layDecals(root)
  for (const material of materialsOf(root)) {
    const rule = CAR_RULES.find(({ name, plain }) => name.test(material.name) && (!plain || isPlain(material)))
    if (!rule) continue
    for (const key of ['roughness', 'metalness', 'clearcoat', 'clearcoatRoughness', 'roughnessMap', 'metalnessMap']) {
      if (rule[key] !== undefined && material[key] !== undefined) material[key] = rule[key]
    }
    material.needsUpdate = true
  }
}

const LEAVES_AND_GRASS = /prato|grass|erba|tree|bush|leaf|foliage|crowd|fence|wire|sand|gravel/i
const GLOSSY = /glass|glas|window|water|chrome|screen/i
const MATT_ROUGHNESS = 0.62
const ASPHALT = /tarmac|asph|asf|raceline|skid|^road|pit_?lane/i

// Rubber, patches and painted lines are sheets on the asphalt. Sheet and asphalt were simplified apart from each other, so in
// places the sheet lies a few centimetres too low and the road cuts it into dark triangles. It is therefore tested as if
// it lay this much higher; its place in the picture does not change. (polygonOffset has no effect with a logarithmic depth buffer.)
const SHEET_LIFT_M = 0.04
const FLAT_SHARE = 0.7
const NORMAL_SAMPLES = 200
// Along the line of sight a sheet that much higher is nearer by lift / height of the eye above it.
const SHEET_DEPTH = `#include <logdepthbuf_vertex>
  float eyeHeight = max(0.5, -dot(mvPosition.xyz, viewMatrix[1].xyz));
  vec4 raised = projectionMatrix * vec4(mvPosition.xyz * (1.0 - ${SHEET_LIFT_M} / eyeHeight), 1.0);
  #ifdef USE_LOGDEPTHBUF
    vFragDepth = 1.0 + raised.w;
  #else
    gl_Position.z = raised.z / raised.w * gl_Position.w;
  #endif`

function isFlat(mesh) {
  const normals = mesh.geometry?.getAttribute('normal')
  if (!normals) return false
  const up = mesh.matrixWorld.elements
  const step = Math.max(1, Math.floor(normals.count / NORMAL_SAMPLES))
  let flat = 0, samples = 0
  for (let i = 0; i < normals.count; i += step) {
    const [x, y, z] = [normals.getX(i), normals.getY(i), normals.getZ(i)]
    const turned = [0, 1, 2].map((row) => up[row] * x + up[4 + row] * y + up[8 + row] * z)
    if (Math.abs(turned[1]) > 0.8 * Math.hypot(...turned)) flat += 1
    samples += 1
  }
  return flat > FLAT_SHARE * samples
}

function laySheets(root) {
  root.updateMatrixWorld(true)
  const laid = new Set()
  root.traverse((mesh) => {
    if (!mesh.isMesh) return
    const sheets = [mesh.material].flat().filter((one) => one?.isMeshStandardMaterial && !laid.has(one)
      && (one.transparent || (one.polygonOffset && one.polygonOffsetFactor < 0)))
    if (!sheets.length || !isFlat(mesh)) return
    for (const material of sheets) {
      laid.add(material)
      const before = material.onBeforeCompile
      material.onBeforeCompile = (shader, renderer) => {
        before.call(material, shader, renderer)
        shader.vertexShader = shader.vertexShader.replace('#include <logdepthbuf_vertex>', SHEET_DEPTH)
      }
      material.customProgramCacheKey = () => 'road-sheet'
      material.needsUpdate = true
    }
  })
}

// Towards the sun a smooth road turns into one white sheet.
const GROUND_ROUGHNESS = 0.85
const GROUND_SPECULAR = 0.25

function flatMaterials(root) {
  const flat = new Set()
  root.traverse((mesh) => {
    if (mesh.isMesh && isFlat(mesh)) for (const material of [mesh.material].flat()) flat.add(material)
  })
  return flat
}

const DOUBLE_SIDE = 2
const AGAINST = 0.5

/** Calls `visit` with the corners of every face and how far each corner's normal agrees with the face, -1 to 1. */
function eachFace({ index, attributes: { position, normal } }, visit) {
  for (let i = 0; i + 2 < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2)
    const x = position.getX(a), y = position.getY(a), z = position.getZ(a)
    const ux = position.getX(b) - x, uy = position.getY(b) - y, uz = position.getZ(b) - z
    const vx = position.getX(c) - x, vy = position.getY(c) - y, vz = position.getZ(c) - z
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx
    const size = Math.sqrt(fx * fx + fy * fy + fz * fz)
    if (size === 0) continue
    const agree = (corner) => {
      const nx = normal.getX(corner), ny = normal.getY(corner), nz = normal.getZ(corner)
      return (fx * nx + fy * ny + fz * nz) / (size * Math.sqrt(nx * nx + ny * ny + nz * nz) || 1)
    }
    visit(i, a, b, c, agree(a), agree(b), agree(c))
  }
}

const isSplit = (...agree) => Math.max(...agree) > AGAINST && Math.min(...agree) < -AGAINST

/** Corners of one face whose normals point to opposite sides cancel each other out: turn them to the same side. */
function alignNormals(geometry) {
  const { normal } = geometry.attributes
  let hasSplit = false
  eachFace(geometry, (i, a, b, c, ka, kb, kc) => { hasSplit ||= isSplit(ka, kb, kc) })
  if (!hasSplit) return
  // Joined corners form groups; `flipped` says whether a corner points the other way than the head of its group.
  const head = Int32Array.from({ length: normal.count }, (_, i) => i)
  const flipped = new Uint8Array(normal.count)
  const find = (corner) => {
    let at = corner, turn = 0
    while (head[at] !== at) { turn ^= flipped[at]; at = head[at] }
    for (let i = corner, left = turn; head[i] !== i;) {
      const next = head[i], own = flipped[i]
      head[i] = at
      flipped[i] = left
      left ^= own
      i = next
    }
    return [at, turn]
  }
  const join = (a, b, ka, kb) => {
    if (Math.abs(ka) < AGAINST || Math.abs(kb) < AGAINST) return
    const [ha, ta] = find(a), [hb, tb] = find(b)
    if (ha === hb) return
    head[hb] = ha
    flipped[hb] = ta ^ tb ^ (ka * kb < 0 ? 1 : 0)
  }
  eachFace(geometry, (i, a, b, c, ka, kb, kc) => {
    join(a, b, ka, kb)
    join(b, c, kb, kc)
    join(a, c, ka, kc)
  })
  for (let i = 0; i < normal.count; i += 1) {
    if (find(i)[1]) normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i))
  }
  normal.needsUpdate = true
}

/** A face wound against its own normals is lit from behind whichever side one looks at, so it is black: turn it round. */
function turnFaces(geometry) {
  const { index } = geometry
  let turned = 0
  eachFace(geometry, (i, a, b, c, ka, kb, kc) => {
    if (ka + kb + kc >= -3 * AGAINST) return
    index.setX(i + 1, c)
    index.setX(i + 2, b)
    turned += 1
  })
  if (turned > 0) index.needsUpdate = true
}

/** Mends the black faces of the track models. Done once per mesh while loading; costs nothing during the race. */
export function mendFaces(meshes) {
  const seenFromBothSides = ({ isMesh, geometry, material }) =>
    isMesh && geometry.index && geometry.attributes.normal && [material].flat().every((one) => one?.side === DOUBLE_SIDE)
  const geometries = new Set(meshes.filter(seenFromBothSides).map(({ geometry }) => geometry))
  geometries.forEach(alignNormals)
  geometries.forEach(turnFaces)
}

/** The track models switch reflections off almost everywhere, which leaves flat paper colours. */
export function finishTrack(root, { roughness = GROUND_ROUGHNESS, specular = GROUND_SPECULAR } = {}) {
  const meshes = []
  root.traverse((one) => meshes.push(one))
  mendFaces(meshes)
  laySheets(root)
  const ground = flatMaterials(root)
  for (const material of materialsOf(root)) {
    // Dry roads and painted walls are no mirrors, whatever the model says.
    if (!GLOSSY.test(material.name) && material.roughness < MATT_ROUGHNESS) {
      material.roughness = MATT_ROUGHNESS
      material.roughnessMap = null
      material.needsUpdate = true
    }
    if (ground.has(material) && !GLOSSY.test(material.name)) {
      material.roughness = LEAVES_AND_GRASS.test(material.name) ? Math.max(material.roughness, GROUND_ROUGHNESS) : roughness
      if (material.specularIntensity !== undefined) material.specularIntensity = LEAVES_AND_GRASS.test(material.name) ? GROUND_SPECULAR : specular
      material.needsUpdate = true
      continue
    }
    if (material.specularIntensity === undefined || material.transparent || material.alphaTest > 0) continue
    if (LEAVES_AND_GRASS.test(material.name)) continue
    const isAsphalt = ASPHALT.test(material.name)
    material.specularIntensity = Math.max(material.specularIntensity, isAsphalt ? 0.6 : 0.4)
    material.roughness = Math.min(material.roughness, isAsphalt ? 0.8 : 0.78)
    material.needsUpdate = true
  }
}

let shadowPicture = null

function drawContactShadow() {
  const [width, height] = [64, 160]
  const canvas = Object.assign(document.createElement('canvas'), { width, height })
  const pen = canvas.getContext('2d')
  const picture = pen.createImageData(width, height)
  const smooth = (low, high, x) => { const t = Math.min(1, Math.max(0, (x - low) / (high - low))); return t * t * (3 - 2 * t) }
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const across = Math.abs((x + 0.5) / width * 2 - 1), along = Math.abs((y + 0.5) / height * 2 - 1)
    const body = (1 - smooth(0.5, 1, across)) * (1 - smooth(0.72, 1, along))
    picture.data[(y * width + x) * 4 + 3] = Math.round(255 * body)
  }
  pen.putImageData(picture, 0, 0)
  return canvas
}

/** The dark under a car, where no light from the sky arrives. */
export function createContactShadow(T, { width = 2.35, length = 5.9, height = 0.025 } = {}) {
  shadowPicture ??= new T.CanvasTexture(drawContactShadow())
  const geometry = new T.BufferGeometry()
  const [x, z] = [width / 2, length / 2]
  geometry.setAttribute('position', new T.BufferAttribute(new Float32Array([-x, 0, z, x, 0, z, x, 0, -z, -x, 0, -z]), 3))
  geometry.setAttribute('uv', new T.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
  geometry.setIndex([0, 1, 2, 0, 2, 3])
  const material = new T.MeshBasicMaterial({
    color: 0x000000, map: shadowPicture, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'car-contact-shadow'
  mesh.position.y = height
  mesh.renderOrder = 5
  return mesh
}

/** Last step on the finished picture: a little contrast, calmer colours, darker corners and fine grain. */
export const GRADE = {
  uniforms: {
    tDiffuse: { value: null }, contrast: { value: 0.35 }, saturation: { value: 0.9 },
    vignetteStrength: { value: 0.16 }, grain: { value: 0.018 }, warmth: { value: 0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float contrast, saturation, vignetteStrength, grain, warmth;
    varying vec2 vUv;
    void main() {
      vec3 color = clamp( texture2D( tDiffuse, vUv ).rgb, 0.0, 1.0 );
      float luma = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
      color = mix( vec3( luma ), color, saturation );
      color = clamp( color, 0.0, 1.0 );
      color = mix( color, color * color * ( 3.0 - 2.0 * color ), contrast );
      // Warm lights, slightly cool shadows.
      color *= mix( vec3( 1.0 ), mix( vec3( 0.95, 0.98, 1.06 ), vec3( 1.06, 1.0, 0.88 ), smoothstep( 0.05, 0.6, luma ) ), warmth );
      color *= mix( 1.0 - vignetteStrength, 1.0, smoothstep( 0.82, 0.24, distance( vUv, vec2( 0.5 ) ) ) );
      float noise = fract( sin( dot( gl_FragCoord.xy, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5;
      gl_FragColor = vec4( color + noise * grain, 1.0 );
    }`,
}
