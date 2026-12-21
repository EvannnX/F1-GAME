// The car-selection room: a dark pit garage with LED ceiling bars, a wall screen and a polished floor.
// Everything is built in code, so the room adds no model or image downloads.
// `T` carries the Three.js classes of the main bundle.

const ROOM = { width: 25, back: -11.5, front: 14, height: 4.6 }
const ROOM_YAW = 0.43 // the car stands at an angle to the back wall
const ADDITIVE = 2
const REPEAT = 1000
const LINEAR_MIPMAP_LINEAR = 1008
const HALF_FLOAT = 1016
const LIFT = 0.045
const MIN_LED_LIGHTNESS = 0.3
const KEY_LIGHT = 1.7
const POWER_ON_MS = 1100
const CAMERA_MOVE_MS = 1300
const FUN_ACCENT = '#f0a31c'
const NEUTRAL_LED = '#eef4ff'
const FONT = '"Helvetica Neue", "PingFang SC", Arial, sans-serif'

const clamp01 = (value) => Math.min(1, Math.max(0, value))
const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3

/* ---------- painted textures ---------- */

function paint(T, width, height, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d'), width, height)
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = 'srgb'
  texture.anisotropy = 4
  return texture
}

// Graphite wall panels, lit from the LED strip along the top edge.
function drawWall(panels) {
  return (g, w, h) => {
    const base = g.createLinearGradient(0, 0, 0, h)
    base.addColorStop(0, '#8d97a6')
    base.addColorStop(0.14, '#4b525d')
    base.addColorStop(0.5, '#272b32')
    base.addColorStop(1, '#14161a')
    g.fillStyle = base
    g.fillRect(0, 0, w, h)
    const step = w / panels
    for (let i = 0; i < panels; i++) {
      const sheen = g.createLinearGradient(i * step, 0, (i + 1) * step, 0)
      sheen.addColorStop(0, 'rgba(255,255,255,.05)')
      sheen.addColorStop(0.5, 'rgba(255,255,255,0)')
      sheen.addColorStop(1, 'rgba(0,0,0,.16)')
      g.fillStyle = sheen
      g.fillRect(i * step, 0, step, h)
      g.fillStyle = 'rgba(0,0,0,.75)'
      g.fillRect(i * step - 1.5, 0, 3, h)
      g.fillStyle = 'rgba(255,255,255,.07)'
      g.fillRect(i * step + 1.5, 0, 1, h)
    }
    g.fillStyle = 'rgba(0,0,0,.6)'
    g.fillRect(0, h * 0.74, w, 3)
    g.fillStyle = 'rgba(0,0,0,.28)'
    g.fillRect(0, h * 0.74, w, h * 0.26)
  }
}

function drawCeiling(bars) {
  return (g, w, h) => {
    g.fillStyle = '#08090b'
    g.fillRect(0, 0, w, h)
    for (const x of bars) {
      const at = (x / ROOM.width + 0.5) * w
      const glow = g.createLinearGradient(at - w * 0.075, 0, at + w * 0.075, 0)
      glow.addColorStop(0, 'rgba(150,170,200,0)')
      glow.addColorStop(0.5, 'rgba(170,188,215,.42)')
      glow.addColorStop(1, 'rgba(150,170,200,0)')
      g.fillStyle = glow
      g.fillRect(at - w * 0.075, 0, w * 0.15, h)
    }
    g.fillStyle = 'rgba(0,0,0,.7)'
    for (let i = 1; i < 10; i++) g.fillRect(0, (i / 10) * h - 5, w, 10)
  }
}

