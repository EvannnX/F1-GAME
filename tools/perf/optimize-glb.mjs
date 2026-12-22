// Shrinks a game GLB for the web while keeping node names, material names and primitive order intact
// (the runtime looks tracks up by those names).
// usage: node optimize-glb.mjs --modules=<dir with node_modules> --in=a.glb --out=b.glb [--kind=track|car]
//        [--maxTex=512] [--quality=72] [--join=1] [--baseError=0.015] [--sceneryError=0.25] [--triangles=250000]
//        [--detail=c.glb]  also writes the full-detail geometry of every part that was cut down hard;
//                          the game swaps it in after the race can already be played
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import zlib from 'node:zlib'

const opts = Object.fromEntries(process.argv.slice(2).map((arg) => arg.replace(/^--/, '').split(/=(.*)/s)))
const require = createRequire(`${opts.modules}/`)
const load = (name) => import(pathToFileURL(require.resolve(name)).href)
const { Document, NodeIO, PropertyType } = await load('@gltf-transform/core')
const { ALL_EXTENSIONS, EXTMeshoptCompression, EXTTextureWebP, KHRDracoMeshCompression } = await load('@gltf-transform/extensions')
const { compactPrimitive, dedup, dequantize, flatten, join, prune, reorder, weld } = await load('@gltf-transform/functions')
const { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } = await load('meshoptimizer')
const draco3d = require('draco3dgltf')
const sharp = require('sharp')

const IS_TRACK = (opts.kind ?? 'track') === 'track'
const MAX_TEXTURE = Number(opts.maxTex ?? 512)
const WEBP_QUALITY = Number(opts.quality ?? 72)
const SCENERY_ERROR_M = Number(opts.sceneryError ?? 0.25)
const BASE_ERROR_M = Number(opts.baseError ?? opts.sceneryError ?? 0.015)
const TRIANGLE_BUDGET = Number(opts.triangles ?? 0)
const ROAD_ERROR_M = Number(opts.roadError ?? 0.02)
const MIN_TRIANGLES = 120
const UV_STEPS = 8192
const UV_BITS = Number(opts.uvBits ?? 16)
const NORMAL_WEIGHT = Number(opts.normalWeight ?? 0.05)
const SNAP_M = 0.004
const CAR_SNAP_M = 0.0005

// Driving surface, kerbs and painted markings: their height feeds the physics, so keep them near-exact.
const ROAD = new RegExp([
  'road|tarmac|line|asph|groove|grv|kerb|curb|carpet|rug_blu|spec_glill|gridlines|skid|raceline',
  '^(14|15|16|17|10|12|13|18|20|21|22|23|24|28|32|33|35|2!0|9!0|out|pit_lane|prato|01_-_default)$',
  '^282_(5[014]|6[0-9]|9[2-4])$', '^material_41\\.001_(71|74|90)$',
  '^motorola_(96|81|82)$', '^11001mtl_14$', '^acuredbullring1051mtl\\.003_(3|13|39)$', '^tentrail_(32|30|31|64|11)$',
  // Only Bahrain drives on its merged material; elsewhere that name is scenery.
  ...(/bahrain/.test(opts.in ?? process.argv.join(' ')) ? ['^merged_materials$'] : []),
].join('|'), 'i')
// The runtime edits these sponsor boards and grid boxes by connected component: leave the topology untouched.
const EXACT = /sponsors_|emirates_|pirelli_1|rolex_pan|never_?d|heinek|dhl|pertonas|bettrer|formula__1000|blocchi|blok_dist|wall8|dispaly_pit|#material-03/i

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
MeshoptSimplifier.useExperimentalFeatures = true
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder,
  'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule(),
})
const raw = readFileSync(opts.in)
const doc = await io.readBinary(new Uint8Array(raw[0] === 0x1f ? zlib.gunzipSync(raw) : raw))
const root = doc.getRoot()
const triangleCount = () => root.listMeshes().flatMap((m) => m.listPrimitives())
  .reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0)
