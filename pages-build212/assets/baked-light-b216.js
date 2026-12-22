// Shade that Blender worked out beforehand (tools/light-bake), and grain for the asphalt.
// Every track material looks both up by its place in the world, so the track model stays as it is.
// Only light from the sky is shaded. The sun is still computed live, so any weather works.

const BAKES = {
  shanghai: {
    ground: 'light/shanghai-start-ground-b214.webp',
    volume: 'light/shanghai-start-volume-b214.webp',
    volumeSize: [208, 64, 16],
    cell: 2.5,
    centre: [-362.78, 542.29],
    along: [-0.9695517, 0.2448868],
    length: 520,
    width: 160,
    road: 61.53,
    groundMaterials: ['tarmac', '14', '15', 'Pit_lane', 'Out', 'Prato', '28', '35', '32', '17', '16', '13', '9!0', '12', '10', 'Pirelli_terra',
      'Petronas_out', 'Out_rolex', '2!0', '24', '22', '23', '20', '21', 'Kerb_giallo', 'RUG_blu', 'Spec_glill', 'raceline', 'skid', 'Line_asf',
      'LInea_PITNew', 'sha_gridlines_a'],
    asphaltMaterials: ['tarmac', 'Pit_lane', 'raceline', 'skid', 'Line_asf'],
  },
}

const RED = 1028
const LINEAR = 1006
const LINEAR_MIPMAP = 1008
const REPEAT = 1000
const GRAIN_PIXELS = 512
const GRAIN_STONES = 15000

const VERTEX = `
#include <project_vertex>
vBakePlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;`

const COMMON = `
varying vec3 vBakePlace;
uniform sampler2D bakeGround;
uniform highp sampler3D bakeVolume;
uniform sampler2D bakeGrain;
uniform vec4 bakeFrame; // centre x z, direction x z
uniform vec4 bakeSize; // length, width, height, road level
uniform float bakeAmount;
uniform float bakeIsGround;
vec2 bakeSpot() {
  vec2 r = vBakePlace.xz - bakeFrame.xy;
  return vec2( dot( r, bakeFrame.zw ), dot( r, vec2( -bakeFrame.w, bakeFrame.z ) ) );
}`

const GRAIN = `
vec3 grain = vec3( 0.0 );
{
  vec2 p = vBakePlace.xz;
  vec3 fine = texture2D( bakeGrain, p / 1.9 ).xyz - 0.5;
  // A second, turned and larger layer hides the repeat of the first.
  vec3 broad = texture2D( bakeGrain, mat2( 0.8, 0.6, -0.6, 0.8 ) * p / 13.7 ).xyz - 0.5;
  float patches = texture2D( bakeGrain, p / 97.0, 3.0 ).z - 0.5;
  grain = vec3( fine.xy + broad.xy * 0.35, 0.0 );
  diffuseColor.rgb *= 1.0 + fine.z * 0.85 + broad.z * 0.4 + patches * 0.5;
}`

const GRAIN_NORMAL = `
normal = normalize( normal + mat3( viewMatrix ) * vec3( grain.x, 0.0, grain.y ) * GRAIN_DEPTH );`

// The ground reads the sharp picture. Everything else reads the boxes, a little in front of the face, so a wall does
// not shade itself; it also keeps more light, because walls and undersides are lit by the ground.
const SHADE = `
{
  vec2 spot = bakeSpot();
  vec2 uvSky = spot / bakeSize.xy + 0.5;
  vec2 inside = smoothstep( vec2( 0.0 ), 24.0 / bakeSize.xy, uvSky ) * smoothstep( vec2( 0.0 ), 24.0 / bakeSize.xy, 1.0 - uvSky );
  vec3 away = inverseTransformDirection( normal, viewMatrix ) * 2.2;
  vec2 shift = vec2( dot( away.xz, bakeFrame.zw ), dot( away.xz, vec2( -bakeFrame.w, bakeFrame.z ) ) ) / bakeSize.xy;
  float up = ( vBakePlace.y + away.y - bakeSize.w ) / bakeSize.z;
  float air = mix( texture( bakeVolume, vec3( uvSky + shift, clamp( up, 0.0, 1.0 ) ) ).r, 1.0, smoothstep( 0.9, 1.05, up ) );
  float flat_ = texture2D( bakeGround, uvSky ).r;
  float sky = mix( 0.38 + 0.62 * air * air, 0.15 + 0.85 * flat_ * flat_, bakeIsGround );
  sky = mix( 1.0, sky, inside.x * inside.y * bakeAmount );
  reflectedLight.indirectDiffuse *= sky;
  reflectedLight.indirectSpecular *= mix( sqrt( sky ), sky, bakeIsGround );
}`