// Closed roller door, seen when the view turns to the rear of the car.
function drawDoor(g, w, h) {
  const slats = 22
  for (let i = 0; i < slats; i++) {
    const y = (i / slats) * h
    const slat = g.createLinearGradient(0, y, 0, y + h / slats)
    const top = 1 - i / slats
    slat.addColorStop(0, `rgb(${Math.round(64 + 60 * top)},${Math.round(70 + 63 * top)},${Math.round(80 + 68 * top)})`)
    slat.addColorStop(0.8, `rgb(${Math.round(30 + 30 * top)},${Math.round(33 + 32 * top)},${Math.round(39 + 35 * top)})`)
    slat.addColorStop(1, '#08090b')
    g.fillStyle = slat
    g.fillRect(0, y, w, h / slats + 1)
  }
}

function drawFloor(g, w, h) {
  g.fillStyle = '#0d0f12'
  g.fillRect(0, 0, w, h)
  g.strokeStyle = 'rgba(0,0,0,.9)'
  g.lineWidth = 2
  g.strokeRect(0, 0, w, h)
}

function drawContactShadow(g, w, h) {
  g.clearRect(0, 0, w, h)
  g.filter = `blur(${Math.round(w * 0.07)}px)`
  g.fillStyle = 'rgba(0,0,0,.95)'
  g.fillRect(w * 0.24, h * 0.14, w * 0.52, h * 0.72)
}

function drawTyreShadow(g, w, h) {
  g.clearRect(0, 0, w, h)
  g.filter = `blur(${Math.round(w * 0.09)}px)`
  g.fillStyle = '#000'
  g.fillRect(w * 0.22, h * 0.26, w * 0.56, h * 0.48)
}

function drawGlow(g, w, h) {
  const glow = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2)
  glow.addColorStop(0, 'rgba(255,255,255,.55)')
  glow.addColorStop(0.35, 'rgba(255,255,255,.16)')
  glow.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = glow
  g.fillRect(0, 0, w, h)
}

function drawTyre(band) {
  return (g, w) => {
    const c = w / 2
    const disc = (radius, color) => { g.fillStyle = color; g.beginPath(); g.arc(c, c, radius * c, 0, 7); g.fill() }
    disc(1, '#131417')
    disc(0.9, '#1b1c20')
    g.strokeStyle = band
    g.lineWidth = w * 0.035
    for (const start of [0.35, 0.35 + Math.PI]) { g.beginPath(); g.arc(c, c, c * 0.8, start, start + 2.2); g.stroke() }
    disc(0.6, '#08090a')
    disc(0.55, '#26292f')
    g.strokeStyle = '#4a4f59'
    g.lineWidth = w * 0.02
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2
      g.beginPath(); g.moveTo(c + Math.cos(a) * c * 0.14, c + Math.sin(a) * c * 0.14); g.lineTo(c + Math.cos(a) * c * 0.52, c + Math.sin(a) * c * 0.52); g.stroke()
    }
    disc(0.13, '#8d939e')
  }
}

function drawTelemetry(seed) {
  return (g, w, h) => {
    g.fillStyle = '#070b12'
    g.fillRect(0, 0, w, h)
    g.strokeStyle = 'rgba(120,150,190,.16)'
    g.lineWidth = 1
    for (let i = 1; i < 8; i++) { g.beginPath(); g.moveTo(0, (i / 8) * h); g.lineTo(w, (i / 8) * h); g.stroke() }
    const trace = (color, base, size, speed) => {
      g.strokeStyle = color
      g.lineWidth = 3
      g.beginPath()
      for (let x = 0; x <= w; x += 4) {
        const t = x / w * 6.28 * speed + seed
        g.lineTo(x, (base + size * (Math.sin(t) * 0.6 + Math.sin(t * 2.7 + seed) * 0.4)) * h)
      }
      g.stroke()
    }
    trace('#e9eef7', 0.26, 0.14, 1.6)
    trace('#e0263a', 0.55, 0.09, 2.6)
    trace('#39c6b4', 0.8, 0.08, 3.4)
  }
}

