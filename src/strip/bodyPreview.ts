// body.html: movement test for the body foundations (body-male-v1; ?body=female for body-female-v1). Loads the untextured base
// body on its clean game skeleton, plays every baked validation clip with cross-fades, moves the body
// over a striped floor at each locomotion clip's authored speed, prints a floor dot wherever a foot is
// down (dot = planted, streak = sliding), and layers two independent overrides on top of any clip:
// a head/neck look-around and a two-arm aim. Development tool: no game state, no saves.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import "./bodyPreview.css";

const params = new URLSearchParams(location.search);
const FEMALE = params.get("body") === "female";
const MODEL = params.get("m")
  ?? (FEMALE ? import.meta.env.VITE_BODY_FEMALE_MODEL as string | undefined : import.meta.env.VITE_BODY_MODEL as string | undefined)
  ?? `${import.meta.env.BASE_URL}assets/models/characters/${FEMALE ? "body-female-v1/body_female_v1.glb" : "body-male-v1/body_male_v1.glb"}`;
const FPS = 30;
/** Ground speed of each locomotion clip (m/s); everything else plays in place. Walk is the confident urban
 * walk from the owner's video reference (step 3v); WalkStroll and Jog are 100STYLE motion capture (CC BY 4.0)
 * at the captured speed; the rest are hand-keyed. */
const SPEED: Record<string, number> = FEMALE
  // Female v1: the same clips fitted to her body. The captured and video clips are timed to their speed
  // on her; the hand-keyed runs travel at her hip height over his (0.889).
  ? { Walk: 1.5, WalkStroll: 0.73, Jog: 1.69, Run: 3.73, Sprint: 5.51, RunWeaponLow: 3.73 }
  : { Walk: 1.58, WalkStroll: 0.83, Jog: 1.9, Run: 4.2, Sprint: 6.2, RunWeaponLow: 4.2 };
const ORDER = ["Idle", "IdleLookAround", "IdleRubHead", "IdlePhone", "IdlePockets", "Walk", "WalkStroll", "Jog", "Run", "Sprint", "RunWeaponLow", "TurnLeft", "TurnRight", "Squat", "Jump",
  "HeadNeck", "Arms", "HipKnee", "AimRaised", "AimOneHand"];
const LABEL: Record<string, string> = { IdleLookAround: "Look around", IdleRubHead: "Rub head", IdlePhone: "Phone", IdlePockets: "Pockets", WalkStroll: "Stroll", RunWeaponLow: "Run · weapon low", AimRaised: "Aim raised", AimOneHand: "Aim one hand",
  TurnLeft: "Turn L", TurnRight: "Turn R", HeadNeck: "Head/neck", HipKnee: "Hip/knee" };
const ARM_BONE = /^(clavicle|shoulder_helper|upperarm|elbow_helper|lowerarm|hand|metacarpal|thumb|index|middle|ring|pinky)/;

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>("#view");
$("h1").textContent = `${FEMALE ? "Female" : "Male"} body v1 · movement test`;
{
  const other = new URLSearchParams(params); other.delete("m");
  if (FEMALE) other.delete("body"); else other.set("body", "female");
  const sw = $<HTMLAnchorElement>("#bodyswitch");
  sw.href = `?${other}`; sw.textContent = FEMALE ? "Show male body" : "Show female body";
}
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2f38);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.7;
scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x3a3028, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
scene.add(sun, sun.target);
const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 200);

// Floor: 0.5 m stripes, so speed against the ground reads at a glance.
const stripes = document.createElement("canvas");
stripes.width = 128; stripes.height = 16;
const g = stripes.getContext("2d")!;
g.fillStyle = "#4b5058"; g.fillRect(0, 0, 128, 16);
g.fillStyle = "#565c65"; g.fillRect(0, 0, 64, 16);
g.fillStyle = "#e9e3d6"; g.fillRect(0, 0, 3, 16);
const tex = new THREE.CanvasTexture(stripes);
tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
tex.colorSpace = THREE.SRGBColorSpace;
const LEN = 400;
tex.repeat.set(LEN, 1);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 8), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.position.x = LEN / 2 - 20;
scene.add(floor);

const MAXP = 800;
const prints = new THREE.InstancedMesh(new THREE.CircleGeometry(0.025, 10).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0x7fd6ff }), MAXP);
prints.count = 0;
prints.frustumCulled = false;
prints.position.y = 0.004;
scene.add(prints);
let nextPrint = 0;
const clearPrints = () => { prints.count = 0; nextPrint = 0; };

