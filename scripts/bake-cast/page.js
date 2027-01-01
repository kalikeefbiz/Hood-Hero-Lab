// Runs in the browser, on BHLab's own modules (see ../bake-cast.mjs): dresses one person exactly as BHLab's
// pages do, finds out which triangles can ever be seen, and paints everything they wear into one picture.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { adapt } from '/hero/deform.js'
import { Pose, STOUT, TRIM } from '/hero/pose.js'
import { Motion } from '/character/3/motion.js'
import { names, V } from '/character/3/rig.js'
import { BodyRig } from '/bodies/fit.js'
import { typeOf } from '/bodies/types.js'
import { Closet } from '/wardrobe/wear.js'
import { opening } from '/wardrobe/cloth.js'
import { ITEMS, OUTFITS } from '/wardrobe/items.js'
import { fitTo, fromA01, ownShape } from '/wardrobe/fit.js'
import { pieces, RACK } from '/wardrobe/rack.js'
import { lookOf } from '/wardrobe/gangs.js'

const renderer = new T.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true })
const scene = new T.Scene()
const STEP = 1 / 60
/** How much sharper than plain cloth each part of the picture is painted. */
const SHARP = { head: 2.4, hands: 1.1, feet: 1.35, neck: 1.2, wrist: 1.2 }

/** A look's pieces. Besides the rack's own colours, a piece can be any '#rrggbb'. */
function clothes(look) {
  const free = new Map(), plain = Object.fromEntries(Object.entries(look).map(([slot, ref]) => { const [id, colour] = (ref || '').split(':'); if (colour?.[0] !== '#') return [slot, ref]; free.set(id, colour); return [slot, id] }))
  return pieces(plain).map(p => free.has(p.id) ? { ...p, dye: { ...RACK[p.id].dye, colour: free.get(p.id) } } : p)
}

/** id alone: somebody from gangs.js. outfit: a character with a model and clothes of their own. */
async function dress({ id, model: file, type: typeId, look, outfit, own: whole = !!file }) {
  const type = typeOf(typeId || id), model = (await new GLTFLoader().loadAsync(file || `/gang/people/${id}.glb`)).scene
  const rig = new BodyRig(type), pose = new Pose(type.stout ? STOUT : TRIM), still = new T.Vector2()
  const palette = new T.DataTexture(rig.palette, 2 * names.length, 1, T.RGBAFormat, T.FloatType), skins = []
  model.traverse(o => { if (o.isSkinnedMesh) skins.push(o) })
  skins.forEach(whole ? ownShape(type) : fromA01(type))
  const draw = skin => adapt(skin, rig, palette, still)
  const own = skins.map(skin => { const mesh = draw(skin); mesh.name = skin.name; skin.parent.add(mesh); skin.removeFromParent(); return mesh })
  const closet = new Closet(model, draw, { fit: fitTo(type), swap: !whole })
  if (whole) await closet.outfit(OUTFITS[outfit])
  else if (!await closet.change(clothes(look || lookOf(id)))) throw Error('the clothes did not go on')
  const meshes = [...own, ...closet.meshes].filter(m => m.visible)
  // Wardrobe makers (caps and pendants) return TextureLoader placeholders
  // synchronously. A cold bake would permanently paint those parts white.
  const prints = meshes.filter(m => m.material.map && !m.material.map.image)
  const deadline = performance.now() + 30000
  while (prints.some(m => !m.material.map.image)) {
    if (performance.now() >= deadline) {
      const missing = prints.filter(m => !m.material.map.image).map(m => m.userData.piece || m.name)
      throw Error(`Missing wardrobe prints for ${id}: ${missing.join(', ')}`)
    }
    await new Promise(resolve => setTimeout(resolve, 16))
  }
  const root = new T.Group(); root.add(model); scene.add(root)
  return { type, model, root, rig, pose, palette, closet, meshes }
}

const partOf = mesh => ITEMS[mesh.userData.piece]?.slot ?? (/Head/.test(mesh.name + mesh.parent?.name) ? 'head' : /Hands/.test(mesh.name + mesh.parent?.name) ? 'hands' : 'ink')