// The wall screen carries the name of the selected car.
function drawScreen(g, w, h, { mark, accent }) {
  const base = g.createLinearGradient(0, 0, w, h)
  base.addColorStop(0, '#0b0d12')
  base.addColorStop(1, '#14171e')
  g.globalAlpha = 1
  g.fillStyle = base
  g.fillRect(0, 0, w, h)
  g.save()
  g.beginPath()
  g.moveTo(w * 0.7, 0); g.lineTo(w, 0); g.lineTo(w, h); g.lineTo(w * 0.6, h)
  g.clip()
  const wash = g.createLinearGradient(w * 0.6, 0, w, 0)
  wash.addColorStop(0, accent)
  wash.addColorStop(1, '#0b0d12')
  g.globalAlpha = 0.85
  g.fillStyle = wash
  g.fillRect(w * 0.6, 0, w * 0.4, h)
  g.restore()
  g.textBaseline = 'middle'
  g.textAlign = 'center'
  let size = h * 0.62
  const font = () => `italic 900 ${Math.round(size)}px ${FONT}`
  g.font = font()
  const room = w * 0.86
  if (g.measureText(mark).width > room) { size *= room / g.measureText(mark).width; g.font = font() }
  g.fillStyle = '#f4f6fa'
  g.fillText(mark, w / 2, h * 0.53)
}

/* ---------- room ---------- */

function buildEnvironment(T, renderer) {
  const scene = new T.Scene()
  const box = new T.BoxGeometry()
  const materials = []
  const add = (level, size, position, tint = '#ffffff') => {
    const material = new T.MeshBasicMaterial({ side: 2 })
    material.color.set(tint).multiplyScalar(level)
    materials.push(material)
    const mesh = new T.Mesh(box, material)
    mesh.scale.set(...size)
    mesh.position.set(...position)
    scene.add(mesh)
  }
  add(0.13, [40, 16, 40], [0, 6, 0], '#cfd9ea')
  add(0.02, [39, 0.2, 39], [0, -1.6, 0])
  for (const x of [-6.4, -3.2, 0, 3.2, 6.4]) add(9, [0.5, 0.1, 22], [x, 7, 0], '#f2f6ff')
  add(3.6, [0.1, 3, 14], [-15, 3.6, 2], '#dfeaff')
  add(3.4, [0.1, 3, 14], [15, 3.4, -1], '#fff1e2')
  add(3, [16, 3.2, 0.1], [2, 4, 16])
  add(1.6, [14, 0.5, 0.1], [0, 5, -15], '#dfeaff')
  const generator = new T.PMREMGenerator(renderer)
  const target = generator.fromScene(scene, 0.03)
  generator.dispose()
  box.dispose()
  for (const material of materials) material.dispose()
  return target
}

function buildFloorMaterial(T, mirror, map) {
  const material = new T.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0, envMapIntensity: 0.12 })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mirror.uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uMirrorMatrix;\nvarying vec4 vMirrorUv;\nvarying vec3 vFloorPosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec4 floorWorld = modelMatrix * vec4(position, 1.0);\nvFloorPosition = floorWorld.xyz;\nvMirrorUv = uMirrorMatrix * floorWorld;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
uniform sampler2D uMirrorMap;
uniform float uMirrorStrength;
uniform vec2 uMirrorTexel;
varying vec4 vMirrorUv;
varying vec3 vFloorPosition;`)
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
{
  vec2 mirrorUv = vMirrorUv.xy / vMirrorUv.w;
  vec3 toEye = normalize(cameraPosition - vFloorPosition);
  float grazing = pow(1.0 - clamp(toEye.y, 0.0, 1.0), 3.0);
  vec3 mirrored = vec3(0.0);
  float spin = 6.28318 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  for (int i = 0; i < 16; i++) {
    float angle = float(i) * 2.39996 + spin;
    float reach = sqrt((float(i) + 0.5) / 16.0);
    vec2 offset = vec2(cos(angle), 2.0 * sin(angle)) * reach * 3.6;
    mirrored += min(textureLod(uMirrorMap, mirrorUv + offset * uMirrorTexel, 1.5).rgb, vec3(1.5));
  }
  gl_FragColor.rgb += mirrored / 16.0 * uMirrorStrength * mix(0.24, 0.85, grazing);
}`)
  }
  material.customProgramCacheKey = () => 'garage-floor'
  return material
}