const trianglesBefore = triangleCount()

for (const ext of root.listExtensionsUsed()) {
  if (['KHR_draco_mesh_compression', 'EXT_meshopt_compression'].includes(ext.extensionName)) ext.dispose()
}

// Transmissive glass makes three.js draw the whole scene twice per frame; plain blending looks the same at race distance.
const GLASS_ALPHA = 0.35
for (const material of root.listMaterials()) {
  const transmission = material.getExtension('KHR_materials_transmission')
  if (!transmission) continue
  material.setExtension('KHR_materials_transmission', null).setAlphaMode('BLEND').setAlpha(Math.min(material.getAlpha(), GLASS_ALPHA))
  transmission.dispose()
}

const worldPositions = (position, matrix) => {
  const out = new Float32Array(position.getCount() * 3)
  const v = []
  for (let i = 0; i < position.getCount(); i++) {
    position.getElement(i, v)
    for (let axis = 0; axis < 3; axis++) out[i * 3 + axis] = matrix[axis] * v[0] + matrix[4 + axis] * v[1] + matrix[8 + axis] * v[2] + matrix[12 + axis]
  }
  return out
}

// Corrections to a track model: a folder with pictures and materials.json, which names
//   pictures        { material: file }   the picture a material shows
//   tileMetres      { material: size }   lay that picture flat on the ground, repeated every <size> metres
//   pushBackMetres  { material: depth }  move panels back along their normal, away from a sign they nearly touch
const correctMaterials = (folder) => {
  const { pictures, tileMetres, pushBackMetres } = JSON.parse(readFileSync(`${folder}/materials.json`, 'utf8'))
  const textures = new Map([...new Set(Object.values(pictures))].map((file) => [file, doc.createTexture(file)
    .setMimeType('image/png').setImage(new Uint8Array(readFileSync(`${folder}/${file}`)))]))
  const materials = new Map(root.listMaterials().map((material) => [material.getName(), material]))
  const missing = Object.keys({ ...pictures, ...tileMetres, ...pushBackMetres }).filter((name) => !materials.has(name))
  if (missing.length) throw new Error(`The model has no material ${missing.join(', ')}`)
  for (const [name, file] of Object.entries(pictures)) materials.get(name).setBaseColorTexture(textures.get(file))
  for (const texture of root.listTextures()) if (texture.listParents().every((parent) => parent === root)) texture.dispose()
  for (const node of root.listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const name = primitive.getMaterial()?.getName()
    if (tileMetres[name]) layFlat(primitive, node.getWorldMatrix(), tileMetres[name])
    if (pushBackMetres[name]) pushBack(primitive, node.getWorldMatrix(), pushBackMetres[name])
  }
  console.log(`replaced the picture of ${Object.keys(pictures).length} materials`)
}
const layFlat = (primitive, matrix, size) => {
  const world = worldPositions(primitive.getAttribute('POSITION'), matrix)
  const uvs = Float32Array.from({ length: world.length / 3 * 2 }, (_, i) => world[(i >> 1) * 3 + (i % 2 ? 2 : 0)] / size)
  primitive.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(uvs).setBuffer(root.listBuffers()[0]))
}
const pushBack = (primitive, matrix, depth) => {
  const position = primitive.getAttribute('POSITION'), indices = primitive.getIndices(), world = worldPositions(position, matrix)
  const at = (i) => [0, 1, 2].map((axis) => world[i * 3 + axis])
  const sums = new Float64Array(world.length)
  for (let i = 0; i < indices.getCount(); i += 3) {
    const corners = [0, 1, 2].map((k) => indices.getScalar(i + k)), [a, b, c] = corners.map(at)
    const u = b.map((v, axis) => v - a[axis]), w = c.map((v, axis) => v - a[axis])
    const normal = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
    for (const corner of corners) normal.forEach((v, axis) => { sums[corner * 3 + axis] += v })
  }
  // The node only turns and scales evenly, so its transposed matrix over the squared scale undoes it.
  const scaleSquared = matrix[0] ** 2 + matrix[1] ** 2 + matrix[2] ** 2, v = []
  const moved = new Float32Array(world.length)
  for (let i = 0; i < position.getCount(); i++) {
    position.getElement(i, v)
    const normal = [0, 1, 2].map((axis) => sums[i * 3 + axis]), length = Math.hypot(...normal) || 1
    for (let axis = 0; axis < 3; axis++) {
      moved[i * 3 + axis] = v[axis] + normal.reduce((sum, n, k) => sum + matrix[axis * 4 + k] * n, 0) / length * depth / scaleSquared
    }
  }
  primitive.setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(moved).setBuffer(root.listBuffers()[0]))
}