/** A copy of a mesh's material whose last word is `code`. `flat`: laid out by its place in the picture. */
function variant(mesh, key, code, flat) {
  const from = mesh.material, m = from.clone()
  m.transparent = false; m.blending = T.NoBlending; if (flat) { m.side = T.DoubleSide; m.depthTest = false }
  m.customProgramCacheKey = () => `${key}|${from.customProgramCacheKey()}|${mesh.uuid}`
  m.onBeforeCompile = (s, r) => {
    from.onBeforeCompile(s, r)
    mesh.userData.uniforms = s.uniforms
    s.uniforms.place = mesh.userData.place
    s.vertexShader = (flat ? 'uniform vec3 place;\n' : 'attribute vec3 tri; varying vec3 vTri;\n') + s.vertexShader.replace('#include <fog_vertex>', flat
      ? 'gl_Position = vec4((uv * place.z + place.xy) * 2. - 1., 0., 1.);' : 'vTri = tri;')
    s.fragmentShader = (flat ? '' : 'varying vec3 vTri;\n') + s.fragmentShader.replace('#include <dithering_fragment>', code)
  }
  return m
}

/** Triangles somebody can see, in any of the ways this person stands, walks, runs and aims. */
function visible(him, apart = []) {
  let total = 0
  const copies = him.meshes.map(mesh => {
    const g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone(), n = g.attributes.position.count / 3, tri = new Uint8Array(9 * n)
    for (let i = 0; i < n; i++) { const c = total + i + 1; for (let k = 0; k < 3; k++) tri.set([c >> 16, c >> 8 & 255, c & 255], 9 * i + 3 * k) }
    g.setAttribute('tri', new T.BufferAttribute(tri, 3, true))
    const copy = new T.Mesh(g, variant(mesh, 'id', 'gl_FragColor = vec4(vTri, 1.);'))
    copy.frustumCulled = false; mesh.parent.add(copy); mesh.visible = false
    const first = total; total += n
    return { mesh, copy, first, n }
  })
  const seen = new Uint8Array(total + 1), W = 512, H = 1024, target = new T.WebGLRenderTarget(W, H), px = new Uint8Array(4 * W * H)
  const camera = new T.OrthographicCamera(-0.55, 0.55, 1.1, -1.1, 0.1, 10)
  const look = (y, span, turn, tilt) => {
    Object.assign(camera, { left: -span / 2, right: span / 2, top: span, bottom: -span }); camera.updateProjectionMatrix()
    camera.position.set(Math.sin(turn) * Math.cos(tilt) * 4, y + Math.sin(tilt) * 4, Math.cos(turn) * Math.cos(tilt) * 4); camera.lookAt(0, y, 0)
    renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(scene, camera)
    renderer.readRenderTargetPixels(target, 0, 0, W, H, px)
    for (let i = 0; i < px.length; i += 4) seen[px[i] << 16 | px[i + 1] << 8 | px[i + 2]] = 1
  }
  const stand = (speed, at, kind) => {
    const m = new Motion(); let time = 0
    him.pose.set?.(kind)
    if (speed) m.world.radius = m.bound = 1e6
    for (let t = 0; t < at; t += STEP) { time += STEP; m.tick(STEP, { move: V(0, 0, +!!speed), speed: speed || 1 }); him.rig.follow(m.rig); him.pose.apply(him.rig, STEP, time, !speed); him.pose.saved = null }
    him.model.position.copy(m.pos).negate()
    him.palette.image.data = him.rig.skin(); him.palette.needsUpdate = true
    for (const { mesh } of copies) mesh.userData.weights.value.set(him.rig.morph)
  }
  const around = (n, tilt, y = 0.92, span = 1.12) => { for (let i = 0; i < n; i++) look(y, span, (i + (tilt > 0.3 ? 0.5 : 0)) / n * 2 * Math.PI, tilt) }
  stand(0, 1, 'off'); around(10, 0.05); around(6, 0.6); around(4, -0.35)
  around(12, 0.05, 1.62, 0.26); around(8, 0.7, 1.62, 0.26); around(6, -0.3, 1.55, 0.26)   // the head, close up
  for (const at of [1.2, 1.35, 1.5]) { stand(1.37, at, 'off'); around(8, 0.1) }
  for (const at of [1.2, 1.38]) { stand(3.4, at, 'off'); around(8, 0.1) }
  for (const kind of ['one', 'two']) { stand(0, 1, kind); around(8, 0.1) }
  // and what shows once a piece is taken off them
  for (const { mesh, copy } of copies) if (apart.includes(mesh.userData.piece)) copy.visible = false
  if (apart.length) { stand(0, 1, 'off'); around(10, 0.05); around(6, 0.6); stand(3.4, 1.2, 'off'); around(8, 0.1) }
  renderer.setRenderTarget(null); target.dispose()
  // and whatever touches those: the edges of what was seen, and slivers thinner than a pixel
  return copies.map(({ mesh, copy, first, n }) => {
    const P = copy.geometry.attributes.position, at = new Map(), ids = new Uint32Array(3 * n)
    for (let i = 0; i < 3 * n; i++) { const k = `${Math.round(P.getX(i) * 2e4)},${Math.round(P.getY(i) * 2e4)},${Math.round(P.getZ(i) * 2e4)}`; if (!at.has(k)) at.set(k, at.size); ids[i] = at.get(k) }
    const keep = Uint8Array.from({ length: n }, (_, i) => seen[first + i + 1])
    const near = new Uint8Array(at.size)
    for (let i = 0; i < n; i++) if (keep[i]) for (let k = 0; k < 3; k++) near[ids[3 * i + k]] = 1
    for (let i = 0; i < n; i++) if (near[ids[3 * i]] || near[ids[3 * i + 1]] || near[ids[3 * i + 2]]) keep[i] = 1
    copy.removeFromParent(); copy.geometry.dispose()
    return keep
  })
}

