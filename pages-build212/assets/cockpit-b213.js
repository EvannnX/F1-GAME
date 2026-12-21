// The driver's view: eye point, turning steering wheel with live display, gloves and sleeves.
// `attachCockpit` is called once per loaded player car, with the car still at the origin, so all
// positions below are metres in car space (+X driver's left, +Y up, +Z forward).
// `T` carries the Three.js classes of the main bundle.

import { widenCockpit } from './cockpit-opening-b213.js'
import { createDriverArms } from './driver-arms-b213.js'
import { createSuitCloth } from './suit-cloth-b213.js'
import { splitPieces } from './wheel-parts-b213.js'

// Only the cockpit view needs the display, so it loads together with the steering wheel.
const DISPLAY_URL = './wheel-display-b213.js'
const WHEEL_URL = new URL('cockpit-wheel-b213.glb', import.meta.url).href
const STEERING_LOCK = 1.2 // radians at full lock; the hands stay on the grips, so the arms must not cross
const WHEEL_TILT = 0.2 // the rim leans away from the driver at the top
const WHEEL_BOX = { x: 0.15, top: 0.105, bottom: 0.105, front: 0.035, back: 0.115 }
const SMALLEST_TURN = 1e-4 // radians; the steering only creeps towards its target
const LED_COUNT = 15
const LED_LEVEL = 2.2
const SCREEN_LEVEL = 1.15

// Measured on each model: middle of the steering wheel face, and the driver's eyes in front of the headrest.
const FITS = {
  'fom-2026-material-v1': { wheel: [0, 0.605, 0.275], eye: [0, 0.765, -0.07], widenBy: 0.02, scale: 0.95 },
  'redbull-github-v1': { wheel: [0.008, 0.61, 0.334], eye: [0.008, 0.775, -0.02], widenBy: 0.036, scale: 0.95 },
  'ferrari-f1-75-named-v1': { wheel: [0, 0.6, 0.322], eye: [0, 0.765, -0.03], widenBy: 0.03, scale: 0.95 },
  'mercedes-w15-compressed-v1': { wheel: [0, 0.56, 0.352], eye: [0, 0.745, -0.01], widenBy: 0.026, scale: 0.92, isOneMesh: true, box: { x: 0.17, top: 0.1, bottom: 0.13, front: 0.045, back: 0.13 } },
}
const SUITS = {
  redbull: { suit: '#16213d', glove: '#c3c8cf', accent: '#b90f29' },
  ferrari: { suit: '#8d0d17', glove: '#a51019', accent: '#f2f2f2' },
  mercedes: { suit: '#17191c', glove: '#1b1d20', accent: '#00a99d' },
}
const DEFAULT_SUIT = { suit: '#1d1e22', glove: '#c2c5ca', accent: '#57068c' }

// Splits the triangles into the steering wheel and the rest. Where the whole car is one mesh, the
// wheel is found as the loose pieces that lie inside the box, so no bodywork is cut.
function splitByBox(T, mesh, box, pieces) {
  const position = mesh.geometry.getAttribute('position')
  const index = mesh.geometry.index
  const point = new T.Vector3()
  const cornersOf = (start) => [0, 1, 2].map((k) => (index ? index.getX(start + k) : start + k))
  const isInside = (start) => cornersOf(start).every((corner) => box.containsPoint(point.fromBufferAttribute(position, corner).applyMatrix4(mesh.matrixWorld)))
  const inside = []
  const outside = []
  for (const piece of pieces) {
    const target = piece.every(isInside) ? inside : outside
    for (const start of piece) target.push(...cornersOf(start))
  }
  return { inside, outside }
}

function singleTriangles(geometry) {
  const count = geometry.index ? geometry.index.count : geometry.getAttribute('position').count
  return Array.from({ length: count / 3 }, (_, i) => [i * 3])
}

function withIndex(T, geometry, corners) {
  const part = new T.BufferGeometry()
  for (const [name, attribute] of Object.entries(geometry.attributes)) part.setAttribute(name, attribute)
  part.setIndex(new T.BufferAttribute(new Uint32Array(corners), 1))
  return part
}

// Takes the steering wheel that is modelled into the car out of its meshes and hangs it on a pivot.
function liftOriginalWheel(T, root, { wheel: [x, y, z], box: reach = WHEEL_BOX, isOneMesh }, islands) {
  const pivot = new T.Group()
  pivot.name = 'original-steering-wheel'
  pivot.position.set(x, y, z)
  const box = new T.Box3(
    new T.Vector3(x - reach.x, y - reach.bottom, z - reach.front),
    new T.Vector3(x + reach.x, y + reach.top, z + reach.back),
  )
  const meshes = []
  root.traverse((object) => {
    if (object.isMesh && !Array.isArray(object.material) && object.geometry?.getAttribute('position')) meshes.push(object)
  })
  root.updateMatrixWorld(true)
  for (const mesh of meshes) {
    if (!new T.Box3().setFromObject(mesh).intersectsBox(box)) continue
    const { inside, outside } = splitByBox(T, mesh, box, isOneMesh ? splitPieces(mesh.geometry, islands) : singleTriangles(mesh.geometry))
    if (!inside.length) continue
    const part = new T.Mesh(withIndex(T, mesh.geometry, inside), mesh.material)
    part.name = `${mesh.name}-steering`
    part.matrixAutoUpdate = false
    part.matrix.makeTranslation(-x, -y, -z).multiply(mesh.matrixWorld)
    pivot.add(part)
    mesh.geometry = withIndex(T, mesh.geometry, outside)
  }
  return pivot
}

