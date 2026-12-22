// Long shadows of a low sun over a whole track, worked out beforehand by Blender (tools/light-bake/sun.py).
// The ground reads one picture, everything else (walls, stands, cars) reads coarse boxes of air. That is one lookup for
// each pixel, instead of drawing the track a second time as a live shadow map would.

const BAKES = {
  shanghai: {
    ground: 'light/shanghai-sun-ground-b216.webp',
    volume: 'light/shanghai-sun-volume-b216.webp',
    centre: [-195.44, 149.6],
    size: [1292, 1140],
    cells: [323, 285, 12],
    floor: 61.18,
    height: 36,
    sun: { height: 10, azimuth: 172 },
  },
}

const RED = 1028
const RED_GREEN = 1030
const LINEAR = 1006
const LINEAR_MIPMAP = 1008
const FLAT_SHARE = 0.7
const NORMAL_SAMPLES = 120
const ASPHALT = /tarmac|pit_?lane|raceline|skid|line_asf/i

export const bakedSun = (trackId) => BAKES[trackId]?.sun ?? null

const COMMON = `
varying vec3 vSunPlace;
uniform sampler2D sunGround;
uniform highp sampler3D sunVolume;
uniform vec4 sunFrame; // centre x z, size x z
uniform vec2 sunFloor; // level, height
uniform float sunAmount;
float sunReach = 1.0;`

// Only the sun comes from this side: the fill light keeps its strength in the shade.
const SUN_ONLY = `
uniform vec3 sunWay;
void sunLightInfo( const in DirectionalLight one, out IncidentLight light ) {
  getDirectionalLightInfo( one, light );
  if ( dot( one.direction, normalize( ( viewMatrix * vec4( sunWay, 0.0 ) ).xyz ) ) > 0.99 ) light.color *= sunReach;
}
#define getDirectionalLightInfo sunLightInfo`

const GROUND = `
vec2 sunSpot = ( vSunPlace.xz - sunFrame.xy ) / sunFrame.zw + 0.5;
vec2 sunBaked = texture2D( sunGround, sunSpot ).rg;
sunReach = mix( 1.0, sunBaked.r, sunAmount );`

const RUBBER = `
{
  float rubber = sunBaked.g * sunAmount;
  diffuseColor.rgb *= 1.0 - 0.42 * rubber;
}`

const AIR = `
{
  vec3 lifted = vSunPlace + inverseTransformDirection( normal, viewMatrix ) * 1.6;
  vec3 box = vec3( ( lifted.xz - sunFrame.xy ) / sunFrame.zw + 0.5, ( lifted.y - sunFloor.x ) / sunFloor.y );
  float air = texture( sunVolume, clamp( box, 0.0, 1.0 ) ).r;
  sunReach = mix( 1.0, smoothstep( 0.15, 0.85, air ), sunAmount * step( box.z, 1.0 ) );
}`

// In the shade no bright strip of evening sky is mirrored either.
const MIRROR = `
#include <aomap_fragment>
reflectedLight.indirectSpecular *= mix( 0.45, 1.0, sunReach );`

function patch(material, uniforms, kind) {
  const before = material.onBeforeCompile
  const key = `${Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey() : ''}|sun-${kind}`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSunPlace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSunPlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    const isGround = kind !== 'air'
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${COMMON}`)
      .replace('#include <lights_pars_begin>', `#include <lights_pars_begin>${SUN_ONLY}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${isGround ? GROUND : ''}${kind === 'asphalt' ? RUBBER : ''}`)
      .replace('#include <lights_fragment_begin>', `${isGround ? '' : AIR}\n#include <lights_fragment_begin>`)
      .replace('#include <aomap_fragment>', MIRROR)
  }
  material.customProgramCacheKey = () => key
  material.needsUpdate = true
}

