// The oval fronts of the two wing buildings across the Shanghai main straight are glass. The track model covers them
// with an advert whose lettering misses the oval, so only its green ground colour showed.
const TRACK = 'shanghai'
const OVALS = new Set(['NeverD', 'Heinek_BIG'])
const PICTURE = 'bridge-glass-b216.webp'
// Along the buildings on the ground (x, z), the width of one bay, and the foot and height of the glass, in metres.
const ALONG = [-0.229, -0.9734]
const BAY = 5.4
const FOOT = 94.87
const TALL = 10.8
const GLASS = { roughness: 0.16, metalness: 0, specularIntensity: 1 }
const REPEAT = 1000
const LINEAR = 1006
const LINEAR_MIPMAP = 1008
const SRGB = 'srgb'

function placeByPosition(material) {
  const before = material.onBeforeCompile
  const key = `${Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey() : ''}|bridge-glass`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBridge;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 bridgeAt = ( modelMatrix * vec4( position, 1.0 ) ).xyz;
        vBridge = vec2( dot( bridgeAt.xz, vec2( ${ALONG.join(', ')} ) ) / ${BAY.toFixed(2)}, ( bridgeAt.y - ${FOOT.toFixed(2)} ) / ${TALL.toFixed(2)} );`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vBridge;')
      .replace('#include <map_fragment>', 'diffuseColor *= texture2D( map, vBridge );')
  }
  material.customProgramCacheKey = () => key
}

/** Glazes the wing buildings. Call before the light is added, and after the track's surfaces are set. */
export async function glazeBridges({ DataTexture }, root, trackId) {
  if (trackId !== TRACK) return
  const materials = new Set()
  root.traverse(({ material }) => [material].flat().forEach((one) => OVALS.has(one?.name) && one.map && materials.add(one)))
  if (materials.size === 0) return
  try {
    const response = await fetch(new URL(PICTURE, import.meta.url))
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    const image = await createImageBitmap(await response.blob())
    const Texture = Object.getPrototypeOf(DataTexture)
    const glass = Object.assign(new Texture(image), {
      wrapS: REPEAT, wrapT: REPEAT, magFilter: LINEAR, minFilter: LINEAR_MIPMAP, colorSpace: SRGB, flipY: false, anisotropy: 8, needsUpdate: true,
    })
    for (const material of materials) {
      placeByPosition(material)
      Object.assign(material, GLASS, { map: glass, roughnessMap: null, metalnessMap: null, needsUpdate: true })
      material.color.set(0xffffff)
    }
  } catch (error) {
    console.warn('[F1S] bridge glass skipped:', error)
  }
}