/** Places on the picture: every texture gets a square patch, sized by how much of the body it covers. */
function layout(parts, size) {
  const groups = new Map()
  for (const p of parts) {
    const map = p.mesh.material.map, key = map?.image ? map.source.uuid : p.mesh.uuid
    if (!groups.has(key)) groups.set(key, { parts: [], u0: Infinity, v0: Infinity, u1: -Infinity, v1: -Infinity, world: 0, flat: 0, sharp: 0, plain: !map?.image || !p.mesh.geometry.attributes.uv })
    const g = groups.get(key), { position: P, uv } = p.mesh.geometry.attributes
    g.parts.push(p); g.sharp = Math.max(g.sharp, SHARP[p.part] || 1)
    const a = V(), b = V(), c = V()
    for (let t = 0; t < p.index.length; t += 3) {
      const [i, j, k] = p.index.subarray(t, t + 3)
      g.world += b.fromBufferAttribute(P, j).sub(a.fromBufferAttribute(P, i)).cross(c.fromBufferAttribute(P, k).sub(a)).length() / 2
      if (g.plain || !uv) continue
      g.flat += Math.abs((uv.getX(j) - uv.getX(i)) * (uv.getY(k) - uv.getY(i)) - (uv.getX(k) - uv.getX(i)) * (uv.getY(j) - uv.getY(i))) / 2
      for (const q of [i, j, k]) { g.u0 = Math.min(g.u0, uv.getX(q)); g.v0 = Math.min(g.v0, uv.getY(q)); g.u1 = Math.max(g.u1, uv.getX(q)); g.v1 = Math.max(g.v1, uv.getY(q)) }
    }
  }
  const list = [...groups.values()], PAD = 6
  const place = k => {
    for (const g of list) {
      g.scale = g.plain ? 0 : Math.min(k * g.sharp * Math.sqrt(g.world / Math.max(1e-6, g.flat)), Math.max(g.parts[0].mesh.material.map.image.width, 512))
      g.w = g.plain ? 8 : Math.ceil((g.u1 - g.u0) * g.scale) + 2 * PAD; g.h = g.plain ? 8 : Math.ceil((g.v1 - g.v0) * g.scale) + 2 * PAD
    }
    // first free spot, lowest first, on a coarse grid
    const C = 8, n = size / C, used = new Uint8Array(n * n)
    for (const g of [...list].sort((a, b) => b.h * b.w - a.h * a.w)) {
      const w = Math.ceil(g.w / C), h = Math.ceil(g.h / C); let ok = false
      for (let y = 0; y + h <= n && !ok; y++) for (let x = 0; x + w <= n; x++) {
        let hit = 0
        for (let j = 0; j < h && !hit; j++) for (let i = w - 1; i >= 0; i--) if (used[(y + j) * n + x + i]) { hit = i + 1; break }
        if (hit) { x += hit - 1; continue }
        for (let j = 0; j < h; j++) used.fill(1, (y + j) * n + x, (y + j) * n + x + w)
        g.x = x * C; g.y = y * C; ok = true; break
      }
      if (!ok) return false
    }
    return true
  }
  let low = 50, high = 6000
  for (let i = 0; i < 13; i++) { const mid = (low + high) / 2; if (place(mid)) low = mid; else high = mid }
  if (!place(low)) throw Error('the picture is too small')
  for (const g of list) for (const p of g.parts) p.place = g.plain ? { x: (g.x + 4) / size, y: (g.y + 4) / size, s: 0 } : { x: (g.x + PAD - g.u0 * g.scale) / size, y: (g.y + PAD - g.v0 * g.scale) / size, s: g.scale / size }
  return list.map(g => ({ parts: g.parts.map(p => `${p.part}:${p.mesh.name}/${p.mesh.material.name}`), x: g.x, y: g.y, w: g.w, h: g.h, u: [g.u0, g.v0, g.u1, g.v1] }))
}

