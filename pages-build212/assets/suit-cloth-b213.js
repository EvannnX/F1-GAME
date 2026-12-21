// Cloth of the race suit: woven fabric with soft wrinkles and a piped seam along the arm.
// Drawn once per car on two small canvases (colour and height).

const WIDTH = 512 // once around the arm
const HEIGHT = 1024 // from the cuff to the shoulder
const WRINKLES = 130
const SEAM = { at: 0.31, width: 0.035 } // share of the way around the arm
const REPEAT_WRAP = 1000 // THREE.RepeatWrapping

// Fixed sequence, so the suit looks the same in every race.
function createRandom(seed) {
  let state = seed
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296
    return state / 4294967296
  }
}

function canvasContext() {
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT })
  return canvas.getContext('2d')
}

// Wrinkles run around the arm, bend a little and gather near the cuff and the elbow.
function wrinkles(random) {
  return Array.from({ length: WRINKLES }, () => {
    const gather = random()
    const centre = gather < 0.35 ? 0.07 : gather < 0.75 ? 0.45 : random()
    const y = (centre + (random() - 0.5) * 0.26) * HEIGHT
    const x = random() * WIDTH
    const length = WIDTH * (0.12 + random() * 0.4)
    return { x, y, length, bend: (random() - 0.5) * 70, drop: (random() - 0.5) * 90, width: 5 + random() * 15, isRidge: random() > 0.45 }
  })
}

function strokeWrinkle(context, { x, y, length, bend, drop, width }, color) {
  context.strokeStyle = color
  for (const shift of [-WIDTH, 0, WIDTH]) {
    for (const [scale, alpha] of [[1, 0.1], [0.6, 0.14], [0.28, 0.18]]) {
      context.globalAlpha = alpha
      context.lineWidth = width * scale
      context.beginPath()
      context.moveTo(x + shift, y)
      context.quadraticCurveTo(x + shift + length / 2, y + bend, x + shift + length, y + drop)
      context.stroke()
    }
  }
  context.globalAlpha = 1
}

function drawWeave(context, light, dark) {
  for (let y = 0; y < HEIGHT; y += 4) {
    context.fillStyle = y % 8 ? light : dark
    context.fillRect(0, y, WIDTH, 2)
  }
  for (let x = 0; x < WIDTH; x += 4) {
    context.fillStyle = x % 8 ? light : dark
    context.fillRect(x, 0, 2, HEIGHT)
  }
}

export function createSuitCloth(T, { suit, accent }) {
  const folds = wrinkles(createRandom(7))
  const color = canvasContext()
  color.fillStyle = suit
  color.fillRect(0, 0, WIDTH, HEIGHT)
  drawWeave(color, 'rgba(255,255,255,.015)', 'rgba(0,0,0,.03)')
  const seamX = SEAM.at * WIDTH
  const seamWidth = SEAM.width * WIDTH
  color.fillStyle = accent
  color.fillRect(seamX, 0, seamWidth, HEIGHT)
  color.lineCap = 'round'
  for (const fold of folds) strokeWrinkle(color, fold, fold.isRidge ? '#ffffff18' : '#00000055')

  const height = canvasContext()
  height.fillStyle = '#808080'
  height.fillRect(0, 0, WIDTH, HEIGHT)
  drawWeave(height, 'rgba(255,255,255,.035)', 'rgba(0,0,0,.035)')
  height.lineCap = 'round'
  for (const fold of folds) strokeWrinkle(height, fold, fold.isRidge ? '#ffffff' : '#000000')
  height.fillStyle = 'rgba(0,0,0,.45)'
  height.fillRect(seamX - 3, 0, 3, HEIGHT)
  height.fillRect(seamX + seamWidth, 0, 3, HEIGHT)

  const textures = [color, height].map((context) => {
    const texture = new T.CanvasTexture(context.canvas)
    texture.wrapS = REPEAT_WRAP
    texture.anisotropy = 4
    return texture
  })
  const [map, bumpMap] = textures
  map.colorSpace = 'srgb'
  const material = new T.MeshStandardMaterial({ map, bumpMap, bumpScale: 3, roughness: 0.95, metalness: 0, envMapIntensity: 0.75 })
  return {
    material,
    dispose: () => [...textures, material].forEach((item) => item.dispose()),
  }
}
