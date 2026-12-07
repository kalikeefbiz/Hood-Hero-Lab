#!/usr/bin/env node
// Body proportion check: measures character GLBs at the height the city scales them to, so a new
// body can be compared with the cast (docs/character-foundation/BODY_MALE_V1.md section 9).
//
//   node scripts/measure-body.mjs <model.glb>=<heightM|native>[@<clip>] ...
//
// Joint spans (shoulder joints, hip joints) do not depend on clothing or pose. Mesh widths are
// taken from skinned vertices in the bind pose, in horizontal bands at fixed fractions of the
// height, keeping only the torso (|x| under 0.62 × the shoulder-joint span plus 6 cm); clothed
// models measure wider than skin by the thickness of their clothes.
import { readFileSync } from "node:fs";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

function withoutTextures(path) {
  const b = readFileSync(path);
  const jl = b.readUInt32LE(12);
  const j = JSON.parse(b.subarray(20, 20 + jl));
  delete j.textures; delete j.images; delete j.samplers;
  for (const m of j.materials ?? []) {
    delete m.pbrMetallicRoughness?.baseColorTexture; delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
    delete m.normalTexture; delete m.emissiveTexture; delete m.occlusionTexture;
  }
  j.extensionsUsed = (j.extensionsUsed ?? []).filter((e) => e !== "KHR_texture_basisu" && e !== "EXT_texture_webp");
  j.extensionsRequired = (j.extensionsRequired ?? []).filter((e) => e !== "KHR_texture_basisu" && e !== "EXT_texture_webp");
  let js = Buffer.from(JSON.stringify(j));
  while (js.length % 4) js = Buffer.concat([js, Buffer.from(" ")]);
  const rest = b.subarray(20 + jl);
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4);
  head.writeUInt32LE(20 + js.length + rest.length, 8); head.writeUInt32LE(js.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const glb = Buffer.concat([head, js, rest]);
  return glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.length);
}

await MeshoptDecoder.ready;
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const parse = (path) => new Promise((res, rej) => loader.parse(withoutTextures(path), "", res, rej));
const SHOULDER = /^(upper_?arm[._]?l|upperarm_l|LeftArm|mixamorig:?LeftArm)$/i, SHOULDER_R = /^(upper_?arm[._]?r|upperarm_r|RightArm|mixamorig:?RightArm)$/i;
const HIP = /^(thigh[._]?l|thigh_l|LeftUpLeg|mixamorig:?LeftUpLeg)$/i, HIP_R = /^(thigh[._]?r|thigh_r|RightUpLeg|mixamorig:?RightUpLeg)$/i;

