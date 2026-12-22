// Repairs to the scenery of single tracks: things that stand in the road, trees that turn black, mountains that vanish in the haze and gaps in the ground.

const TRACKS = {
  'red-bull-ring': {
    foliage: /1051Mtl\.003_(30|90)$/,
    distant: /1051Mtl\.003_(55|93)$/,
    ground: /1051Mtl\.003_(3|4|29|37|39|59|83)$/,
  },
  spa: {
    foliage: /^(trees[12]_2022|treesline|bushesB)\.001$/,
    strays: { Object_47: 12 }, // cones across the last chicane
  },
  bahrain: { strays: { Object_32: 4.5, Object_222: 4.5 } }, // posts on the kerbs and a box by the straight
  'yas-marina': { strays: { Object_111: 20, Object_117: 20, Object_96: 4 } }, // legs of gantries that are gone, posts on the kerbs
}
// strays: name of the mesh and how near the racing line, in metres, its pieces are taken away.
const WELD = 1000
const MAX_HAZE = 0.5
const SKIRT_M = 0.6
const REACH_M = 70
const SNAP = 50
const FRONT_SIDE = 0

const materialsOf = (mesh) => [mesh.material].flat()
const meshesOf = (root, names) => {
  const found = []
  root.traverse((mesh) => { if (mesh.isMesh && names && materialsOf(mesh).some((one) => names.test(one?.name ?? ''))) found.push(mesh) })
  return found
}

/** Adds a change to the shaders of a material, on top of what is there already. */
function patch(material, name, change) {
  const before = material.onBeforeCompile
  const key = material.customProgramCacheKey
  material.onBeforeCompile = (shader, renderer) => {
    before.call(material, shader, renderer)
    change(shader)
  }
  material.customProgramCacheKey = () => `${key.call(material)}-${name}`
  material.needsUpdate = true
}

// Leaves are flat pictures whose normals point anywhere. Lit from above they are equally bright instead of black on one side.
const LIT_FROM_ABOVE = `float faceDirection = 1.0;
  vec3 normal = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
  vec3 nonPerturbedNormal = normal;`
const LIMITED_HAZE = `#ifdef USE_FOG
    float haze = min(${MAX_HAZE.toFixed(2)}, smoothstep(fogNear, fogFar * 2.0, vFogDepth));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, haze);
  #endif`

/** Changes to the materials. They come last, after the other helpers have set up theirs. */
export function finishScenery(root, trackId) {
  const track = TRACKS[trackId]
  if (!track) return
  const materials = new Set()
  root.traverse((mesh) => { if (mesh.isMesh) materialsOf(mesh).forEach((one) => materials.add(one)) })
  for (const material of materials) {
    const name = material?.name ?? ''
    if (track.foliage?.test(name)) {
      patch(material, 'leaves', (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', LIT_FROM_ABOVE)
      })
    }
    if (track.distant?.test(name)) {
      patch(material, 'haze', (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', LIMITED_HAZE)
      })
    }
  }
}