function createMirror(T) {
  const target = new T.WebGLRenderTarget(512, 288, { type: HALF_FLOAT, samples: 4, generateMipmaps: true, minFilter: LINEAR_MIPMAP_LINEAR })
  const camera = new T.PerspectiveCamera()
  const texel = new T.Vector2(1 / 512, 1 / 288)
  const uniforms = {
    uMirrorMap: { value: target.texture },
    uMirrorMatrix: { value: new T.Matrix4() },
    uMirrorStrength: { value: 1 },
    uMirrorTexel: { value: texel },
  }
  const look = new T.Vector3()
  return {
    target, uniforms,
    resize(width, height, ratio) {
      const w = Math.max(64, Math.round(width * ratio))
      const h = Math.max(64, Math.round(height * ratio))
      target.setSize(w, h)
      texel.set(1 / w, 1 / h)
    },
    // Renders the room as seen from below the floor; the floor shader samples the result.
    render(renderer, scene, source, floorParts) {
      source.updateMatrixWorld()
      source.getWorldDirection(look)
      camera.position.setFromMatrixPosition(source.matrixWorld)
      look.add(camera.position)
      camera.position.y *= -1
      look.y *= -1
      camera.up.set(0, -1, 0)
      camera.lookAt(look)
      camera.updateMatrixWorld()
      camera.projectionMatrix.copy(source.projectionMatrix)
      uniforms.uMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
        .multiply(camera.projectionMatrix).multiply(camera.matrixWorldInverse)
      for (const part of floorParts) part.visible = false
      renderer.setRenderTarget(target)
      renderer.clear()
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
      for (const part of floorParts) part.visible = true
    },
  }
}