const rows = [];
for (const arg of process.argv.slice(2)) {
  const [files, rest = "native"] = arg.split("=");
  const [hs, clipName] = rest.split("@");
  const [file, ...animFiles] = files.split("+");
  const g = await parse(file);
  for (const f of animFiles) g.animations.push(...(await parse(f)).animations);
  const root = g.scene;
  // The city scales a model by its bind-pose height (Avatar / AvatarAdapter), so k comes from that.
  root.updateMatrixWorld(true);
  const bindBox = new THREE.Box3().setFromObject(root);
  const bindH = bindBox.max.y - bindBox.min.y;
  // Standing pose: the named clip (or "first") at 0.1 s, so arms hang as they do in the city.
  let posed = "bind pose";
  if (clipName) {
    const clip = clipName === "first" ? g.animations[0] : g.animations.find((a) => a.name === clipName);
    if (clip) {
      const mixer = new THREE.AnimationMixer(root);
      mixer.clipAction(clip).play(); mixer.setTime(Math.min(0.1, clip.duration / 2));
      posed = clip.name;
    } else posed = `bind pose (no clip "${clipName}")`;
  }
  root.updateMatrixWorld(true);
  // Skinned vertex positions in the bind pose (world space).
  // Each vertex is tagged by its strongest bone: torso (0), upper arm / shoulder (1), rest of the arm (2).
  const pts = [], tag = [];
  const v = new THREE.Vector3();
  const ARM = /arm|elbow|hand|wrist|finger|thumb|index|middle|ring|pinky|metacarpal|palm/i, UPPER = /^(upper_?arm|upperarm|LeftArm|RightArm|shoulder_helper|deltoid)/i;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const pos = o.geometry.attributes.position;
    const si = o.geometry.attributes.skinIndex, sw = o.geometry.attributes.skinWeight;
    for (let i = 0; i < pos.count; i += 1) {
      v.fromBufferAttribute(pos, i);
      let t = 0;
      if (o.isSkinnedMesh) {
        o.applyBoneTransform(i, v);
        let best = 0, w = -1;
        for (let c = 0; c < 4; c++) { const wc = sw.getComponent(i, c); if (wc > w) { w = wc; best = si.getComponent(i, c); } }
        const name = o.skeleton.bones[best]?.name ?? "";
        t = UPPER.test(name) ? 1 : ARM.test(name) ? 2 : 0;
      }
      v.applyMatrix4(o.matrixWorld);
      pts.push(v.x, v.y, v.z); tag.push(t);
    }
  });
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < pts.length; i += 3) { minY = Math.min(minY, pts[i]); maxY = Math.max(maxY, pts[i]); }
  const native = maxY - minY;                        // posed (standing) height, model units
  const H = hs === "native" ? bindH : Number(hs);     // height the city scales the bind pose to
  const k = H / bindH;
  const standing = native * k;
  const bone = (re) => { let b; root.traverse((o) => { if (!b && o.isBone && re.test(o.name)) b = o; }); return b?.getWorldPosition(new THREE.Vector3()); };
  const sL = bone(SHOULDER), sR = bone(SHOULDER_R), hL = bone(HIP), hR = bone(HIP_R);
  const span = (a, b) => (a && b ? a.distanceTo(b) * k : NaN);
  const shoulderSpan = span(sL, sR);
  // Bands are relative to the model's own centre line (mean x of the shoulder joints).
  const cx = sL && sR ? (sL.x + sR.x) / 2 : 0, cz = sL && sR ? (sL.z + sR.z) / 2 : 0;
  const half = (shoulderSpan * 0.62 + 0.06) / k;
  const band = (f, wide = false) => {
    const y = minY + f * native, h = 0.012 * native;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i += 3) {
      if (Math.abs(pts[i + 1] - y) > h) continue;
      const dx = pts[i] - cx;
      if (tag[i / 3] !== 0) continue;                       // torso, legs and head only
      if (!wide && Math.abs(dx) > half) continue;
      x0 = Math.min(x0, dx); x1 = Math.max(x1, dx); z0 = Math.min(z0, pts[i + 2] - cz); z1 = Math.max(z1, pts[i + 2] - cz);
    }
    return { w: (x1 - x0) * k, d: (z1 - z0) * k };
  };
  // Shoulder width across the deltoids, with the arms hanging: every vertex from 9 cm below to 2 cm
  // above the shoulder joints. Meaningless in a T/A bind pose, so only reported for a standing clip.
  let dl = -Infinity, dr = Infinity;
  const sy = sL && sR ? (sL.y + sR.y) / 2 : NaN;
  for (let i = 0; i < pts.length; i += 3) {
    const dy = (pts[i + 1] - sy) * k;
    if (dy < -0.09 || dy > 0.02) continue;
    dl = Math.max(dl, pts[i] - cx); dr = Math.min(dr, pts[i] - cx);
  }
  const deltoids = clipName && posed !== "bind pose" ? (dl - dr) * k : NaN;
  const chest = band(0.72), waist = band(0.6), hips = band(0.52), head = band(0.93), thigh = band(0.42);
  rows.push({ model: file.split("/").pop(), pose: posed.slice(0, 18), scaledTo: +H.toFixed(3), standing: +standing.toFixed(3),
    shoulderJoints: +shoulderSpan.toFixed(3), deltoids: +deltoids.toFixed(3), hipJoints: +span(hL, hR).toFixed(3),
    waistW: +waist.w.toFixed(3), hipsW: +hips.w.toFixed(3),
    thighsW: +thigh.w.toFixed(3), 
    deltoidsPerHeight: +(deltoids / standing).toFixed(3), hipsPerHeight: +(hips.w / standing).toFixed(3) });
}
console.table(rows);
console.log("JSON " + JSON.stringify(rows));
