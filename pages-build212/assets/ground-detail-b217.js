// Sharp asphalt and grass that repeat over a whole track. The race starts with the pictures of the track model; these
// two follow in the background and fade in. Every material is prepared before the start, so nothing stutters then.

// What one repeat covers, as in tools/ground-detail.py.
const PICTURES = {
  asphalt: { file: 'ground-asphalt-b216.webp', metres: 8, colorSpace: '' },
  grass: { file: 'ground-grass-b216.webp', metres: 3.2, colorSpace: 'srgb' },
}

// Which materials of each track are ground, found by where they lie beside the racing line.
//   asphalt, grass: only the average colour of the old picture stays
//   lines, turf: the old picture stays underneath, because it has painted lines or a worn edge
// tones: colour that calms a picture which is far too pale
// scale: size of the track model against the real place.
const TRACKS = {
  shanghai: {
    colours: 'film',
    asphalt: ['tarmac', '14', '15', 'Pit_lane', 'Out', 'Out_rolex', 'Pirelli_terra'],
    grass: ['Prato', '32'],
  },
  bahrain: {
    asphalt: ['Material_41.001_71', 'Material_41.001_90', 'Material_41.001_72', 'Material_41.001_8', 'Bahrainv3001791Mtl_7'],
    grass: ['Material_41.001_92'],
    lines: ['Material_41.001_9'],
  },
  barcelona: { asphalt: ['MOTOROLA_96', 'MOTOROLA_53', 'MOTOROLA_81', 'MOTOROLA_82'], grass: ['MOTOROLA_21'] },
  'marina-bay': { scale: 0.4, asphalt: ['11001Mtl_14', '11001Mtl_94', '11001Mtl_15', '11001Mtl_96'], grass: ['11001Mtl_95'] },
  'red-bull-ring': {
    scale: 0.7,
    asphalt: ['Acuredbullring1051Mtl.003_29', 'Acuredbullring1051Mtl.003_59'],
    grass: ['Acuredbullring1051Mtl.003_39'],
    lines: ['Acuredbullring1051Mtl.003_26'],
  },
  spa: {
    asphalt: ['asph.001', 'asph_new.001', 'asph-pitlane-old.001', 'asph-grv.001'],
    grass: ['GRASS.001', 'grass-ext-shad.001', 'grass-side2.001'],
    tones: { 'construction_dirt.001': [0.42, 0.36, 0.27] },
  },
  suzuka: {
    asphalt: ['282_65'],
    grass: ['282_60', 'f1ti_suzuka_grass_repair'],
    lines: ['282_69', '282_64', '282_66', '282_63', '282_68'],
    turf: ['282_62', '282_61', '282_56', '282_57', '282_58'],
  },
  'yas-marina': { scale: 0.4, asphalt: ['tentrail_32', 'tentrail_29'], grass: ['tentrail_69'] },
}
const PICTURE_OF = { asphalt: 'asphalt', lines: 'asphalt', grass: 'grass', turf: 'grass' }

const REPEAT = 1000
const LINEAR = 1006
const LINEAR_MIPMAP = 1008
const ANISOTROPY = 8
const FADE_MS = 900

const COMMON = `
varying vec3 vDetailPlace;
uniform sampler2D detailPicture;
uniform float detailAmount;
const mat2 DETAIL_TURN = mat2( 0.8, 0.6, -0.6, 0.8 );`

// The second look at the same picture, turned and larger, hides the repeat of the first.
const ASPHALT = `
  float near = texture2D( detailPicture, p ).g - 0.49;
  float far = texture2D( detailPicture, DETAIL_TURN * p / 5.3 ).g - 0.49;
  float stones = 1.0 + 1.9 * near + 0.9 * far;`
const GRASS = `
  vec3 blades = texture2D( detailPicture, p ).rgb;
  float patches = texture2D( detailPicture, DETAIL_TURN * p / 14.0, 2.0 ).g / 0.19;
  float mown = texture2D( detailPicture, DETAIL_TURN * p / 61.0, 1.0 ).g / 0.19;
  blades *= mix( vec3( 1.12, 0.92, 0.80 ), vec3( 0.86, 1.02, 0.92 ), clamp( mown - 0.5, 0.0, 1.0 ) ) * ( 0.55 + 0.45 * patches );`