function buildRoom(T, mirror) {
  const room = new T.Group()
  room.rotation.y = ROOM_YAW
  const resources = new Set()
  const keep = (item) => { resources.add(item); return item }
  const floorParts = []
  const neutral = [] // { material, color, level, delay }
  const accents = []
  const plane = keep(new T.PlaneGeometry())
  const box = keep(new T.BoxGeometry())
  const depth = ROOM.front - ROOM.back
  const middle = (ROOM.front + ROOM.back) / 2

  const put = (geometry, material, size, position, rotation = [0, 0, 0], parent = room) => {
    const mesh = new T.Mesh(geometry, material)
    mesh.scale.set(...size)
    mesh.position.set(...position)
    mesh.rotation.set(...rotation)
    parent.add(mesh)
    return mesh
  }
  const basic = (options) => keep(new T.MeshBasicMaterial(options))
  const led = (list, level, delay = 0, options = {}) => {
    const material = basic(options)
    list.push({ material, level, delay })
    return material
  }

  // Shell. Planes face inwards, so the room never blocks the view from outside.
  const bars = [-8.4, -4.2, 0, 4.2, 8.4]
  const wallMap = keep(paint(T, 2048, 420, drawWall(12)))
  const ceilingMap = keep(paint(T, 1024, 1024, drawCeiling(bars)))
  const wall = led(neutral, 1, 0.1, { map: wallMap })
  put(plane, wall, [ROOM.width, ROOM.height, 1], [0, ROOM.height / 2, ROOM.back])
  put(plane, wall, [depth, ROOM.height, 1], [-ROOM.width / 2, ROOM.height / 2, middle], [0, Math.PI / 2, 0])
  put(plane, wall, [depth, ROOM.height, 1], [ROOM.width / 2, ROOM.height / 2, middle], [0, -Math.PI / 2, 0])
  put(plane, wall, [ROOM.width, ROOM.height, 1], [0, ROOM.height / 2, ROOM.front], [0, Math.PI, 0])
  put(plane, led(neutral, 1, 0, { map: ceilingMap }), [ROOM.width, depth, 1], [0, ROOM.height, middle], [Math.PI / 2, 0, 0])

  // Ceiling bars come on one after another.
  bars.forEach((x, i) => put(box, led(neutral, 7, 0.08 * Math.abs(i - 2)), [0.2, 0.08, depth - 1.5], [x, ROOM.height - 0.06, middle]))

  // Light strips on the walls with a soft halo.
  const glowMap = keep(paint(T, 128, 128, drawGlow))
  const halo = (list, level, delay) => led(list, level, delay, { map: glowMap, transparent: true, blending: ADDITIVE, depthWrite: false })
  put(box, led(neutral, 6, 0.2), [ROOM.width, 0.05, 0.05], [0, ROOM.height - 0.32, ROOM.back + 0.06])
  put(plane, halo(neutral, 0.8, 0.2), [ROOM.width * 1.1, 2.4, 1], [0, ROOM.height - 0.32, ROOM.back + 0.08])
  const slot = led(accents, 1.9, 0.45)
  const slotHalo = halo(accents, 1.5, 0.45)
  for (const x of [-11.3, -7.3, 7.3, 11.3]) {
    put(box, slot, [0.07, 3.3, 0.05], [x, 2.35, ROOM.back + 0.05])
    put(plane, slotHalo, [2.6, 5.4, 1], [x, 2.35, ROOM.back + 0.09])
  }
  for (const z of [-4, 1, 6]) for (const side of [-1, 1]) {
    put(box, slot, [0.05, 3.3, 0.07], [side * (ROOM.width / 2 - 0.05), 2.35, z])
    put(plane, slotHalo, [2.6, 5.4, 1], [side * (ROOM.width / 2 - 0.09), 2.35, z], [0, -side * Math.PI / 2, 0])
  }

  // Roller door opposite the screen, framed in light.
  const doorZ = ROOM.front - 0.05
  put(plane, led(neutral, 1, 0.3, { map: keep(paint(T, 64, 512, drawDoor)) }), [13, 3.7, 1], [0, 1.85, doorZ], [0, Math.PI, 0])
  const doorFrame = led(neutral, 5, 0.3)
  put(box, doorFrame, [13.1, 0.05, 0.05], [0, 3.74, doorZ - 0.03])
  for (const side of [-1, 1]) {
    put(box, doorFrame, [0.05, 3.74, 0.05], [side * 6.55, 1.87, doorZ - 0.03])
    put(box, slot, [0.07, 3.3, 0.05], [side * 9.4, 2.35, doorZ])
    put(plane, slotHalo, [2.6, 5.4, 1], [side * 9.4, 2.35, doorZ - 0.04], [0, Math.PI, 0])
  }

  // Wall screen.
  const screenCanvas = document.createElement('canvas')
  screenCanvas.width = 1536
  screenCanvas.height = 384
  const screenMap = keep(new T.CanvasTexture(screenCanvas))
  screenMap.colorSpace = 'srgb'
  screenMap.anisotropy = 4
  const frame = keep(new T.MeshStandardMaterial({ color: '#0a0b0d', roughness: 0.35, metalness: 0.7 }))
  put(box, frame, [9.4, 2.46, 0.16], [-0.4, 2.62, ROOM.back + 0.1])
  put(plane, led(neutral, 1.15, 0.6, { map: screenMap }), [9.2, 2.3, 1], [-0.4, 2.62, ROOM.back + 0.2])

  buildProps(T, { put, keep, led, neutral, accents, plane, box, frame })

  // Polished floor with a painted bay around the car.
  const floorMap = keep(paint(T, 512, 512, drawFloor))
  floorMap.wrapS = floorMap.wrapT = REPEAT
  floorMap.repeat.set(ROOM.width / 3.2, depth / 3.2)
  const floor = put(plane, keep(buildFloorMaterial(T, mirror, floorMap)), [ROOM.width, depth, 1], [0, 0, middle], [-Math.PI / 2, 0, 0])
  floor.receiveShadow = true
  floorParts.push(floor)

  const bay = new T.Group()
  const shadowMap = keep(paint(T, 256, 512, drawContactShadow))
  const flat = [-Math.PI / 2, 0, 0]
  floorParts.push(put(plane, basic({ map: shadowMap, transparent: true, depthWrite: false, opacity: 0.85 }), [4.6, 9.4, 1], [0, 0.004, 0], flat, bay))
  const tyreShadow = basic({ map: keep(paint(T, 128, 256, drawTyreShadow)), transparent: true, depthWrite: false })
  const tyreShadows = [0, 1, 2, 3].map(() => put(plane, tyreShadow, [1, 1, 1], [0, 0.005, 0], flat, bay))
  floorParts.push(...tyreShadows)
  const line = led(accents, 1.6, 0.5)
  for (const side of [-1, 1]) {
    floorParts.push(put(plane, line, [0.05, 8.8, 1], [side * 2.25, 0.006, 0], flat, bay))
    for (const end of [-1, 1]) floorParts.push(put(plane, line, [0.9, 0.05, 1], [side * 1.825, 0.006, end * 4.4], flat, bay))
  }

  const dispose = () => { for (const item of resources) item.dispose() }
  return { room, bay, tyreShadows, floorParts, neutral, accents, screenCanvas, screenMap, dispose }
}

