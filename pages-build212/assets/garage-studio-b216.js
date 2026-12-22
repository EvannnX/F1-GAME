// The car-selection scene: the car stands on the start straight in Shanghai, in the evening light of the film.
// The surroundings are one panorama rendered from the film's Blender scene (scripts/pano.py there). Its lower half is
// laid flat on the ground, so the camera can walk round the car. `T` carries the Three.js classes of the main bundle.

const PANORAMA = new URL('garage-straight-b215.webp', import.meta.url).href
const PANORAMA_SMALL = new URL('garage-straight-small-b215.webp', import.meta.url).href
const EYE_HEIGHT = 1.386 // the panorama was taken 1.05 m above the road; cars here are 1.32 times their real size
const GROUND_RADIUS = 46
const NIGHT = '#0a0807'
const LIFT = 0.045
const FADE_IN_MS = 700
const CAMERA_MOVE_MS = 1300
const SUN_COLOR = '#ffc68a'
const SUN_LIGHT = 4.6
const FILL_LIGHT = 2.4
const AROUND_LIGHT = 1.5
// Behind the car, as in the panorama, but a little higher, so that its shadow stays near.
const SUN_POSITION = [-2.1, 3.1, -11.8]
const SHADOW_STRENGTH = 0.62
const EQUIRECTANGULAR = 303
const BACK_SIDE = 1

const clamp01 = (value) => Math.min(1, Math.max(0, value))
const easeOut = (t) => 1 - (1 - clamp01(t)) ** 3

/* ---------- surroundings ---------- */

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

function drawBlank(g, w, h) {
  g.fillStyle = NIGHT
  g.fillRect(0, 0, w, h)
}

// Shows the panorama around the camera. Below the horizon the view ray is followed down to the ground first.
function buildSurroundings(T, texture) {
  const uniforms = { uShow: { value: 0 } }
  const material = new T.MeshBasicMaterial({ map: texture, side: BACK_SIDE, depthWrite: false, depthTest: false, toneMapped: false })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAround = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAround;\nuniform float uShow;')
      .replace('#include <map_fragment>', `
  vec3 ray = normalize(vAround - cameraPosition);
  vec3 eye = vec3(0.0, ${EYE_HEIGHT}, 0.0);
  vec3 from = cameraPosition - eye;
  float along = dot(from, ray);
  float far = -along + sqrt(along * along - dot(from, from) + ${GROUND_RADIUS * GROUND_RADIUS}.0);
  float ground = ray.y < 0.0 ? -cameraPosition.y / ray.y : far;
  vec3 seen = normalize(from + ray * min(ground, far));
  vec2 place = vec2(0.5 + atan(-seen.x, seen.z) / 6.2831853, 0.5 + asin(clamp(seen.y, -1.0, 1.0)) / 3.1415927);
  // The seam behind the car would otherwise pick the smallest mip level.
  vec2 dx = dFdx(place), dy = dFdy(place);
  dx.x -= floor(dx.x + 0.5); dy.x -= floor(dy.x + 0.5);
  diffuseColor.rgb = textureGrad(map, place, dx, dy).rgb * uShow;`)
  }
  material.customProgramCacheKey = () => 'garage-surroundings'
  const geometry = new T.BoxGeometry()
  const mesh = new T.Mesh(geometry, material)
  mesh.scale.setScalar(20)
  mesh.frustumCulled = false
  mesh.renderOrder = -10
  return { mesh, uniforms, dispose() { geometry.dispose(); material.dispose() } }
}

// The light on the car: the panorama itself, with a soft white sheet in front of the nose like the one on a film set.
function buildEnvironment(T, renderer, picture) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const g = canvas.getContext('2d')
  const { width: w, height: h } = canvas
  // Three.js looks along +z at three quarters of the picture, the panorama has it in the middle.
  if (picture) for (const shift of [-w * 0.75, w * 0.25]) g.drawImage(picture, shift, 0, w, h)
  else drawBlank(g, w, h)
  if (picture) {
    g.filter = 'blur(16px)'
    g.fillStyle = 'rgba(255,244,230,.92)'
    g.fillRect(w * 0.63, h * 0.12, w * 0.24, h * 0.2)
    g.fillStyle = 'rgba(255,238,216,.5)'
    g.fillRect(w * 0.5, h * 0.3, w * 0.1, h * 0.14)
    g.fillRect(w * 0.9, h * 0.3, w * 0.09, h * 0.14)
  }
  const texture = new T.CanvasTexture(canvas)
  texture.mapping = EQUIRECTANGULAR
  texture.colorSpace = 'srgb'
  const generator = new T.PMREMGenerator(renderer)
  const target = generator.fromEquirectangular(texture)
  generator.dispose()
  texture.dispose()
  return target
}

/* ---------- shadows ---------- */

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