/** Paint one kind of picture (colour or surface), and grow every patch's edge outwards. */
function paint(parts, size, kind) {
  const target = new T.WebGLRenderTarget(size, size), stage = new T.Scene(), camera = new T.Camera(), px = new Uint8Array(4 * size * size)
  for (const p of parts) {
    const m = p.mesh.material, g = p.mesh.geometry.clone(); g.setIndex(new T.BufferAttribute(p.index, 1))
    const code = kind === 'color'
      ? 'vec3 lin = clamp(diffuseColor.rgb, 0., 1.); gl_FragColor = vec4(mix(1.055 * pow(lin, vec3(1. / 2.4)) - .055, lin * 12.92, step(lin, vec3(.0031308))), 1.);'
      : m.normalMap ? 'vec3 bump = texture2D(normalMap, vNormalMapUv).xyz * 2. - 1.; bump.xy *= normalScale; gl_FragColor = vec4(normalize(bump) * .5 + .5, 1.);' : 'gl_FragColor = vec4(.5, .5, 1., 1.);'
    p.mesh.userData.place = { value: new T.Vector3(p.place.x, p.place.y, p.place.s) }
    if (!p.place.s) g.setDrawRange(0, 0)
    const copy = new T.Mesh(g, variant(p.mesh, kind, code, true)); copy.frustumCulled = false; stage.add(copy)
  }
  stage.add(new T.HemisphereLight())
  renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(stage, camera)
  renderer.readRenderTargetPixels(target, 0, 0, size, size, px); renderer.setRenderTarget(null); target.dispose()
  for (const p of parts) if (!p.place.s) {
    const c = p.mesh.material.color.clone().convertLinearToSRGB(), v = kind === 'color' ? [c.r * 255, c.g * 255, c.b * 255, 255] : [128, 128, 255, 255]
    const X = Math.round(p.place.x * size), Y = Math.round(p.place.y * size)
    for (let y = Y - 2; y < Y + 2; y++) for (let x = X - 2; x < X + 2; x++) px.set(v, 4 * (y * size + x))
  }
  for (let round = 0; round < 12; round++) {
    const was = px.slice()
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = 4 * (y * size + x); if (was[i + 3]) continue
      let r = 0, g = 0, b = 0, n = 0
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= size || Y >= size) continue; const j = 4 * (Y * size + X); if (was[j + 3]) { r += was[j]; g += was[j + 1]; b += was[j + 2]; n++ } }
      if (n) px.set([r / n, g / n, b / n, 255], i)
    }
  }
  if (kind === 'color') for (let i = 0; i < px.length; i += 4) { if (!px[i + 3]) px.set([90, 80, 75, 255], i) } else for (let i = 0; i < px.length; i += 4) if (!px[i + 3]) px.set([128, 128, 255, 255], i)
  return px
}