function buildProps(T, { put, keep, led, neutral, accents, plane, box, frame }) {
  const cabinet = keep(new T.MeshStandardMaterial({ color: '#1b1e24', roughness: 0.38, metalness: 0.55 }))
  const trim = keep(new T.MeshStandardMaterial({ color: '#8f96a3', roughness: 0.25, metalness: 0.9 }))
  const z = ROOM.back + 0.75
  // Tool cabinets along the back wall, left of the car.
  for (let i = 0; i < 4; i++) {
    const x = -10.9 + i * 1.5
    put(box, cabinet, [1.44, 1.16, 0.9], [x, 0.66, z])
    for (const y of [0.36, 0.66, 0.96]) put(box, trim, [1.1, 0.025, 0.03], [x, y, z + 0.47])
  }
  put(box, trim, [6, 0.05, 0.98], [-8.65, 1.27, z])
  put(box, led(accents, 1.6, 0.6), [5.9, 0.025, 0.02], [-8.65, 0.07, z + 0.46])

  // Pit monitors on the cabinets.
  for (let i = 0; i < 3; i++) {
    const map = keep(paint(T, 384, 216, drawTelemetry(i * 2.1)))
    put(box, frame, [1.5, 0.88, 0.06], [-10.3 + i * 1.66, 1.92, z - 0.1])
    put(plane, led(neutral, 1, 0.7 + i * 0.06, { map }), [1.42, 0.8, 1], [-10.3 + i * 1.66, 1.92, z - 0.06])
  }

  // Tyre rack to the right of the car.
  const tyre = keep(new T.CylinderGeometry(0.47, 0.47, 0.44, 40))
  const rubber = keep(new T.MeshStandardMaterial({ color: '#101113', roughness: 0.85 }))
  ;['#d8222f', '#e8c21d', '#e7e9ed'].forEach((band, column) => {
    const side = keep(new T.MeshStandardMaterial({ map: keep(paint(T, 256, 256, drawTyre(band))), roughness: 0.6 }))
    for (let row = 0; row < 2; row++) for (let pair = 0; pair < 2; pair++) {
      put(tyre, [rubber, side, side], [1, 1, 1], [5.6 + column * 2.1 + pair * 1, 0.62 + row * 1.05, z], [Math.PI / 2, 0, 0])
    }
  })
  for (const y of [0.1, 1.14]) put(box, trim, [6.4, 0.04, 0.5], [8.15, y, z])
  for (const x of [5, 8.15, 11.3]) put(box, trim, [0.05, 2.2, 0.5], [x, 1.1, z])
}