/** Open edges of the ground get a short skirt, so a gap between two surfaces shows ground instead of sky. */
export function closeGroundGaps(T, root, trackId, { points, size }) {
  const names = TRACKS[trackId]?.ground
  if (!names) return
  root.updateMatrixWorld(true)
  const cell = REACH_M * size
  const near = new Set(points.flatMap(([x, z]) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `${Math.floor(x / cell) + i},${Math.floor(z / cell) + j}`))))
  const edges = new Map()
  const corner = [new T.Vector3(), new T.Vector3(), new T.Vector3()]
  for (const mesh of meshesOf(root, names)) {
    if (mesh.userData.driveVisualChunk || Array.isArray(mesh.material)) continue
    const { position, uv } = mesh.geometry.attributes
    const index = mesh.geometry.index
    const count = index ? index.count : position.count
    for (let i = 0; i + 2 < count; i += 3) {
      const ids = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k))
      ids.forEach((id, k) => corner[k].fromBufferAttribute(position, id).applyMatrix4(mesh.matrixWorld))
      if (!near.has(`${Math.floor(corner[0].x / cell)},${Math.floor(corner[0].z / cell)}`)) continue
      const keys = corner.map((p) => `${Math.round(p.x * SNAP)},${Math.round(p.y * SNAP)},${Math.round(p.z * SNAP)}`)
      for (let k = 0; k < 3; k += 1) {
        const n = (k + 1) % 3
        if (keys[k] === keys[n]) continue
        const key = keys[k] < keys[n] ? `${keys[k]}|${keys[n]}` : `${keys[n]}|${keys[k]}`
        if (edges.has(key)) edges.set(key, null)
        else edges.set(key, { mesh, ends: [k, n].map((c) => ({ p: corner[c].clone(), uv: uv ? [uv.getX(ids[c]), uv.getY(ids[c])] : [0, 0] })) })
      }
    }
  }
  const byMaterial = new Map()
  for (const edge of edges.values()) {
    if (!edge) continue
    const list = byMaterial.get(edge.mesh.material) ?? []
    list.push(edge.ends)
    byMaterial.set(edge.mesh.material, list)
  }
  const toRoot = root.matrixWorld.clone().invert()
  for (const [material, list] of byMaterial) {
    const position = [], uv = [], normal = []
    for (const [a, b] of list) {
      const low = (e) => ({ ...e, p: e.p.clone().setY(e.p.y - SKIRT_M * size) })
      // Both windings with one side each: the back of a double-sided face would be lit from below, which is black.
      for (const e of [a, b, low(a), b, low(b), low(a), b, a, low(a), low(b), b, low(a)]) {
        const p = e.p.clone().applyMatrix4(toRoot)
        position.push(p.x, p.y, p.z)
        uv.push(...e.uv)
        normal.push(0, 1, 0)
      }
    }
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.BufferAttribute(new Float32Array(position), 3))
    geometry.setAttribute('uv', new T.BufferAttribute(new Float32Array(uv), 2))
    geometry.setAttribute('normal', new T.BufferAttribute(new Float32Array(normal), 3))
    const skirtMaterial = material.clone()
    skirtMaterial.side = FRONT_SIDE
    const skirt = new T.Mesh(geometry, skirtMaterial)
    skirt.name = 'ground-gap-skirt'
    skirt.userData.driveVisualChunk = true
    skirt.receiveShadow = true
    skirt.raycast = () => {}
    root.add(skirt)
  }
}

/** The connected pieces of a mesh, each as a list of the first corners of its faces. */
function piecesOf(position, index) {
  const count = index ? index.count : position.count
  const corner = (i) => (index ? index.getX(i) : i)
  const head = new Map()
  const find = (key) => {
    let at = key
    while (head.get(at) !== at) at = head.get(at)
    head.set(key, at)
    return at
  }
  const keyOf = (id) => [position.getX(id), position.getY(id), position.getZ(id)].map((v) => Math.round(v * WELD)).join()
  const keys = Array.from({ length: count }, (_, i) => keyOf(corner(i)))
  keys.forEach((key) => head.set(key, key))
  for (let i = 0; i + 2 < count; i += 3) {
    head.set(find(keys[i + 1]), find(keys[i]))
    head.set(find(keys[i + 2]), find(keys[i]))
  }
  const pieces = new Map()
  for (let i = 0; i + 2 < count; i += 3) {
    const key = find(keys[i])
    if (pieces.has(key)) pieces.get(key).push(i)
    else pieces.set(key, [i])
  }
  return [...pieces.values()]
}

/** Takes away what stands in or beside the road and does not belong there. Returns how many pieces went. */
export function removeStrays(T, root, trackId, { points, size }) {
  const strays = TRACKS[trackId]?.strays ?? {}
  const meshes = []
  root.updateMatrixWorld(true)
  root.traverse((mesh) => { if (mesh.isMesh && strays[mesh.name]) meshes.push(mesh) })
  const at = new T.Vector3()
  return meshes.reduce((removed, mesh) => {
    const { index, attributes } = mesh.geometry
    const reach = strays[mesh.name] * size
    const corner = (i) => (index ? index.getX(i) : i)
    const isNear = (faces) => faces.some((i) => [0, 1, 2].some((k) => {
      at.fromBufferAttribute(attributes.position, corner(i + k)).applyMatrix4(mesh.matrixWorld)
      return points.some(([x, z]) => Math.hypot(x - at.x, z - at.z) < reach)
    }))
    const pieces = piecesOf(attributes.position, index)
    const kept = pieces.filter((faces) => !isNear(faces))
    if (kept.length === pieces.length) return removed
    // A new geometry also tells the loader not to bring the pieces back with the detailed version of this mesh.
    const geometry = mesh.geometry.clone()
    geometry.setIndex(new T.BufferAttribute(new Uint32Array(kept.flat().flatMap((i) => [corner(i), corner(i + 1), corner(i + 2)])), 1))
    mesh.geometry = geometry
    if (kept.length === 0) mesh.visible = false
    return removed + pieces.length - kept.length
  }, 0)
}