// ---------------------------------------------------------------- model
const holder = new THREE.Group();          // moved along +X; the body faces +Z, so turn it to face the travel
holder.rotation.y = Math.PI / 2;
scene.add(holder);
const status = $("#readout");
let mixer: THREE.AnimationMixer | undefined;
const actions = new Map<string, THREE.AnimationAction>();
const bones = new Map<string, THREE.Bone>();
let current = "";
const info = { joints: 0, clips: 0, unbound: 0, height: 0, rest: {} as Record<string, number> };
let aimPose = new Map<string, THREE.Quaternion>();
const feet: { bone: THREE.Bone; floor: number }[] = [];
let skin: THREE.SkinnedMesh | undefined, skinRest = Infinity;
const footVerts: number[] = [];
const sv = new THREE.Vector3();
/** Lowest skinned vertex of the feet and shins relative to its rest height (metres), as drawn now. */
function lowestSkin() {
  if (!skin) return NaN;
  let lo = Infinity;
  for (const i of footVerts) lo = Math.min(lo, skin.getVertexPosition(i, sv).applyMatrix4(skin.matrixWorld).y);
  return lo - skinRest;
}

new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(MODEL).then((gltf) => {
  const root = gltf.scene;
  holder.add(root);
  let skinned: THREE.SkinnedMesh | undefined;
  // Each bone's own rest transform as loaded, before any clip has played: the floor reference below.
  const rest = new Map<THREE.Object3D, [THREE.Vector3, THREE.Quaternion, THREE.Vector3]>();
  root.traverse((o) => { if ((o as THREE.Bone).isBone) rest.set(o, [o.position.clone(), o.quaternion.clone(), o.scale.clone()]); });
  root.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone);
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) { skinned = o as THREE.SkinnedMesh; o.castShadow = true; }
  });
  info.joints = skinned?.skeleton.bones.length ?? 0;
  root.updateMatrixWorld(true);
  info.height = new THREE.Box3().setFromObject(root).max.y;
  mixer = new THREE.AnimationMixer(root);
  for (const clip of gltf.animations) {
    for (const t of clip.tracks) {
      const node = THREE.PropertyBinding.parseTrackName(t.name).nodeName;
      if (!THREE.PropertyBinding.findNode(root, node)) info.unbound++;
    }
    actions.set(clip.name, mixer.clipAction(clip));
  }
  info.clips = gltf.animations.length;
  // Aim layer: the arm bones of the raised-aim hold, sampled once.
  const aim = actions.get("AimRaised");
  if (aim) {
    aim.play(); mixer.setTime(30 / FPS); root.updateMatrixWorld(true);
    aimPose = new Map([...bones].filter(([n]) => ARM_BONE.test(n)).map(([n, b]) => [n, b.quaternion.clone()]));
    aim.stop();
  }
  // Floor height of each foot joint with the body standing at rest. (Not skeleton.pose(): that rebuilds
  // the bones in the skin's bind space and leaves out the model root's own transform.)
  mixer.stopAllAction();
  for (const [o, [p, q, sc]] of rest) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); }
  root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  for (const n of ["foot_l", "foot_r", "ball_l", "ball_r"]) {
    const b = bones.get(n); if (!b) continue;
    feet.push({ bone: b, floor: b.getWorldPosition(v).y });
    info.rest[n] = +v.y.toFixed(3);
  }
  // Skin check: the vertices of the lower legs and feet, and their lowest point at rest.
  if (skinned) {
    skin = skinned;
    for (let i = 0; i < skinned.geometry.attributes.position.count; i++) {
      skinned.getVertexPosition(i, v).applyMatrix4(skinned.matrixWorld);
      if (v.y < 0.25) footVerts.push(i);
      if (v.y < skinRest) skinRest = v.y;
    }
    info.rest.skin = +skinRest.toFixed(3);
  }
  buildButtons();
  play("Walk", 0);
  status.textContent = "";
}).catch((e) => { status.textContent = `Couldn't load: ${e?.message ?? e}`; });