/* ---------- wheels on the floor ---------- */

const X_AXIS = [1, 0, 0]
const TYRE_SINK = 0.012 // a loaded tyre is slightly flat at the bottom
const CONTACT_DEPTH = 0.03

function eachVertex(T, object, visit) {
  const point = new T.Vector3()
  object.updateWorldMatrix(true, true)
  object.traverse((part) => {
    const position = part.isMesh && part.geometry?.getAttribute('position')
    if (!position) return
    for (let i = 0; i < position.count; i++) visit(point.fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld))
  })
}

// Lowest point of each wheel. Bounding boxes are not enough: rotated parts make them too large,
// which is what left some cars hovering.
function findWheels(T, object, size) {
  const wheels = new Map()
  const points = []
  eachVertex(T, object, ({ x, y, z }) => {
    if (Math.abs(x) < size.x * 0.22 || Math.abs(z) < size.z * 0.1 || y > size.y * 0.3) return
    const id = `${Math.sign(x)}${Math.sign(z)}`
    points.push({ id, x, y, z })
    const wheel = wheels.get(id)
    if (!wheel || y < wheel.y) wheels.set(id, { x, y, z })
  })
  for (const [id, wheel] of wheels) {
    const sole = points.filter((point) => point.id === id && point.y < wheel.y + CONTACT_DEPTH)
    const xs = sole.map((point) => point.x)
    const zs = sole.map((point) => point.z)
    wheels.set(id, {
      y: wheel.y,
      x: (Math.min(...xs) + Math.max(...xs)) / 2,
      z: (Math.min(...zs) + Math.max(...zs)) / 2,
      width: Math.max(...xs) - Math.min(...xs),
    })
  }
  return [...wheels.values()]
}

const average = (values) => values.reduce((sum, value) => sum + value, 0) / values.length

// Levels a centred car and sets its tyres on the floor. Returns where they touch it.
export function groundCar(T, object, size) {
  const before = findWheels(T, object, size)
  const front = before.filter((wheel) => wheel.z > 0)
  const rear = before.filter((wheel) => wheel.z < 0)
  if (!front.length || !rear.length) return []
  const rise = average(front.map((wheel) => wheel.y)) - average(rear.map((wheel) => wheel.y))
  const base = average(front.map((wheel) => wheel.z)) - average(rear.map((wheel) => wheel.z))
  object.rotateOnWorldAxis(new T.Vector3(...X_AXIS), Math.atan2(rise, base))
  const level = findWheels(T, object, size)
  object.position.y -= Math.min(...level.map((wheel) => wheel.y)) + TYRE_SINK
  object.updateWorldMatrix(true, true)
  return level
}

/* ---------- public ---------- */

