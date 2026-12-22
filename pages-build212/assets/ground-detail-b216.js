// Sharp asphalt and grass that repeat over the whole track. The race starts with the pictures of the track model; these
// two follow in the background and fade in. Every material is prepared before the start, so nothing stutters then.

const TRACKS = new Set(['shanghai'])
// Metres that one repeat covers, as in tools/ground-detail.py.
const KINDS = {
  asphalt: { picture: 'ground-asphalt-b216.webp', metres: 8, names: /^(tarmac|14|15|Pit_lane|Out|Out_rolex|Pirelli_terra)$/ },
  grass: { picture: 'ground-grass-b216.webp', metres: 3.2, names: /^(Prato|32)$/ },
}
const REPEAT = 1000
const LINEAR = 1006
const LINEAR_MIPMAP = 1008
const SRGB = 'srgb'
const ANISOTROPY = 8
const FADE_MS = 900

const COMMON = `
varying vec3 vDetailPlace;
uniform sampler2D detailPicture;
uniform float detailAmount;
const mat2 DETAIL_TURN = mat2( 0.8, 0.6, -0.6, 0.8 );`

// A second look at the same picture, turned and larger, hides the repeat of the first.
const SURFACE = {
  asphalt: (metres) => `
{
  vec2 p = vDetailPlace.xz / ${metres.toFixed(2)};
  float near = texture2D( detailPicture, p ).g - 0.49;
  float far = texture2D( detailPicture, DETAIL_TURN * p / 5.3 ).g - 0.49;
  vec3 old = vec3( 0.122, 0.119, 0.108 ) * ( 1.0 + 1.9 * near + 0.9 * far );
  diffuseColor.rgb = mix( diffuseColor.rgb, old, detailAmount );
}`,
  grass: (metres) => `
{
  vec2 p = vDetailPlace.xz / ${metres.toFixed(2)};
  vec3 blades = texture2D( detailPicture, p ).rgb;
  float patches = texture2D( detailPicture, DETAIL_TURN * p / 14.0, 2.0 ).g / 0.19;
  float mown = texture2D( detailPicture, DETAIL_TURN * p / 61.0, 1.0 ).g / 0.19;
  blades *= mix( vec3( 1.12, 0.92, 0.80 ), vec3( 0.86, 1.02, 0.92 ), clamp( mown - 0.5, 0.0, 1.0 ) ) * ( 0.55 + 0.45 * patches );
  blades = mix( vec3( dot( blades, vec3( 0.3, 0.6, 0.1 ) ) ), blades, 0.78 ) * 0.84;
  diffuseColor.rgb = mix( diffuseColor.rgb, blades, detailAmount );
}`,
}

function patch(material, kind, uniforms) {
  const before = material.onBeforeCompile
  const key = `${Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey() : ''}|detail-${kind}`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPlace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDetailPlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${COMMON}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${SURFACE[kind](KINDS[kind].metres)}`)
  }
  material.customProgramCacheKey = () => key
  material.needsUpdate = true
}

function fadeIn(amount) {
  const start = performance.now()
  const step = (now) => {
    amount.value = Math.min(1, Math.max(0, (now - start) / FADE_MS))
    if (amount.value < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

/** Phones and people who save data keep the small pictures. */
const wantsDetail = () => !window.matchMedia('(pointer: coarse)').matches && !navigator.connection?.saveData

/** Call last, after every other change to the track's materials. */
export function addGroundDetail({ DataTexture }, root, trackId) {
  if (!TRACKS.has(trackId) || !wantsDetail()) return
  const Texture = Object.getPrototypeOf(DataTexture)
  const materials = new Set()
  root.traverse(({ material }) => [material].flat().forEach((one) => one?.isMeshStandardMaterial && one.map && materials.add(one)))
  for (const [kind, { picture, names }] of Object.entries(KINDS)) {
    const amount = { value: 0 }
    const empty = Object.assign(new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1), { needsUpdate: true })
    const uniforms = { detailPicture: { value: empty }, detailAmount: amount }
    for (const one of materials) if (names.test(one.name)) patch(one, kind, uniforms)
    globalThis.__F1TI_ASSETS__.loadInBackground(new URL(picture, import.meta.url).href)
      .then((bytes) => createImageBitmap(new Blob([bytes])))
      .then((image) => {
        uniforms.detailPicture.value = Object.assign(new Texture(image), {
          wrapS: REPEAT, wrapT: REPEAT, magFilter: LINEAR, minFilter: LINEAR_MIPMAP, anisotropy: ANISOTROPY, flipY: false,
          colorSpace: kind === 'grass' ? SRGB : '', needsUpdate: true,
        })
        fadeIn(amount)
      })
      .catch((error) => console.warn('[F1S] ground detail skipped:', error))
  }
}