const usedUvSets = (material) => new Set(material
  ? doc.getGraph().listChildEdges(material)
    .filter((edge) => edge.getChild().propertyType === PropertyType.TEXTURE_INFO).map((edge) => edge.getChild())
    .concat(material.listExtensions().flatMap((ext) => doc.getGraph().listChildEdges(ext).map((e) => e.getChild()).filter((c) => c.propertyType === PropertyType.TEXTURE_INFO)))
    .map((info) => info.getTexCoord())
  : [0])

if (opts.corrections) correctMaterials(opts.corrections)

const snapUvs = (attribute) => {
  const source = attribute.getArray()
  if (!(source instanceof Float32Array)) return
  attribute.setArray(source.map((value) => Math.round(value * UV_STEPS) / UV_STEPS))
}

for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const material = primitive.getMaterial()
  const uvSets = usedUvSets(material)
  for (const semantic of primitive.listSemantics()) {
    const set = /^TEXCOORD_(\d)$/.exec(semantic)
    if (set && set[1] !== '0' && !uvSets.has(Number(set[1]))) primitive.setAttribute(semantic, null)
    // The shader derives tangents from UV derivatives when they are absent.
    if (semantic === 'TANGENT') primitive.setAttribute(semantic, null)
    if (set && primitive.getAttribute(semantic)) snapUvs(primitive.getAttribute(semantic))
  }
}
await doc.transform(weld())

const normalsOf = (primitive) => {
  const normal = primitive.getAttribute('NORMAL'); const v = []
  const out = new Float32Array(primitive.getAttribute('POSITION').getCount() * 3)
  if (normal) for (let i = 0; i < normal.getCount(); i++) { normal.getElement(i, v); out.set(v, i * 3) }
  return out
}

// Tiling textures repeat every whole UV unit, so each connected patch can be shifted near zero.
// That keeps full texel precision with far fewer bits.
const rebaseUvs = (primitive) => {
  const uv = primitive.getAttribute('TEXCOORD_0')
  const indices = primitive.getIndices()?.getArray()
  if (!uv || !indices || !(uv.getArray() instanceof Float32Array)) return
  const count = uv.getCount()
  const parent = Int32Array.from({ length: count }, (_, i) => i)
  const find = (i) => { let n = i; while (parent[n] !== n) n = parent[n] = parent[parent[n]]; return n }
  for (let i = 0; i < indices.length; i += 3) {
    parent[find(indices[i + 1])] = find(indices[i]); parent[find(indices[i + 2])] = find(indices[i])
  }
  const source = uv.getArray()
  const low = new Map()
  for (let i = 0; i < count; i++) {
    const patch = low.get(find(i)) ?? [Infinity, Infinity]
    low.set(find(i), [Math.min(patch[0], source[2 * i]), Math.min(patch[1], source[2 * i + 1])])
  }
  uv.setArray(source.map((value, k) => value - Math.floor(low.get(find(k >> 1))[k % 2])))
}
if (IS_TRACK) for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
  if (!EXACT.test(primitive.getMaterial()?.getName() ?? '')) rebaseUvs(primitive)
}