/** The detective's leather coat on somebody who isn't one: the lettering on the chest is painted over with the leather round it. */
function unbadge(parts, size, bump, color, relief) {
  const coat = parts.find(p => p.mesh.userData.piece === 'detective-coat'); if (!coat?.place.s) return
  const { position: P, uv } = coat.mesh.geometry.attributes, inside = new Map()
  for (let t = 0; t < coat.index.length; t += 3) {
    const v = [...coat.index.subarray(t, t + 3)], at = v.map(i => [P.getX(i), P.getY(i), P.getZ(i)])
    if (!at.some(([x, y, z]) => x > 0.1 && x < 0.195 && y > 1.25 && y < 1.35 && z > 0)) continue
    const a = v.map(i => [(coat.place.x + uv.getX(i) * coat.place.s) * size, (coat.place.y + uv.getY(i) * coat.place.s) * size])
    const area = (a[1][0] - a[0][0]) * (a[2][1] - a[0][1]) - (a[2][0] - a[0][0]) * (a[1][1] - a[0][1]); if (!area) continue
    for (let y = Math.floor(Math.min(...a.map(q => q[1]))); y <= Math.max(...a.map(q => q[1])); y++) for (let x = Math.floor(Math.min(...a.map(q => q[0]))); x <= Math.max(...a.map(q => q[0])); x++) {
      const w1 = ((x + 0.5 - a[0][0]) * (a[2][1] - a[0][1]) - (a[2][0] - a[0][0]) * (y + 0.5 - a[0][1])) / area, w2 = ((a[1][0] - a[0][0]) * (y + 0.5 - a[0][1]) - (x + 0.5 - a[0][0]) * (a[1][1] - a[0][1])) / area
      if (Math.min(w1, w2, 1 - w1 - w2) > -0.1) inside.set(y * size + x, 1)
    }
  }
  const cells = [...inside.keys()], mid = [0, 1, 2].map(k => cells.map(c => color[4 * c + k]).sort((a, b) => a - b)[cells.length >> 1]), odd = new Set()
  for (const c of cells) if (Math.hypot(...mid.map((m, k) => color[4 * c + k] - m)) > 45) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (inside.has(c + y * size + x)) odd.add(c + y * size + x)
  // from its edge inwards, each texel takes the average of the leather beside it
  while (odd.size) {
    const ring = [...odd].map(c => [c, [c - 1, c + 1, c - size, c + size].filter(n => inside.has(n) && !odd.has(n))]).filter(([, n]) => n.length); if (!ring.length) break
    for (const [c, near] of ring) for (let k = 0; k < 3; k++) color[4 * c + k] = near.reduce((s, n) => s + color[4 * n + k], 0) / near.length + (((c * 7919) >> 3) % 7) - 3
    for (const [c] of ring) { odd.delete(c); const x = Math.floor((c % size) * bump / size), y = Math.floor(Math.floor(c / size) * bump / size); relief.set([128, 128, 255, 255], 4 * (y * bump + x)) }
  }
}

const text = array => { const b = new Uint8Array(array.buffer, array.byteOffset, array.byteLength); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode(...b.subarray(i, i + 32768)); return btoa(s) }