/** Repeating picture of asphalt: slope in red and green, brightness of the stones in blue. */
function drawGrain(size, random) {
  const height = new Float32Array(size * size)
  const tone = new Float32Array(size * size).fill(0.42)
  for (let i = 0; i < GRAIN_STONES; i += 1) {
    const x = random() * size
    const y = random() * size
    const r = 1.2 + 2.6 * random() * random()
    const bright = 0.36 + 0.3 * random() + (random() > 0.94 ? 0.25 : 0)
    for (let dy = -Math.ceil(r); dy <= r; dy += 1) {
      for (let dx = -Math.ceil(r); dx <= r; dx += 1) {
        const d = (dx * dx + dy * dy) / (r * r)
        if (d >= 1) continue
        const at = ((Math.floor(y + dy) + size) % size) * size + ((Math.floor(x + dx) + size) % size)
        const h = Math.sqrt(1 - d) * r * 0.32
        if (h > height[at]) { height[at] = h; tone[at] = bright }
      }
    }
  }
  const data = new Uint8Array(size * size * 4)
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const at = y * size + x
      const slopeX = height[y * size + ((x + size - 1) % size)] - height[y * size + ((x + 1) % size)]
      const slopeY = height[((y + size - 1) % size) * size + x] - height[((y + 1) % size) * size + x]
      data.set([128 + slopeX * 90, 128 + slopeY * 90, tone[at] * 255, 255].map((v) => Math.max(0, Math.min(255, v))), at * 4)
    }
  }
  return data
}

function seededRandom(seed) {
  let state = seed
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

async function readPicture(url) {
  const bitmap = await createImageBitmap(new Blob([await globalThis.__F1TI_ASSETS__.loadInBackground(url)]))
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.drawImage(bitmap, 0, 0)
  const { data, width, height } = context.getImageData(0, 0, bitmap.width, bitmap.height)
  bitmap.close()
  return { values: Uint8Array.from({ length: width * height }, (_, i) => data[i * 4]), width, height }
}

const flipRows = (values, width, height) => {
  const flipped = new Uint8Array(values.length)
  for (let y = 0; y < height; y += 1) flipped.set(values.subarray(y * width, (y + 1) * width), (height - 1 - y) * width)
  return flipped
}

function patch(material, uniforms, { isGround, isAsphalt, grainDepth }) {
  const before = material.onBeforeCompile
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms, { bakeIsGround: { value: isGround ? 1 : 0 } })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBakePlace;')
      .replace('#include <project_vertex>', VERTEX)
    const grain = isAsphalt ? [GRAIN, GRAIN_NORMAL.replace('GRAIN_DEPTH', grainDepth.toFixed(2))] : ['', '']
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${COMMON}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${grain[0]}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>${grain[1]}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>${SHADE}`)
  }
  const isPatched = Object.hasOwn(material, 'customProgramCacheKey')
  const key = `baked-light-${isAsphalt}${isPatched ? `-${material.customProgramCacheKey()}` : ''}`
  material.customProgramCacheKey = () => key
  material.needsUpdate = true
}

/** Call before the first picture is drawn: the shade itself fades in when its two small files have arrived. */
export function addBakedLight(T, track, trackId, { grainDepth = 0.55 } = {}) {
  const bake = BAKES[trackId]
  if (!bake) return
  const { ground, air } = { ground: new T.DataTexture(new Uint8Array([255]), 1, 1, RED), air: new T.Data3DTexture(new Uint8Array([255]), 1, 1, 1) }
  air.format = RED
  const grain = new T.DataTexture(drawGrain(GRAIN_PIXELS, seededRandom(7)), GRAIN_PIXELS, GRAIN_PIXELS)
  Object.assign(grain, { wrapS: REPEAT, wrapT: REPEAT, magFilter: LINEAR, minFilter: LINEAR_MIPMAP, generateMipmaps: true, anisotropy: 8 })
  for (const texture of [ground, air, grain]) texture.needsUpdate = true

  const uniforms = {
    bakeGround: { value: ground },
    bakeVolume: { value: air },
    bakeGrain: { value: grain },
    bakeFrame: { value: [...bake.centre, ...bake.along] },
    bakeSize: { value: [bake.length, bake.width, bake.volumeSize[2] * bake.cell, bake.road] },
    bakeAmount: { value: 0 },
  }
  const materials = new Set()
  // Only materials used near the baked stretch: every changed one costs the graphics card time before the start.
  const middle = new T.Vector3(bake.centre[0], bake.road, bake.centre[1])
  const reach = Math.hypot(bake.length, bake.width) / 2
  const box = new T.Box3()
  track.updateWorldMatrix(true, true)
  track.traverse((mesh) => {
    if (!mesh.geometry || !mesh.visible) return
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
    if (box.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld).distanceToPoint(middle) > reach) return
    for (const one of [mesh.material].flat()) if (one.isMeshStandardMaterial) materials.add(one)
  })
  materials.forEach((one) => patch(one, uniforms, {
    isGround: bake.groundMaterials.includes(one.name),
    isAsphalt: bake.asphaltMaterials.includes(one.name),
    grainDepth,
  }))

  const url = (name) => new URL(name, import.meta.url).href
  Promise.all([readPicture(url(bake.ground)), readPicture(url(bake.volume))]).then(([flat, boxes]) => {
    const sharp = new T.DataTexture(flipRows(flat.values, flat.width, flat.height), flat.width, flat.height, RED)
    Object.assign(sharp, { magFilter: LINEAR, minFilter: LINEAR_MIPMAP, generateMipmaps: true, anisotropy: 8, unpackAlignment: 1 })
    const coarse = new T.Data3DTexture(boxes.values, ...bake.volumeSize)
    Object.assign(coarse, { format: RED, magFilter: LINEAR, minFilter: LINEAR, unpackAlignment: 1 })
    sharp.needsUpdate = true
    coarse.needsUpdate = true
    uniforms.bakeGround.value = sharp
    uniforms.bakeVolume.value = coarse
    uniforms.bakeAmount.value = 1
  }).catch((error) => console.warn('[F1S] baked light skipped:', error))
}