export function createGarageStudio(T, { renderer, scene, camera, isCoarse }) {
  const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const mirror = createMirror(T)
  const environment = buildEnvironment(T, renderer)
  const built = buildRoom(T, mirror)
  scene.background = new T.Color('#050607')
  scene.environment = environment.texture
  scene.environmentIntensity = 0.95
  scene.add(built.room, built.bay)

  const key = new T.DirectionalLight('#f7faff', KEY_LIGHT)
  key.position.set(1.5, 11, 3)
  key.castShadow = true
  key.shadow.mapSize.set(isCoarse ? 512 : 1024, isCoarse ? 512 : 1024)
  Object.assign(key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, far: 20 })
  key.shadow.bias = -35e-5
  key.shadow.normalBias = 0.025
  key.shadow.radius = 6
  const rim = new T.DirectionalLight('#ffffff', 1.6)
  rim.position.set(-7, 3.2, -8)
  scene.add(key, rim)
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  const neutralColor = new T.Color(NEUTRAL_LED)
  const accentColor = new T.Color('#d41222')
  const hsl = {}
  let poweredAt = null
  let isPowered = false
  let move = null

  const applyPower = (elapsed) => {
    const level = (delay) => easeOut((elapsed - delay) / 0.4)
    for (const { material, level: peak, delay } of built.neutral) material.color.copy(material.map ? neutralColor.set('#ffffff') : neutralColor.set(NEUTRAL_LED)).multiplyScalar(peak * level(delay))
    for (const { material, level: peak, delay } of built.accents) material.color.copy(accentColor).multiplyScalar(peak * level(delay))
    const room = easeOut(elapsed)
    scene.environmentIntensity = 0.15 + 1.05 * room
    key.intensity = KEY_LIGHT * room
    rim.intensity = 1.6 * room
  }
  applyPower(isStill ? 9 : 0)

  return {
    // Puts the car's name on the wall screen and its colour in the light strips.
    setCar({ mark, accent, isFun }) {
      const color = isFun ? FUN_ACCENT : accent
      accentColor.set(color)
      accentColor.getHSL(hsl)
      accentColor.setHSL(hsl.h, hsl.s, Math.max(hsl.l, MIN_LED_LIGHTNESS))
      rim.color.set('#ffffff').lerp(accentColor, 0.35)
      const canvas = built.screenCanvas
      drawScreen(canvas.getContext('2d'), canvas.width, canvas.height, { mark, accent: `#${accentColor.getHexString()}` })
      built.screenMap.needsUpdate = true
      if (isPowered || isStill) applyPower(9)
    },
    // Darkens the floor where the tyres touch it.
    setWheels(wheels) {
      built.tyreShadows.forEach((shadow, i) => {
        const wheel = wheels[i]
        shadow.scale.set(wheel ? (wheel.width + 0.1) / 0.56 : 0, wheel ? 1.15 : 0, 1)
        if (wheel) shadow.position.set(wheel.x, shadow.position.y, wheel.z)
      })
    },
    // Eases the camera into place; touching the view stops it.
    moveCamera(target, direction, distance) {
      const azimuth = Math.atan2(direction.x, direction.z)
      const elevation = Math.asin(direction.y)
      const place = (t) => {
        const left = 1 - easeOut(t)
        const a = azimuth - 0.42 * left
        const e = elevation + 0.03 * left
        const d = distance * (1 + 0.07 * left)
        camera.position.set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e)).multiplyScalar(d).add(target)
      }
      place(isStill ? 1 : 0)
      move = isStill ? null : { place, startedAt: null }
    },
    stopCamera() { move = null },
    // Returns true while something on screen is still changing.
    update(now) {
      let isMoving = false
      if (move) {
        move.startedAt ??= now
        const t = (now - move.startedAt) / CAMERA_MOVE_MS
        move.place(t)
        if (t >= 1) move = null
        isMoving = true
      }
      if (!isPowered && !isStill) {
        poweredAt ??= now
        const elapsed = (now - poweredAt) / 1000
        applyPower(elapsed)
        isPowered = elapsed * 1000 > POWER_ON_MS
        isMoving = true
      }
      return isMoving
    },
    // Shaders for the mirror pass differ from the ones for the screen, so compile them ahead as well.
    precompile(object) {
      renderer.setRenderTarget(mirror.target)
      const ready = renderer.compileAsync(object, camera, scene)
      renderer.setRenderTarget(null)
      return ready
    },
    render() {
      mirror.render(renderer, scene, camera, built.floorParts)
      renderer.render(scene, camera)
    },
    resize(width, height) {
      mirror.resize(width, height, isCoarse ? 0.4 : 0.6)
      // Moves the car up a little, clear of the controls at the bottom.
      camera.setViewOffset(width, height, 0, height * LIFT, width, height)
    },
    dispose() {
      built.dispose()
      mirror.target.dispose()
      environment.dispose()
      key.shadow.map?.dispose()
    },
  }
}