function isFlat(mesh) {
  const normals = mesh.geometry.getAttribute('normal')
  if (!normals) return false
  const m = mesh.matrixWorld.elements
  const step = Math.max(1, Math.floor(normals.count / NORMAL_SAMPLES))
  let flat = 0, samples = 0
  for (let i = 0; i < normals.count; i += step) {
    const [x, y, z] = [normals.getX(i), normals.getY(i), normals.getZ(i)]
    const turned = [0, 1, 2].map((row) => m[row] * x + m[4 + row] * y + m[8 + row] * z)
    if (Math.abs(turned[1]) > 0.8 * Math.hypot(...turned)) flat += 1
    samples += 1
  }
  return flat > FLAT_SHARE * samples
}

async function loadPicture(url) {
  const file = new Blob([await globalThis.__F1TI_ASSETS__.loadInBackground(url)])
  return createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' })
}

function readBoxes(bitmap) {
  const { width, height } = bitmap
  const pen = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })
  pen.drawImage(bitmap, 0, 0)
  bitmap.close()
  const { data } = pen.getImageData(0, 0, width, height)
  const values = new Uint8Array(width * height)
  for (let i = 0; i < values.length; i += 1) values[i] = data[i * 4]
  return values
}

let current = null
const waiting = new Set()

/** A car answers to the shadows too. It may be ready before the track is. */
export function shadeCar(root) {
  if (current) current.car(root)
  else waiting.add(root)
}

/** Shades a track. Call before it is first drawn. */
export function addSunShadow(T, trackRoot, trackId, sun) {
  const bake = BAKES[trackId]
  if (!bake) return
  const Texture = Object.getPrototypeOf(T.DataTexture)
  const light = new T.DataTexture(new Uint8Array([255, 0]), 1, 1, RED_GREEN)
  const air = new T.Data3DTexture(new Uint8Array([255]), 1, 1, 1)
  air.format = RED
  for (const texture of [light, air]) { texture.unpackAlignment = 1; texture.needsUpdate = true }
  const uniforms = {
    sunGround: { value: light },
    sunVolume: { value: air },
    sunFrame: { value: [...bake.centre, ...bake.size] },
    sunFloor: { value: [bake.floor, bake.height] },
    sunWay: { value: sun.clone().normalize() },
    sunAmount: { value: 0 },
  }
  const patched = new Set()
  const add = (material, kind) => {
    if (!material?.isMeshStandardMaterial || patched.has(material)) return
    patched.add(material)
    patch(material, uniforms, kind)
  }

  const url = (name) => new URL(name, import.meta.url).href
  Promise.all([loadPicture(url(bake.ground)), loadPicture(url(bake.volume))]).then(([flat, boxes]) => {
    const ground = new Texture(flat)
    Object.assign(ground, { format: RED_GREEN, magFilter: LINEAR, minFilter: LINEAR_MIPMAP, generateMipmaps: true, anisotropy: 8, flipY: false, unpackAlignment: 1 })
    const volume = new T.Data3DTexture(readBoxes(boxes), ...bake.cells)
    Object.assign(volume, { format: RED, magFilter: LINEAR, minFilter: LINEAR, unpackAlignment: 1 })
    ground.needsUpdate = true
    volume.needsUpdate = true
    uniforms.sunGround.value = ground
    uniforms.sunVolume.value = volume
    uniforms.sunAmount.value = 1
  }).catch((error) => console.warn('[F1S] sun shadow skipped:', error))

  current = {
    track(root) {
      root.updateWorldMatrix(true, true)
      const flat = new Set()
      root.traverse((mesh) => mesh.isMesh && isFlat(mesh) && [mesh.material].flat().forEach((one) => flat.add(one)))
      root.traverse((mesh) => mesh.isMesh && [mesh.material].flat().forEach((one) => (
        add(one, !flat.has(one) ? 'air' : ASPHALT.test(one.name) ? 'asphalt' : 'ground'))))
    },
    car: (root) => root.traverse((mesh) => mesh.isMesh && [mesh.material].flat().forEach((one) => add(one, 'air'))),
  }
  current.track(trackRoot)
  waiting.forEach(current.car)
  waiting.clear()
}