// A plane that shows nothing but the shadow of the car.
function buildShadowCatcher(T) {
  const material = new T.MeshStandardMaterial({ transparent: true, depthWrite: false })
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', '#include <shadowmask_pars_fragment>\nvoid main() {')
      .replace('#include <opaque_fragment>', `gl_FragColor = vec4(0.02, 0.014, 0.012, (1.0 - getShadowMask()) * ${SHADOW_STRENGTH});`)
  }
  material.customProgramCacheKey = () => 'garage-shadow'
  const geometry = new T.PlaneGeometry()
  const mesh = new T.Mesh(geometry, material)
  mesh.rotation.x = -Math.PI / 2
  mesh.scale.set(26, 26, 1)
  mesh.position.y = 0.002
  mesh.receiveShadow = true
  return { mesh, dispose() { geometry.dispose(); material.dispose() } }
}

function buildContactShadows(T) {
  const group = new T.Group()
  const plane = new T.PlaneGeometry()
  const maps = [paint(T, 256, 512, drawContactShadow), paint(T, 128, 256, drawTyreShadow)]
  const [under, tyre] = maps.map((map, i) => new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: i ? 1 : 0.8 }))
  const lay = (material, size, height) => {
    const mesh = new T.Mesh(plane, material)
    mesh.rotation.x = -Math.PI / 2
    mesh.scale.set(...size)
    mesh.position.y = height
    group.add(mesh)
    return mesh
  }
  lay(under, [4.6, 9.4, 1], 0.004)
  const tyres = [0, 1, 2, 3].map(() => lay(tyre, [0, 0, 1], 0.005))
  return { group, tyres, dispose() { for (const item of [plane, under, tyre, ...maps]) item.dispose() } }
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
  const texture = paint(T, 4, 2, drawBlank)
  const surroundings = buildSurroundings(T, texture)
  const sunShadow = buildShadowCatcher(T)
  const contact = buildContactShadows(T)
  let environment = buildEnvironment(T, renderer, null)
  scene.background = new T.Color(NIGHT)
  scene.environment = environment.texture
  scene.add(surroundings.mesh, sunShadow.mesh, contact.group)

  const sun = new T.DirectionalLight(SUN_COLOR, SUN_LIGHT)
  sun.position.set(...SUN_POSITION)
  sun.castShadow = true
  sun.shadow.mapSize.set(isCoarse ? 1024 : 2048, isCoarse ? 1024 : 2048)
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 30 })
  sun.shadow.bias = -35e-5
  sun.shadow.normalBias = 0.025
  sun.shadow.radius = 5
  const fill = new T.DirectionalLight('#fff1e0', FILL_LIGHT)
  fill.position.set(5, 4.5, 8)
  scene.add(sun, fill)
  renderer.shadowMap.autoUpdate = false
  renderer.shadowMap.needsUpdate = true

  let shownAt = null
  let isLoaded = false
  let isShown = false
  let isDisposed = false
  let move = null

  const show = (level) => {
    surroundings.uniforms.uShow.value = level
    scene.environmentIntensity = AROUND_LIGHT * level
    sun.intensity = SUN_LIGHT * level
    fill.intensity = FILL_LIGHT * level
  }
  show(0)

  const picture = new Image()
  picture.src = isCoarse || globalThis.__F1TI_ASSETS__?.isSlow() ? PANORAMA_SMALL : PANORAMA
  picture.decode().then(() => {
    if (isDisposed) return
    const old = environment
    environment = buildEnvironment(T, renderer, picture)
    scene.environment = environment.texture
    old.dispose()
    texture.dispose()
    texture.image = picture
    texture.anisotropy = renderer.capabilities.getMaxAnisotropy()
    texture.needsUpdate = true
    isLoaded = true
  }).catch((error) => {
    console.warn('[F1S] garage panorama failed:', error)
    isLoaded = true // the car is still shown, on a dark ground
  })

  return {
    // The scene is the same for every car.
    setCar() {},
    // Darkens the road where the tyres touch it.
    setWheels(wheels) {
      contact.tyres.forEach((shadow, i) => {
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
      if (isLoaded && !isShown) {
        shownAt ??= now
        const t = isStill ? 1 : (now - shownAt) / FADE_IN_MS
        show(easeOut(t))
        isShown = t >= 1
        isMoving = true
      }
      return isMoving
    },
    precompile: (object) => renderer.compileAsync(object, camera, scene),
    render() {
      surroundings.mesh.position.copy(camera.position)
      renderer.render(scene, camera)
    },
    resize(width, height) {
      // Moves the car up a little, clear of the controls at the bottom.
      camera.setViewOffset(width, height, 0, height * LIFT, width, height)
    },
    dispose() {
      isDisposed = true
      for (const item of [surroundings, sunShadow, contact, texture, environment]) item.dispose()
      sun.shadow.map?.dispose()
    },
  }
}