// Blades against their own average, so that every track keeps the green it has.
const BLADES_ALONE = `
  float shade = dot( blades, vec3( 0.3, 0.6, 0.1 ) );
  vec3 leaf = mix( vec3( shade / 0.159 ), blades / vec3( 0.141, 0.188, 0.040 ), 0.35 );`
const OLD_AVERAGE = 'diffuse * texture2D( map, vMapUv, 7.0 ).rgb'

// Several track models have roads as pale as concrete. Real asphalt reflects far less light.
const DARKER_ROAD = `
  vec3 road = ${OLD_AVERAGE};
  road *= min( 1.0, pow( 0.17 / max( dot( road, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.001 ), 0.6 ) );`

const SURFACE = {
  film: {
    asphalt: `${ASPHALT}\n  vec3 ground = vec3( 0.122, 0.119, 0.108 ) * stones;`,
    grass: `${GRASS}\n  vec3 ground = mix( vec3( dot( blades, vec3( 0.3, 0.6, 0.1 ) ) ), blades, 0.78 ) * 0.84;`,
  },
  own: {
    asphalt: `${ASPHALT}${DARKER_ROAD}\n  vec3 ground = road * stones;`,
    lines: `${ASPHALT}\n  vec3 ground = diffuseColor.rgb * stones;`,
    grass: `${GRASS}${BLADES_ALONE}\n  vec3 ground = ${OLD_AVERAGE} * leaf;`,
    turf: `${GRASS}${BLADES_ALONE}\n  vec3 ground = diffuseColor.rgb * leaf;`,
  },
}

// Seen from above, so steep faces keep the old picture instead of stripes.
const paint = (surface, metres) => `
{
  vec2 p = vDetailPlace.xz / ${metres.toFixed(3)};${surface}
  vec3 slope = cross( dFdx( vDetailPlace ), dFdy( vDetailPlace ) );
  float flatness = smoothstep( 0.45, 0.75, abs( slope.y ) / max( length( slope ), 1e-9 ) );
  diffuseColor.rgb = mix( diffuseColor.rgb, ground, detailAmount * flatness );
}`

function patch(material, name, code, uniforms) {
  const before = material.onBeforeCompile
  const key = `${Object.hasOwn(material, 'customProgramCacheKey') ? material.customProgramCacheKey() : ''}|detail-${name}`
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vDetailPlace;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvDetailPlace = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>${COMMON}`)
      .replace('#include <map_fragment>', `#include <map_fragment>${code}`)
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

function preparePicture(DataTexture, { file, colorSpace }) {
  const Texture = Object.getPrototypeOf(DataTexture)
  const empty = Object.assign(new DataTexture(new Uint8Array([128, 128, 128, 255]), 1, 1), { needsUpdate: true })
  const uniforms = { detailPicture: { value: empty }, detailAmount: { value: 0 } }
  globalThis.__F1TI_ASSETS__.loadInBackground(new URL(file, import.meta.url).href)
    .then((bytes) => createImageBitmap(new Blob([bytes])))
    .then((image) => {
      uniforms.detailPicture.value = Object.assign(new Texture(image), {
        wrapS: REPEAT, wrapT: REPEAT, magFilter: LINEAR, minFilter: LINEAR_MIPMAP, anisotropy: ANISOTROPY, flipY: false,
        colorSpace, needsUpdate: true,
      })
      fadeIn(uniforms.detailAmount)
    })
    .catch((error) => console.warn('[F1S] ground detail skipped:', error))
  return uniforms
}

/** Call last, after every other change to the track's materials. */
export function addGroundDetail({ DataTexture }, root, trackId) {
  const track = TRACKS[trackId]
  if (!track) return
  const materials = new Set()
  root.traverse(({ material }) => [material].flat().forEach((one) => one?.isMeshStandardMaterial && one.map && materials.add(one)))
  for (const one of materials) if (track.tones?.[one.name]) one.color.setRGB(...track.tones[one.name])
  if (!wantsDetail()) return
  const uniforms = Object.fromEntries(Object.entries(PICTURES).map(([kind, picture]) => [kind, preparePicture(DataTexture, picture)]))
  const colours = track.colours ?? 'own'
  for (const [surface, picture] of Object.entries(PICTURE_OF)) {
    const names = new Set(track[surface])
    const code = names.size ? paint(SURFACE[colours][surface], PICTURES[picture].metres * (track.scale ?? 1)) : ''
    for (const one of materials) if (names.has(one.name)) patch(one, `${colours}-${surface}`, code, uniforms[picture])
  }
}
