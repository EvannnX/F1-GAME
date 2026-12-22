// The light of the Shanghai film for the race: a low sun, the film's sky, warm air and a road that shines towards the sun.

const SKY = new URL('sky-evening-b216.webp', import.meta.url).href
const SUN_DISTANCE = 180
// Where no shadows are baked for a track.
const USUAL_SUN = { height: 10, azimuth: 142 }
const RAD = Math.PI / 180

export const isEvening = () => new URLSearchParams(window.location.search).has('evening')

export const EVENING = {
  sky: SKY,
  sunInPicture: 0.5,
  ground: { near: [58, 47, 38], haze: [196, 170, 140] },
  sun: { color: '#ffbe84', intensity: 8.6 },
  fill: { color: '#c6c8cc', intensity: 0.5 },
  hemisphere: { sky: '#c6c8ca', ground: '#6b5a4a', intensity: 1.1 },
  fog: { color: '#d6b691', near: 60, far: 2100 },
  exposure: 1.2,
  environment: 0.95,
  bloom: 0.34,
  grade: { contrast: 0.5, saturation: 0.95, vignetteStrength: 0.26, warmth: 0.4 },
  road: { roughness: 0.68, specular: 0.5 },
  grain: 0.2,
}

/** Where the sun stands, seen from the car. Baked shadows only fit the sun they were baked with. */
export function eveningSun(target, { height, azimuth } = USUAL_SUN) {
  const flat = Math.cos(height * RAD) * SUN_DISTANCE
  return target.set(Math.cos(azimuth * RAD) * flat, Math.sin(height * RAD) * SUN_DISTANCE, Math.sin(azimuth * RAD) * flat)
}

/** Sets every light of the race scene. */
export function lightEvening({ scene, sun, fill, hemisphere, renderer, bloom }) {
  const { fog } = EVENING
  scene.fog.color.set(fog.color)
  scene.fog.near = fog.near
  scene.fog.far = fog.far
  sun.color.set(EVENING.sun.color)
  sun.intensity = EVENING.sun.intensity
  fill.color.set(EVENING.fill.color)
  fill.intensity = EVENING.fill.intensity
  hemisphere.color.set(EVENING.hemisphere.sky)
  hemisphere.groundColor.set(EVENING.hemisphere.ground)
  hemisphere.intensity = EVENING.hemisphere.intensity
  renderer.toneMappingExposure = EVENING.exposure
  scene.environmentIntensity = EVENING.environment
  if (bloom) bloom.strength = EVENING.bloom
}