// Cars are exported at any scale; the game fits them to this length.
const CAR_LENGTH_M = 5
const metresPerUnit = (() => {
  if (IS_TRACK) return 1
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]
  for (const node of root.listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    worldPositions(primitive.getAttribute('POSITION'), node.getWorldMatrix())
      .forEach((value, k) => { low[k % 3] = Math.min(low[k % 3], value); high[k % 3] = Math.max(high[k % 3], value) })
  }
  return CAR_LENGTH_M / Math.max(...high.map((value, axis) => value - low[axis]))
})()
const snapM = IS_TRACK ? SNAP_M : CAR_SNAP_M

// Moving a texture by this fraction of its size counts as much as the full geometric error.
const UV_TOLERANCE = 0.02
const PROTECT_VERTEX = 2

const uvsOf = (primitive) => {
  const uv = primitive.getAttribute('TEXCOORD_0'); const v = []
  const out = new Float32Array(primitive.getAttribute('POSITION').getCount() * 2)
  if (uv) for (let i = 0; i < uv.getCount(); i++) { uv.getElement(i, v); out.set(v, i * 2) }
  return out
}
// Vertices that share a position but not a texture coordinate sit on a texture seam: never collapse across it.
const protectSeams = (positions, uvs) => {
  const first = new Map()
  const key = (i) => `${positions[3 * i]},${positions[3 * i + 1]},${positions[3 * i + 2]}`
  const seams = new Set()
  for (let i = 0; i < uvs.length / 2; i++) {
    const other = first.get(key(i))
    if (other === undefined) first.set(key(i), i)
    else if (Math.hypot(uvs[2 * i] - uvs[2 * other], uvs[2 * i + 1] - uvs[2 * other + 1]) > 1e-3) seams.add(key(i))
  }
  return Uint8Array.from({ length: uvs.length / 2 }, (_, i) => (seams.has(key(i)) ? PROTECT_VERTEX : 0))
}

// Trees, fences and other pictures with holes: the outline is in the texture, so the cards themselves must stay whole.
const CUTOUT_SHARE = 0.05
const cutouts = new Set()
if (IS_TRACK) for (const texture of root.listTextures()) {
  const { data, info } = await sharp(texture.getImage()).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  let holes = 0
  for (let i = 3; i < data.length; i += 4) if (data[i] < 128) holes += 1
  if (holes / (info.width * info.height) > CUTOUT_SHARE) cutouts.add(texture)
}

// Parts that mostly face up are ground: a moved edge there opens a gap the sky shows through.
const GROUND_SHARE = 0.75
const GROUND_ERROR_M = 0.08
const isGroundPart = (positions, indices) => {
  let up = 0, area = 0
  const edge = (from, to, axis) => positions[3 * to + axis] - positions[3 * from + axis]
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]]
    const x = edge(a, b, 1) * edge(a, c, 2) - edge(a, b, 2) * edge(a, c, 1)
    const y = edge(a, b, 2) * edge(a, c, 0) - edge(a, b, 0) * edge(a, c, 2)
    const z = edge(a, b, 0) * edge(a, c, 1) - edge(a, b, 1) * edge(a, c, 0)
    const size = Math.hypot(x, y, z)
    area += size
    if (Math.abs(y) > 0.8 * size) up += size
  }
  return up > GROUND_SHARE * area
}

// Whole cards (connected pieces), largest first.
const cardsOf = (positions, indices) => {
  const first = new Map()
  const ids = Int32Array.from({ length: positions.length / 3 }, (_, i) => {
    const key = `${positions[3 * i]},${positions[3 * i + 1]},${positions[3 * i + 2]}`
    if (!first.has(key)) first.set(key, i)
    return first.get(key)
  })
  const parent = Int32Array.from({ length: ids.length }, (_, i) => i)
  const find = (i) => { let n = i; while (parent[n] !== n) n = parent[n] = parent[parent[n]]; return n }
  for (let i = 0; i < indices.length; i += 3) for (const k of [1, 2]) parent[find(ids[indices[i + k]])] = find(ids[indices[i]])
  const cards = new Map()
  for (let i = 0; i < indices.length; i += 3) {
    const root = find(ids[indices[i]])
    if (!cards.has(root)) cards.set(root, { corners: [], low: [Infinity, Infinity, Infinity], high: [-Infinity, -Infinity, -Infinity] })
    const card = cards.get(root)
    for (const k of [0, 1, 2]) {
      card.corners.push(indices[i + k])
      for (const axis of [0, 1, 2]) {
        const value = positions[3 * indices[i + k] + axis]
        card.low[axis] = Math.min(card.low[axis], value); card.high[axis] = Math.max(card.high[axis], value)
      }
    }
  }
  const size = ({ low, high }) => Math.hypot(...high.map((value, axis) => value - low[axis]))
  return [...cards.values()].sort((a, b) => size(b) - size(a)).map(({ corners }) => corners)
}