function paint(material, color) {
  const painted = material.clone()
  painted.color.set(color)
  return painted
}

function dressWheel(T, scene, suit, display) {
  const screenTexture = new T.CanvasTexture(display.screenCanvas)
  screenTexture.colorSpace = 'srgb'
  screenTexture.anisotropy = 4
  const ledTexture = new T.DataTexture(display.ledPixels, LED_COUNT, 1)
  ledTexture.colorSpace = 'srgb'
  ledTexture.needsUpdate = true
  const screen = new T.MeshBasicMaterial({ map: screenTexture, toneMapped: false })
  screen.color.setScalar(SCREEN_LEVEL)
  const leds = new T.MeshBasicMaterial({ map: ledTexture, toneMapped: false })
  leds.color.setScalar(LED_LEVEL)
  const painted = new Map()
  scene.traverse((object) => {
    object.frustumCulled = false
    if (!object.isMesh) return
    object.castShadow = false
    if (object.name === 'Screen') return void (object.material = screen)
    if (object.name === 'Leds') return void (object.material = leds)
    const color = { glove_main: suit.glove, glove_accent: suit.accent }[object.material.name]
    if (!color) return
    if (!painted.has(object.material)) painted.set(object.material, paint(object.material, color))
    object.material = painted.get(object.material)
  })
  return {
    refresh({ screenChanged, ledsChanged }) {
      if (screenChanged) screenTexture.needsUpdate = true
      if (ledsChanged) ledTexture.needsUpdate = true
    },
    dispose() {
      for (const item of [screenTexture, ledTexture, screen, leds, ...painted.values()]) item.dispose()
    },
  }
}

// `loadModel(url)` resolves to the glTF scene; every car gets its own copy of the shared geometry.
export function attachCockpit(T, root, { carId, wheelStrategy, accent, loadModel, islands }) {
  const fit = FITS[wheelStrategy]
  if (!fit) {
    console.warn(`[F1S] no cockpit measurements for ${wheelStrategy}`)
    return null
  }
  const suit = SUITS[carId] ?? { ...DEFAULT_SUIT, accent: accent ?? DEFAULT_SUIT.accent }
  const group = new T.Group()
  group.name = 'driver-cockpit'
  const original = liftOriginalWheel(T, root, fit, islands)
  widenCockpit(T, root, fit.widenBy)
  const column = new T.Group()
  column.position.set(...fit.wheel)
  column.rotation.x = WHEEL_TILT
  const turning = new T.Group()
  turning.scale.setScalar(fit.scale)
  column.add(turning)
  column.visible = false
  group.add(original, column)

  const eye = new T.Object3D()
  eye.position.set(...fit.eye)
  group.add(eye)

  let model = null // { dressing, arms, wrists } once the wheel has loaded
  let isDriverView = false
  let isDisposed = false
  let steering = 0
  let placedSteering = NaN
  const wristLeft = new T.Matrix4()
  const wristRight = new T.Matrix4()
  const toCar = new T.Matrix4()

  const showRightWheel = () => {
    const isReady = Boolean(model)
    column.visible = isDriverView && isReady
    original.visible = !column.visible
    if (model) model.arms.meshes.forEach((mesh) => (mesh.visible = isDriverView))
  }
  const placeArms = () => {
    if (!model || Math.abs(placedSteering - steering) < SMALLEST_TURN) return
    placedSteering = steering
    group.updateWorldMatrix(true, true)
    toCar.copy(group.matrixWorld).invert()
    model.arms.update(
      wristLeft.multiplyMatrices(toCar, model.wrists.left.matrixWorld),
      wristRight.multiplyMatrices(toCar, model.wrists.right.matrixWorld),
    )
  }

  let display = null
  const ready = Promise.all([loadModel(WHEEL_URL), import(DISPLAY_URL)]).then(([shared, { createWheelDisplay }]) => {
    if (isDisposed) return
    display = createWheelDisplay()
    const scene = shared.clone()
    const dressing = dressWheel(T, scene, suit, display)
    const cloth = createSuitCloth(T, suit)
    const arms = createDriverArms(T, cloth.material)
    group.add(...arms.meshes)
    turning.add(scene)
    model = { dressing, arms, cloth, wrists: { left: scene.getObjectByName('WristLeft'), right: scene.getObjectByName('WristRight') } }
    showRightWheel()
    placeArms()
  }).catch((error) => {
    // The car's own steering wheel stays in view, so the race goes on without the detailed one.
    console.warn('[F1S] steering wheel failed to load:', error)
  })

  return {
    group,
    eye,
    ready,
    setDriverView(value) {
      if (value === isDriverView) return
      isDriverView = value
      showRightWheel()
    },
    // `steer` runs from -1 (left) to 1 (right), the same value that turns the front wheels.
    setSteering(steer) {
      steering = steer * STEERING_LOCK
      turning.rotation.z = steering
      original.rotation.z = steering
      if (isDriverView) placeArms()
    },
    updateDisplay(nowMs, data) {
      if (isDriverView && model) model.dressing.refresh(display.update(nowMs, data))
    },
    dispose() {
      isDisposed = true
      original.traverse((object) => object.geometry?.dispose())
      model?.dressing.dispose()
      model?.arms.dispose()
      model?.cloth.dispose()
      group.removeFromParent()
    },
  }
}