window.bake = async (who, { size = 2048, bump = 1024 } = {}) => {
  const him = await dress(who), outer = him.closet.inSlot('outer')
  const rows = outer ? opening(him.closet.worn.get(outer), ITEMS[outer].crop) : null
  const keep = visible(him, who.apart)
  // Raised arms pull a jacket open further than any stand above: the shirt goes on a hand's width behind its edge,
  // and no skin is left inside the sleeves to look at.
  const sleeved = outer && !ITEMS[outer].vest
  him.meshes.forEach((mesh, i) => {
    const { position: P, skinIndex: J, skinWeight: W } = mesh.geometry.attributes, all = mesh.geometry.index, top = rows && mesh.userData.uniforms?.under?.value === 1, skin = sleeved && !mesh.userData.piece && partOf(mesh) === 'ink'
    if (!top && !skin) return
    const arm = v => { let w = 0; for (let k = 0; k < 4; k++) if (/^(upperArm|chest|clavicle|spine)/.test(names[J.getComponent(v, k)])) w += W.getComponent(v, k); return w > 0.6 }
    for (let t = 0; t < keep[i].length; t++) {
      const v = [0, 1, 2].map(k => all ? all.getX(3 * t + k) : 3 * t + k)
      if (skin) { if (v.every(arm) && v.every(n => P.getY(n) < 1.42)) keep[i][t] = 0; continue }
      if (v.every(n => { const x = P.getX(n), y = P.getY(n), edge = rows[Math.min(31, Math.max(0, Math.floor((y - 0.86) / 0.64 * 32))) + (x > 0 ? 0 : 32)]; return P.getZ(n) > 0 && y < 1.5 && edge < 8 && Math.abs(x) < edge + 0.08 })) keep[i][t] = 1
    }
  })
  const parts = him.meshes.map((mesh, i) => {
    const all = mesh.geometry.index, n = keep[i].length, index = []
    for (let t = 0; t < n; t++) if (keep[i][t]) for (let k = 0; k < 3; k++) index.push(all ? all.getX(3 * t + k) : 3 * t + k)
    return { mesh, part: partOf(mesh), index: Uint32Array.from(index), of: n }
  }).filter(p => p.index.length)
  const u = p => p.mesh.userData.uniforms, SEEN = 32, LOW = 0.86, HIGH = 1.5
  const ramp = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
  const out = parts.map(p => {
    const g = p.mesh.geometry, A = g.attributes, n = A.position.count, s = u(p), m = p.mesh.material
    const lift = new Float32Array(n), position = new Float32Array(3 * n), tucked = rows && s?.under?.value === 1
    for (let i = 0; i < n; i++) {
      const at = V().fromBufferAttribute(A.position, i), y = at.y
      if (s?.lift) lift[i] = (s.lift.value + (s.waist.value - s.lift.value) * ramp(1.12, 1.04, y)) * (s.throat.value ? ramp(1.55, 1.51, y) : 1)
      // a top goes in behind its jacket's edge: the same step as wardrobe/cloth.js takes when it is drawn
      if (tucked && y < HIGH) {
        const row = Math.min(SEEN - 1, Math.max(0, Math.floor((y - LOW) / (HIGH - LOW) * SEEN))), edge = rows[row + (at.x > 0 ? 0 : SEEN)]
        if (edge < 8) at.addScaledVector(V(at.x, 0, at.z + 0.01).normalize(), -0.036 * ramp(1.45, 1.41, y) * (rows.crop ? ramp(rows.crop, rows.crop + 0.05, y) : 1) * (at.z < 0 ? 1 : ramp(edge - 0.014, edge + 0.006, Math.abs(at.x))))
      }
      at.toArray(position, 3 * i)
    }
    const flat = (a, w, Type = Float32Array) => a ? Type.from({ length: n * w }, (_, i) => a.getComponent(i / w | 0, i % w)) : null
    return {
      part: p.part, apart: who.apart?.includes(p.mesh.userData.piece) ? p.mesh.userData.piece : null, name: `${p.mesh.name}/${m.name}`, metal: m.metalness, rough: m.roughness, roughMap: !!m.roughnessMap, metalMap: !!m.metalnessMap, side: m.side, alpha: m.alphaTest, see: m.transparent, of: p.of, count: n, tucked,
      index: text(p.index), position: text(position), normal: text(flat(A.normal, 3)), joints: text(flat(A.skinIndex, 4, Uint8Array)), weights: text(flat(A.skinWeight, 4)), lift: text(lift),
      correct: [0, 1, 2, 3].map(k => A['correct' + k] && text(flat(A['correct' + k], 4, Int16Array))),
    }
  })
  for (const p of parts) p.mesh.userData.under?.(null)
  const map = layout(parts, size)
  parts.forEach((p, i) => { const uv = p.mesh.geometry.attributes.uv, n = out[i].count, to = new Float32Array(2 * n); for (let k = 0; k < n; k++) { to[2 * k] = p.place.x + (uv && p.place.s ? uv.getX(k) * p.place.s : 0); to[2 * k + 1] = p.place.y + (uv && p.place.s ? uv.getY(k) * p.place.s : 0) } out[i].uv = text(to) })
  const color = paint(parts, size, 'color'), relief = paint(parts, bump, 'bump')
  if (who.civilian) unbadge(parts, size, bump, color, relief)
  const pictures = { color: text(color), bump: text(relief) }
  scene.remove(him.root)
  return { type: him.type, raise: him.closet.raised, parts: out, map, size, bump, pictures }
}
window.ready = true