const prepare = (primitive, matrix) => {
  const name = primitive.getMaterial()?.getName() ?? ''
  const isRoad = IS_TRACK && ROAD.test(name)
  // Exports have hairline cracks between panels; snapping (for connectivity only) lets them collapse.
  const exact = worldPositions(primitive.getAttribute('POSITION'), matrix).map((value) => value * metresPerUnit)
  const positions = isRoad ? exact : exact.map((value) => Math.round(value / snapM) * snapM)
  const normals = normalsOf(primitive), uvs = uvsOf(primitive)
  const attributes = new Float32Array(positions.length / 3 * 5)
  for (let i = 0; i < positions.length / 3; i++) {
    attributes.set(normals.subarray(3 * i, 3 * i + 3), 5 * i)
    attributes.set(uvs.subarray(2 * i, 2 * i + 2), 5 * i + 3)
  }
  const isCutout = cutouts.has(primitive.getMaterial()?.getBaseColorTexture())
  const source = new Uint32Array(primitive.getIndices().getArray())
  const isGround = IS_TRACK && !isRoad && isGroundPart(positions, source)
  const maxError = isRoad ? ROAD_ERROR_M : isGround ? Math.min(GROUND_ERROR_M, SCENERY_ERROR_M) : isCutout ? BASE_ERROR_M : SCENERY_ERROR_M
  return { primitive, name, isFlat: isRoad || isGround, isCutout, maxError, positions, attributes, locks: protectSeams(positions, uvs), source }
}
// Seams stay protected until a heavy part has already given up this much detail.
const SEAM_PROTECTION_LIMIT_M = 0.05
const simplifyTo = (part, error) => {
  const uvTolerance = UV_TOLERANCE * Math.max(1, error / BASE_ERROR_M)
  const keepsOutline = part.isFlat || part.isCutout
  const locks = keepsOutline || error < SEAM_PROTECTION_LIMIT_M ? part.locks : null
  const [next] = MeshoptSimplifier.simplifyWithAttributes(part.source, part.positions, 3, part.attributes, 5,
    [...Array(3).fill(NORMAL_WEIGHT * error), ...Array(2).fill(error / uvTolerance)], locks, 0, error,
    keepsOutline ? ['ErrorAbsolute', 'LockBorder'] : ['ErrorAbsolute', 'Permissive'])
  return { ...part, error, indices: next.length ? next : (part.indices ?? part.source) }
}

// The game centres a track on its bounding box and every saved position depends on that, so keep the original box on
// record. Same method as three.js: the box of each mesh, transformed, then boxed again.
const originalBounds = () => {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity]
  for (const node of root.listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const m = node.getWorldMatrix(), min = primitive.getAttribute('POSITION').getMinNormalized([]), max = primitive.getAttribute('POSITION').getMaxNormalized([])
    for (let corner = 0; corner < 8; corner++) {
      const v = [0, 1, 2].map((axis) => (corner >> axis & 1 ? max[axis] : min[axis]))
      for (let axis = 0; axis < 3; axis++) {
        const value = m[axis] * v[0] + m[4 + axis] * v[1] + m[8 + axis] * v[2] + m[12 + axis]
        low[axis] = Math.min(low[axis], value); high[axis] = Math.max(high[axis], value)
      }
    }
  }
  return { low, high }
}
if (IS_TRACK) root.listScenes()[0].setExtras({ ...root.listScenes()[0].getExtras(), bounds: originalBounds() })