// ---------------------------------------------------------------- controls
const clipBox = $("#clips");
function buildButtons() {
  for (const name of ORDER.filter((n) => actions.has(n))) {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.clip = name; b.textContent = LABEL[name] ?? name;
    b.addEventListener("click", () => play(name));
    clipBox.append(b);
  }
}
function play(name: string, fade = 0.3) {
  const next = actions.get(name);
  if (!next || name === current) return;
  const prev = actions.get(current);
  next.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(1).play();
  // Gait to gait keeps the stride phase (every locomotion clip starts on the same foot contact), as
  // the game avatar does; otherwise the fade would blend opposite legs and drop the body.
  if (prev && name in SPEED && current in SPEED) {
    const pd = prev.getClip().duration;
    next.time = ((prev.time % pd) / pd) * next.getClip().duration;
  }
  if (prev && fade > 0) prev.crossFadeTo(next, fade, false); else prev?.stop();
  current = name;
  if (!(name in SPEED)) clearPrints();
  for (const b of clipBox.querySelectorAll<HTMLButtonElement>("button")) b.setAttribute("aria-pressed", String(b.dataset.clip === name));
}
const toggle = (id: string) => {
  const b = $<HTMLButtonElement>(id);
  const st = { on: false, w: 0 };
  b.addEventListener("click", () => { st.on = !st.on; b.setAttribute("aria-pressed", String(st.on)); });
  return st;
};
const look = toggle("#look"), aimLayer = toggle("#aim");
let slow = 1, camMode = 0;
const slowBtn = $<HTMLButtonElement>("#slow");
slowBtn.addEventListener("click", () => {
  slow = slow === 1 ? 0.5 : slow === 0.5 ? 0.25 : 1;
  slowBtn.textContent = `Speed ${slow === 1 ? "1" : slow === 0.5 ? "½" : "¼"}×`;
});
const CAMS = ["side", "front", "3/4", "close"];
const camBtn = $<HTMLButtonElement>("#cam");
camBtn.addEventListener("click", () => { camMode = (camMode + 1) % CAMS.length; camBtn.textContent = `View: ${CAMS[camMode]}`; });

// ---------------------------------------------------------------- layers (run after the mixer)
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), eY = new THREE.Euler();
let t = 0;
// The mixer only rewrites a bone when its sampled value changes, so a layer applied on top of a held
// pose would pile up frame after frame. Each layered bone is put back to its clip value first.
const LAYERED = /^(neck_0[12]|head)$|^(clavicle|shoulder_helper|upperarm|elbow_helper|lowerarm|hand|metacarpal|thumb|index|middle|ring|pinky)/;
const clipPose = new Map<THREE.Bone, THREE.Quaternion>();
function restoreClipPose() { for (const [b, q] of clipPose) b.quaternion.copy(q); }
function saveClipPose() {
  for (const [n, b] of bones) if (LAYERED.test(n)) (clipPose.get(b) ?? clipPose.set(b, new THREE.Quaternion()).get(b)!).copy(b.quaternion);
}
function applyLayers(dt: number) {
  saveClipPose();
  for (const s of [look, aimLayer]) s.w += ((s.on ? 1 : 0) - s.w) * Math.min(1, dt * 6);
  if (aimLayer.w > 0.001) for (const [n, q] of aimPose) bones.get(n)?.quaternion.slerp(q, aimLayer.w);
  if (look.w > 0.001) {
    // Yaw and a little pitch about the body's up axis, split between neck and head.
    const yaw = Math.sin(t * 1.3) * 0.75 * look.w, pitch = Math.sin(t * 0.9) * 0.18 * look.w;
    for (const [n, k] of [["neck_01", 0.35], ["neck_02", 0.25], ["head", 0.4]] as const) {
      const b = bones.get(n); if (!b?.parent) continue;
      b.parent.getWorldQuaternion(qa);                     // express the world-up turn in the parent's frame
      eY.set(pitch * k, yaw * k, 0, "YXZ");
      qb.setFromEuler(eY);
      const hq = holder.getWorldQuaternion(new THREE.Quaternion());
      const turn = qa.clone().invert().multiply(hq).multiply(qb).multiply(hq.clone().invert()).multiply(qa);
      b.quaternion.premultiply(turn);
    }
  }
}

// ---------------------------------------------------------------- loop
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth < innerHeight ? 55 : 36;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
const clock = new THREE.Clock();
const m = new THREE.Matrix4(), v = new THREE.Vector3(), headV = new THREE.Vector3();
let x = 0, speed = 0, statT = 0, footMin = 0;
// Stand-in pistol for the weapon clips (review only, not a game prop): a grip across the palm and a
// slide over the thumb web, placed from the hand's own joints each frame (along the hand to the middle
// knuckle, thumb side toward the index knuckle), so it needs no per-skeleton calibration.
const gun = new THREE.Group();
{
  const mat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.5 });
  const part = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); m.castShadow = true; gun.add(m);
  };
  part(0.03, 0.035, 0.11, -0.03, 0.075, 0);      // grip (hand frame: +y to the knuckles, +z thumb side, -x palm)
  part(0.03, 0.2, 0.035, -0.03, 0.085, 0.07);    // slide and barrel
  gun.visible = false; scene.add(gun);
}
const GUN_CLIPS = new Set(["RunWeaponLow", "AimRaised", "AimOneHand"]);
const gh = new THREE.Vector3(), gm = new THREE.Vector3(), gi = new THREE.Vector3(), gp = new THREE.Vector3();
const gx = new THREE.Vector3(), gy = new THREE.Vector3(), gz = new THREE.Vector3(), gb = new THREE.Matrix4();
function placeGun() {
  const hand = bones.get("hand_r"), mid = bones.get("middle_01_r"), idx = bones.get("index_01_r"), pin = bones.get("pinky_01_r");
  gun.visible = !!(hand && mid && idx && pin) && (GUN_CLIPS.has(current) || aimLayer.w > 0.5);
  if (!gun.visible) return;
  hand!.getWorldPosition(gh); mid!.getWorldPosition(gm); idx!.getWorldPosition(gi); pin!.getWorldPosition(gp);
  gy.subVectors(gm, gh).normalize();
  gz.subVectors(gi, gp); gz.addScaledVector(gy, -gz.dot(gy)).normalize();
  gx.crossVectors(gy, gz);
  gun.matrix.copy(gb.makeBasis(gx, gy, gz).setPosition(gh)); gun.matrixAutoUpdate = false; gun.matrixWorldNeedsUpdate = true;
}

renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta()) * slow;
  t += dt;
  const target = SPEED[current] ?? 0;
  speed += (target - speed) * Math.min(1, dt * 6);        // the cross-fade and the ground speed ease together
  if (target === 0 && speed < 0.02) speed = 0;
  x += speed * dt;
  if (x > LEN - 60) { x = 0; clearPrints(); }
  holder.position.x = x;
  if (mixer) { restoreClipPose(); mixer.update(dt); applyLayers(dt); }
  holder.updateMatrixWorld(true);
  placeGun();
  footMin = Infinity;
  for (const f of feet) {
    f.bone.getWorldPosition(v);
    footMin = Math.min(footMin, v.y - f.floor);
    if (v.y > f.floor + 0.015) continue;
    m.makeTranslation(v.x, 0, v.z);
    prints.setMatrixAt(nextPrint, m);
    nextPrint = (nextPrint + 1) % MAXP;
    prints.count = Math.min(MAXP, prints.count + 1);
    prints.instanceMatrix.needsUpdate = true;
  }
  const cx = x;
  bones.get("head")?.getWorldPosition(headV);
  if (camMode === 0) { camera.position.set(cx, 1.15, 6.2); camera.lookAt(cx, 0.9, 0); }
  else if (camMode === 1) { camera.position.set(cx + 6, 1.2, 0); camera.lookAt(cx, 0.9, 0); }
  else if (camMode === 2) { camera.position.set(cx + 4, 1.5, 4); camera.lookAt(cx, 0.9, 0); }
  else { camera.position.set(cx + 0.8, headV.y - 0.2, 2.1); camera.lookAt(cx, headV.y - 0.3, 0); }
  sun.position.set(cx - 4, 10, 6); sun.target.position.set(cx, 0, 0);
  if ((statT += dt) > 0.25 && mixer && current) {
    statT = 0;
    const a = actions.get(current)!;
    const f = Math.floor((a.time * FPS) % (a.getClip().duration * FPS)) + 1;
    status.textContent = `${LABEL[current] ?? current} · frame ${f} · ${speed.toFixed(1)} m/s\n`
      + `lowest foot ${(lowestSkin() * 100).toFixed(1)} cm above the floor`;
  }
  renderer.render(scene, camera);
});

(window as unknown as { __body: unknown }).__body = {
  ready: () => info.clips > 0,
  info: () => ({ ...info, clipNames: [...actions.keys()] }),
  play: (n: string) => play(n, 0),
  /** Lowest foot joint relative to its rest height, in metres, at the last frame drawn. */
  footMin: () => footMin,
  /** Lowest skinned foot or shin vertex relative to the body's lowest point at rest, in metres. */
  skinMin: () => lowestSkin(),
  /** True once any cross-fade has finished and a single clip is playing. */
  settled: () => [...actions.values()].filter((a) => a.enabled && a.isRunning()).length === 1,
  /** Every clip alone, stepped at `perFrame` samples per 30 fps frame (three.js interpolates between
   * the baked frames): the lowest foot skin vs the standing body, in metres, and the clip time of it. */
  sweep: (perFrame = 4) => {
    if (!mixer) return {};
    const out: Record<string, { min: number; t: number }> = {};
    const was = current; mixer.stopAllAction(); current = "";
    for (const [name, a] of actions) {
      a.reset().setEffectiveWeight(1).play();
      const n = Math.round(a.getClip().duration * FPS * perFrame);
      let lo = Infinity, at = 0;
      for (let i = 0; i <= n; i++) {
        mixer.setTime(i / (FPS * perFrame)); holder.updateMatrixWorld(true);
        const y = lowestSkin(); if (y < lo) { lo = y; at = i / (FPS * perFrame); }
      }
      a.stop(); out[name] = { min: +lo.toFixed(4), t: +at.toFixed(3) };
    }
    if (was) play(was, 0);
    return out;
  },
};