// Every part starts with a small error. While the model is over budget, only its heaviest part gives up more detail,
// so signs, gantries and other light props keep their shape. Cut-out cards lose whole small cards instead of shape.
const ERROR_STEP = 1.5
const CARD_STEP = 0.8
const MIN_CARD_SHARE = Number(opts.minCards ?? 0.3)
const thinCards = (part) => {
  const cards = part.cards ?? cardsOf(part.positions, part.fine)
  const cardShare = Math.max(MIN_CARD_SHARE, (part.cardShare ?? 1) * CARD_STEP)
  return { ...part, cards, cardShare, indices: Uint32Array.from(cards.slice(0, Math.ceil(cards.length * cardShare)).flat()) }
}
// Light parts save nothing worth having, and the player can drive into them: the collider is built from this file.
const HEAVY_TRIANGLES = 1500
const canShrink = (part) => part.indices.length / 3 > HEAVY_TRIANGLES 
  && (part.isCutout && !part.isFlat ? (part.cardShare ?? 1) > MIN_CARD_SHARE : part.error < part.maxError)
const shrink = (part) => (part.isCutout && !part.isFlat ? thinCards(part) : simplifyTo(part, Math.min(part.maxError, part.error * ERROR_STEP)))
const simplifyToBudget = (parts) => {
  let current = parts.map((part) => {
    const fine = simplifyTo(part, Math.min(part.maxError, BASE_ERROR_M))
    return { ...fine, fine: fine.indices }
  })
  const fixed = trianglesBefore - current.reduce((sum, part) => sum + part.source.length / 3, 0)
  const total = () => fixed + current.reduce((sum, part) => sum + part.indices.length / 3, 0)
  while (total() > TRIANGLE_BUDGET) {
    const heaviest = current.filter(canShrink).sort((a, b) => b.indices.length - a.indices.length)[0]
    if (!heaviest) break
    current = current.map((part) => (part === heaviest ? shrink(part) : part))
  }
  return current
}

// Detail geometry is cut into tiles so the renderer can skip what is off screen.
const DETAIL_TILE_M = 120
const DETAIL_SHARE = 0.9
const detailParts = []
const collectDetail = ({ primitive, positions, fine, indices }) => {
  if (!opts.detail || indices.length > DETAIL_SHARE * fine.length) return
  const tiles = new Map()
  for (let i = 0; i < fine.length; i += 3) {
    const corners = [fine[i], fine[i + 1], fine[i + 2]]
    const tile = [0, 2].map((axis) => Math.floor(corners.reduce((sum, v) => sum + positions[3 * v + axis], 0) / 3 / DETAIL_TILE_M)).join()
    if (!tiles.has(tile)) tiles.set(tile, [])
    tiles.get(tile).push(...corners)
  }
  const attributes = primitive.listSemantics().map((semantic) => {
    const source = primitive.getAttribute(semantic)
    return { semantic, type: source.getType(), size: source.getElementSize(), normalized: source.getNormalized(), array: source.getArray() }
  })
  detailParts.push({ primitive, attributes, tiles: [...tiles] })
}
const writeDetail = async () => {
  const detail = new Document()
  const buffer = detail.createBuffer(), scene = detail.createScene()
  root.listMeshes().forEach((mesh, meshIndex) => mesh.listPrimitives().forEach((primitive, primitiveIndex) => {
    const part = detailParts.find((item) => item.primitive === primitive)
    if (!part) return
    for (const [cell, corners] of part.tiles) {
      const remap = new Map()
      const indices = Uint32Array.from(corners, (v) => { if (!remap.has(v)) remap.set(v, remap.size); return remap.get(v) })
      const tile = detail.createPrimitive().setIndices(detail.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer))
      for (const { semantic, type, size, normalized, array } of part.attributes) {
        const values = new array.constructor(remap.size * size)
        for (const [from, to] of remap) values.set(array.subarray(from * size, from * size + size), to * size)
        tile.setAttribute(semantic, detail.createAccessor().setType(type).setNormalized(normalized).setArray(values).setBuffer(buffer))
      }
      const name = `${meshIndex}:${primitiveIndex}`
      scene.addChild(detail.createNode(name).setExtras({ part: name, cell }).setMesh(detail.createMesh(name).addPrimitive(tile)))
    }
  }))
  // One invisible triangle per sharper texture: loaders only read textures that something uses.
  const corner = detail.createAccessor().setType('VEC3').setArray(new Float32Array(9)).setBuffer(buffer)
  root.listTextures().forEach((texture, index) => {
    const sharper = sharpTextures.get(texture)
    if (!sharper) return
    const material = detail.createMaterial(`image:${index}`)
      .setBaseColorTexture(detail.createTexture().setImage(sharper.image).setMimeType(sharper.mimeType))
    const holder = detail.createPrimitive().setAttribute('POSITION', corner).setMaterial(material)
    scene.addChild(detail.createNode(`image:${index}`).setExtras({ image: index }).setMesh(detail.createMesh().addPrimitive(holder)))
  })
  if (sharpTextures.size) detail.createExtension(EXTTextureWebP).setRequired(true)
  floatNormals(detail)
  await detail.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
  compressGeometry(detail)
  const bytes = Buffer.from(await io.writeBinary(detail))
  writeFileSync(opts.detail, bytes)
  const tiles = detailParts.reduce((sum, part) => sum + part.tiles.length, 0)
  const triangles = detailParts.reduce((sum, part) => sum + part.tiles.reduce((count, [, corners]) => count + corners.length / 3, 0), 0)
  console.log(`${opts.detail.split('/').pop()}: ${detailParts.length} parts, ${tiles} tiles, ${sharpTextures.size} textures, triangles ${triangles} bytes=${bytes.byteLength}`)
}

const simplified = []
// Parts nobody can see from outside, such as the steering wheel of an opponent.
if (opts.drop) for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
  if (new RegExp(opts.drop, 'i').test(primitive.getMaterial()?.getName() ?? '')) primitive.dispose()
}

if (opts.simplify !== 'off') {
  const matrices = new Map()
  for (const node of root.listNodes()) for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
    const indices = primitive.getIndices()
    const name = primitive.getMaterial()?.getName() ?? ''
    const isExact = opts.exact ? new RegExp(opts.exact, 'i').test(name) : IS_TRACK && EXACT.test(name)
    if (!matrices.has(primitive) && indices && indices.getCount() / 3 >= MIN_TRIANGLES && !isExact) matrices.set(primitive, node.getWorldMatrix())
  }
  for (const part of simplifyToBudget([...matrices].map(([primitive, matrix]) => prepare(primitive, matrix)))) {
    simplified.push([`${part.name} @${part.error.toFixed(3)}${part.isFlat ? ' flat' : ''}${part.isCutout ? ` cards ${(part.cardShare ?? 1).toFixed(2)}` : ''}`, part.source.length / 3, part.indices.length / 3])
    collectDetail(part)
    part.primitive.setIndices(doc.createAccessor().setType('SCALAR').setArray(part.indices).setBuffer(part.primitive.getIndices().getBuffer()))
    compactPrimitive(part.primitive)
  }
}

// One draw call per material for models the game never takes apart.
if (opts.join) await doc.transform(dequantize(), flatten(), join({ keepNamed: false }))

// Asphalt grain is what the player stares at: compress it gently.
const ROAD_WEBP_QUALITY = 90
const roadTextures = new Set(root.listMaterials().filter((material) => IS_TRACK && ROAD.test(material.getName())).map((material) => material.getBaseColorTexture()))
// With a detail file, the first download carries small scenery textures and the detail file the regular ones.
const FIRST_TEXTURE = 256
const FIRST_WEBP_QUALITY = 50
const MIN_TEXTURE_SAVING = 4000
const sharpTextures = new Map()
const toWebp = async (texture, maxSize, quality) => {
  const [width, height] = texture.getSize() ?? [maxSize, maxSize]
  const scale = Math.min(1, maxSize / Math.max(width, height))
  const bytes = await sharp(texture.getImage()).resize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), { fit: 'fill' })
    .webp({ quality, alphaQuality: 80, effort: 6, exact: true }).toBuffer()
  return bytes.byteLength < texture.getImage().byteLength || scale < 1 ? new Uint8Array(bytes) : null
}
for (const texture of root.listTextures()) {
  const isRoad = roadTextures.has(texture)
  const regular = await toWebp(texture, MAX_TEXTURE, isRoad ? ROAD_WEBP_QUALITY : WEBP_QUALITY)
  const small = opts.detail && !isRoad ? await toWebp(texture, FIRST_TEXTURE, FIRST_WEBP_QUALITY) : null
  const image = regular ?? texture.getImage()
  const isSplit = small && image.byteLength - small.byteLength > MIN_TEXTURE_SAVING
  if (isSplit) sharpTextures.set(texture, { image, mimeType: regular ? 'image/webp' : texture.getMimeType() })
  if (isSplit || regular) texture.setImage(isSplit ? small : regular).setMimeType('image/webp')
}
doc.createExtension(EXTTextureWebP).setRequired(true)

// Float normals let Draco use its compact octahedral encoding.
function floatNormals(document) {
  if (opts.codec === 'meshopt') return
  for (const mesh of document.getRoot().listMeshes()) for (const primitive of mesh.listPrimitives()) {
    const normal = primitive.getAttribute('NORMAL')
    if (!normal || normal.getArray() instanceof Float32Array) continue
    normal.setArray(normalsOf(primitive)).setNormalized(false)
  }
}
floatNormals(doc)
const uvRange = (attribute) => {
  const min = attribute.getMin([]), max = attribute.getMax([])
  return Math.max(max[0] - min[0], max[1] - min[1])
}
if (opts.verbose) for (const mesh of root.listMeshes()) for (const primitive of mesh.listPrimitives()) {
  const uv = primitive.getAttribute('TEXCOORD_0')
  const texels = uv ? uvRange(uv) / 2 ** UV_BITS * MAX_TEXTURE : 0
  if (texels > 1.5) console.log('    coarse uv', primitive.getMaterial()?.getName(), texels.toFixed(1), 'texels')
}

await doc.transform(
  dedup({ propertyTypes: [PropertyType.TEXTURE, PropertyType.ACCESSOR] }),
  prune({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.TEXTURE, PropertyType.BUFFER], keepAttributes: true }),
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
)
function compressGeometry(document) {
  if (opts.codec === 'meshopt') {
    document.createExtension(EXTMeshoptCompression).setRequired(true)
      .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
    return
  }
  // Integer positions and normals pass through Draco losslessly; only float UVs are quantized.
  document.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
    method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER, encodeSpeed: 1, decodeSpeed: 3,
    quantizationBits: { POSITION: 16, NORMAL: IS_TRACK ? 7 : 8, TEX_COORD: UV_BITS, COLOR: 8, GENERIC: 12 },
  })
}
compressGeometry(doc)

const glb = Buffer.from(await io.writeBinary(doc))
writeFileSync(opts.out, glb)
const mb = (bytes) => `${(bytes / 1e6).toFixed(2)}MB`
const textureBytes = root.listTextures().reduce((sum, t) => sum + t.getImage().byteLength, 0)
console.log(`${opts.out.split('/').pop()}: ${mb(raw.byteLength)} → ${mb(glb.byteLength)} (textures ${mb(textureBytes)}) triangles ${trianglesBefore | 0} → ${triangleCount() | 0} bytes=${glb.byteLength}`)
if (opts.verbose) for (const [name, before, after] of simplified.sort((a, b) => b[2] - a[2]).slice(0, 16)) console.log('   ', name, before, '→', after)
if (opts.detail) await writeDetail()
