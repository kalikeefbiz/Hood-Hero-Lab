// combat.html: the combat test range. The real player controller, avatar and follow camera, driving
// the existing Crime, Combat & Justice API through an isolated, disposable fixture campaign
// (combatRange.ts). The page renders what CCJ returns and supplies the host's observations (who is
// present, what the crosshair ray hits); it decides no outcome itself and never touches storage.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { PlayerController } from "./player/controller";
import { Avatar, protagonistMC, withModelUrl } from "./player/avatar";
import { FollowCamera } from "./player/followCamera";
import type { Rect } from "./cityMap";
import { CombatRange, RANGE_OPPONENTS, RANGE_WEAPONS, type RangeOpponent } from "./combatRange";
import type { EquipmentId } from "../systems/Equipment";
import "./combatPreview.css";

// Absolute urls pass through: a host may serve the model elsewhere (scripts/build-combat-preview.mjs --model).
const url = (p: string) => (/^(\/|https?:)/.test(p) ? p : `${import.meta.env.BASE_URL}${p}`);
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>("#range");
const status = $("#status");

// ---------------------------------------------------------------- renderer and light
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 200);
const hemi = new THREE.HemisphereLight(0x9fb6e0, 0x4a3428, 0.9);
const sun = new THREE.DirectionalLight(0xffb27a, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 120 });
sun.shadow.bias = -0.0005;
sun.position.set(-30, 12, -20);
scene.add(hemi, sun, sun.target);
const lamp = new THREE.PointLight(0xffc27a, 0, 18, 1.6);
lamp.position.set(2.6, 4.6, 1.2);
scene.add(lamp);

// ---------------------------------------------------------------- the lot
const W = 13; // half size of the walkable lot, metres
function canvasTex(size: number, paint: (g: CanvasRenderingContext2D) => void, repeat = 1) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  paint(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 8;
  return t;
}
const asphalt = canvasTex(512, (g) => {
  g.fillStyle = "#3a3633"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) {
    const v = 40 + Math.random() * 40;
    g.fillStyle = `rgba(${v + 10},${v + 6},${v},0.35)`;
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
}, 8);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
// Painted bays along the south side.
const paint = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.8 });
for (let i = -3; i <= 3; i++) {
  const line = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 4.5), paint);
  line.rotation.x = -Math.PI / 2;
  line.position.set(i * 2.8, 0.01, 9.5);
  scene.add(line);
}

const brick = canvasTex(256, (g) => {
  g.fillStyle = "#6e3226"; g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#4a2219";
  for (let y = 0; y < 256; y += 32) {
    g.fillRect(0, y, 256, 3);
    for (let x = (y / 32) % 2 ? 0 : 32; x < 256; x += 64) g.fillRect(x, y, 3, 32);
  }
});
const solids: Rect[] = [];
const obstacles: THREE.Object3D[] = []; // what an aim ray can strike before a figure
function block(id: string, x: number, z: number, sx: number, sz: number, h: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), mat);
  m.position.set(x, h / 2, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
  obstacles.push(m);
  solids.push({ id, x0: x - sx / 2, x1: x + sx / 2, z0: z - sz / 2, z1: z + sz / 2 });
}
const wallMat = (w: number, h: number) => {
  const t = brick.clone(); t.needsUpdate = true; t.repeat.set(w / 2.2, h / 2.2);
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
};
block("wall-n", 0, -W - 0.3, 2 * W + 1.2, 0.6, 3.2, wallMat(2 * W, 3.2));
block("wall-w", -W - 0.3, 0, 0.6, 2 * W, 3.2, wallMat(2 * W, 3.2));
block("wall-e", W + 0.3, -4, 0.6, 2 * W - 8, 3.2, wallMat(2 * W - 8, 3.2));
const crate = new THREE.MeshStandardMaterial({ color: 0x7b6447, roughness: 0.85 });
block("crate-a", -5, -3, 1.2, 1.2, 1.1, crate);
block("crate-b", -3.9, -3.2, 0.9, 0.9, 0.8, crate);
block("dumpster", 9.6, -10.6, 2.6, 1.4, 1.5, new THREE.MeshStandardMaterial({ color: 0x2f5a3c, roughness: 0.6, metalness: 0.3 }));
// Lamp post.
const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 4.8, 10), new THREE.MeshStandardMaterial({ color: 0x2a2a2e, metalness: 0.6, roughness: 0.4 }));
post.position.set(3.0, 2.4, 1.2);
post.castShadow = true;
const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshStandardMaterial({ color: 0x222222, emissive: 0xffc27a, emissiveIntensity: 0 }));
bulb.position.copy(lamp.position);
scene.add(post, bulb);
obstacles.push(post);

// Range figures: the fixture's three generic set contacts, as plain stand-in figures (no character
// art). Whether one is hit, hurt or down is CCJ's call; the figure only shows it.
const NAMES: Record<RangeOpponent, string> = { "contact-blips": "Blips contact", "contact-muds": "Muds contact", "contact-angels": "Angels contact" };
const TINT: Record<RangeOpponent, number> = { "contact-blips": 0x3d63b8, "contact-muds": 0x7a5530, "contact-angels": 0x9a9aa6 };
function tag(text: string) {
  const c = document.createElement("canvas"); c.width = 256; c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = "#120e0ccc"; g.beginPath(); g.roundRect(4, 8, 248, 48, 22); g.fill();
  g.fillStyle = "#f4ede2"; g.font = "600 24px system-ui, sans-serif"; g.textAlign = "center"; g.fillText(text, 128, 41);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false }));
  sp.scale.set(1.3, 0.33, 1); sp.position.y = 2.15; sp.renderOrder = 2;
  return sp;
}
interface Figure { id: RangeOpponent; group: THREE.Group; pose: THREE.Group; meshes: THREE.Mesh[]; ring: THREE.Mesh; mat: THREE.MeshStandardMaterial; fall: number }
const figures: Figure[] = [];
const circles: { x: number; z: number; r: number }[] = [];
RANGE_OPPONENTS.forEach((id, i) => {
  const [x, z] = [[-4, -9], [2.5, -10], [8, -4]][i];
  const mat = new THREE.MeshStandardMaterial({ color: TINT[id], roughness: 0.7 });
  const skin = new THREE.MeshStandardMaterial({ color: 0x8a6a55, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.9, 4, 12), mat);
  body.position.y = 0.88;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), skin);
  head.position.y = 1.62;
  const pose = new THREE.Group(); // tips over about the feet when CCJ reports the figure down
  for (const m of [body, head]) { m.castShadow = true; m.userData.characterId = id; pose.add(m); }
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), new THREE.MeshBasicMaterial({ color: 0xff3b2a, transparent: true, opacity: 0.85 }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; ring.visible = false;
  const group = new THREE.Group();
  group.add(pose, ring, tag(`${NAMES[id]} · fixture`));
  group.position.set(x, 0, z);
  scene.add(group);
  figures.push({ id, group, pose, meshes: [body, head], ring, mat, fall: 0 });
  circles.push({ x, z, r: 0.3 });
});
// ---------------------------------------------------------------- player
const player = new PlayerController({
  x: 0, z: 4, heading: Math.PI, // facing north, towards the range figures
  solids: { rects: solids, segments: [], circles, bounds: { x0: -W, x1: W, z0: -W, z1: W } },
  arrivalKinds: [],
});
const ktx2 = new KTX2Loader().setTranscoderPath(url("basis/")).detectSupport(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
const modelUrl = import.meta.env.VITE_MC_MODEL as string | undefined;
const spec = modelUrl ? withModelUrl(protagonistMC(), modelUrl) : protagonistMC();
const avatar = new Avatar(spec, loader, url);
scene.add(avatar.root);
const cam = new FollowCamera(camera, canvas, player.heading, solids);
cam.distance = 4.2;

// ---------------------------------------------------------------- input
const pad = $("#pad"), knob = pad.querySelector<HTMLElement>(".knob")!;
const stick = { x: 0, y: 0 };
let padId: number | null = null;
function padMove(e: PointerEvent) {
  const r = pad.getBoundingClientRect();
  const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const max = r.width / 2, len = Math.min(max, Math.hypot(dx, dy)), a = Math.atan2(dy, dx);
  knob.style.transform = `translate(${Math.cos(a) * len}px, ${Math.sin(a) * len}px)`;
  stick.x = (Math.cos(a) * len) / max;
  stick.y = -(Math.sin(a) * len) / max;
  pad.classList.toggle("run", len / max >= player.runAt);
}
pad.addEventListener("pointerdown", (e) => { padId = e.pointerId; pad.setPointerCapture(e.pointerId); padMove(e); e.preventDefault(); });
pad.addEventListener("pointermove", (e) => { if (e.pointerId === padId) padMove(e); });
const padEnd = (e: PointerEvent) => {
  if (e.pointerId !== padId) return;
  padId = null; stick.x = stick.y = 0; knob.style.transform = ""; pad.classList.remove("run");
};
pad.addEventListener("pointerup", padEnd);
pad.addEventListener("pointercancel", padEnd);
const keys = new Set<string>();
addEventListener("keydown", (e) => keys.add(e.key.toLowerCase()));
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());

// ---------------------------------------------------------------- CCJ range
let range = new CombatRange();
const feed = $("#feed"), startBtn = $<HTMLButtonElement>("#start"), cross = $("#cross"), log = $("#log");
const ammo = $("#ammo"), carryBtn = $<HTMLButtonElement>("#carry"), reloadBtn = $<HTMLButtonElement>("#reload");
const aimBtn = $<HTMLButtonElement>("#aim"), fireBtn = $<HTMLButtonElement>("#fire");
const weaponBtns = [...document.querySelectorAll<HTMLButtonElement>(".weapons button")];
let speed = 1;
let aiming = false;
let lastDraw: "drawOneHand" | "drawTwoHand" = "drawOneHand";
const drawClip = (id: EquipmentId | null) => (id === "law-19" ? "drawOneHand" : "drawTwoHand");
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Show the latest CCJ answer: its own wording for a denial. */
function say(text: string, ok = true) {
  feed.textContent = text;
  feed.classList.toggle("no", !ok);
}
function report(r: { ok: boolean; reason?: string }) {
  say(range.log[0]?.text ?? (r.ok ? "" : r.reason ?? ""), r.ok);
  refresh();
}

/** Equip through CCJ. Its rule: equipping another weapon puts the drawn one away (play the holster). */
function selectWeapon(id: EquipmentId) {
  const wasDrawn = range.firearm.drawn;
  const r = range.equip(id);
  if (r.ok && wasDrawn && !range.firearm.drawn) holsterAnim();
  report(r);
}
function holsterAnim() {
  setAim(false);
  avatar.perform(lastDraw === "drawTwoHand" ? "holsterTwoHand" : "holster");
}
function toggleCarry() {
  if (!avatar.loaded) return;
  if (range.firearm.drawn) {
    const r = range.holster();
    if (r.ok) holsterAnim();
    report(r);
  } else {
    const r = range.draw();
    if (r.ok) { lastDraw = drawClip(range.firearm.equipped); avatar.perform(lastDraw); }
    report(r);
  }
}
/** Aim stance: the held end pose of the draw, an over-the-shoulder camera and a crosshair. */
let restoreView: { distance: number; pitch: number } | null = null;
function setAim(on: boolean) {
  if (on === aiming) return;
  if (on && !range.firearm.drawn) return say("Draw first.", false);
  aiming = on;
  aimBtn.setAttribute("aria-pressed", String(on));
  cross.classList.toggle("show", on);
  if (on) {
    restoreView = { distance: cam.distance, pitch: cam.pitch };
    cam.yaw = player.heading;
    const tall = innerHeight > innerWidth; // portrait is narrow: stand back so the MC doesn't fill the side
    Object.assign(cam, { distance: tall ? 3.6 : 2.4, pitch: 0.16, shoulder: tall ? 0.45 : 0.55, aimAhead: 10 });
    lastDraw = drawClip(range.firearm.equipped);
    if (!avatar.oneShot?.startsWith("act:draw")) avatar.perform(lastDraw, true, { fromEnd: 0.2 });
  } else {
    Object.assign(cam, { shoulder: 0, aimAhead: 0, ...restoreView });
    if (avatar.oneShot?.startsWith("act:draw")) avatar.release();
  }
}

/**
 * The host's aim observation: the first thing the crosshair ray strikes. A standing figure is the
 * target unless something blocks the line from the MC's gun to it (then an environmental miss).
 */
const ray = new THREE.Raycaster();
function aimQuery() {
  ray.setFromCamera(new THREE.Vector2(0, 0), camera);
  ray.far = 80;
  const live = figures.filter((f) => range.status(f.id) === "active").flatMap((f) => f.meshes);
  const hit = ray.intersectObjects([...live, ...obstacles, ground], false)[0];
  const point = hit?.point ?? ray.ray.at(60, new THREE.Vector3());
  let targetId: string | null = hit?.object.userData.characterId ?? null;
  if (targetId) {
    const from = new THREE.Vector3(player.x, 1.4, player.z), to = point.clone().sub(from);
    ray.set(from, to.clone().normalize());
    ray.far = to.length() - 0.05;
    if (ray.intersectObjects(obstacles, false).length) targetId = null;
  }
  return { targetId, point };
}

// Shot effects (presentation): muzzle flash, tracer, impact.
const flash = new THREE.PointLight(0xffc066, 0, 6, 2);
const tracer = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: 0xffe2a0, transparent: true }));
const puff = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), new THREE.MeshBasicMaterial({ color: 0xfff1c0, transparent: true }));
tracer.visible = puff.visible = false;
scene.add(flash, tracer, puff);
let fxT = 1;
function muzzle() {
  const gun = avatar.root.getObjectByName("Law19");
  const hand = gun?.visible ? gun : avatar.root.getObjectByName("RightHand");
  return hand ? hand.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(player.x, 1.3, player.z);
}
function shotFx(point: THREE.Vector3) {
  const from = muzzle();
  from.add(point.clone().sub(from).normalize().multiplyScalar(0.18));
  (tracer.geometry as THREE.BufferGeometry).setFromPoints([from, point]);
  flash.position.copy(from);
  puff.position.copy(point);
  fxT = 0;
}

function fire() {
  if (!avatar.loaded) return;
  if (!range.firearm.drawn) return say("Draw first.", false);
  if (player.speed < 0.4) { setAim(true); player.heading = cam.yaw; }
  const q = aimQuery();
  const r = range.fire(q.targetId);
  if (r.ok) shotFx(q.point);
  report(r);
}
function reload() { report(range.reload()); }
/** Open a drill against the standing figure nearest the line of sight (CCJ authorizes it). */
function startDrill() {
  const standing = figures.filter((f) => range.status(f.id) === "active");
  if (!standing.length) return say("Every figure is down. Reset the range (⚙).", false);
  const off = (f: Figure) => Math.abs(wrap(Math.atan2(f.group.position.x - player.x, f.group.position.z - player.z) - cam.yaw));
  report(range.startDrill(standing.reduce((a, b) => (off(b) < off(a) ? b : a)).id));
}
function resetRange() {
  setAim(false);
  range = new CombatRange();
  avatar.setArmed(false);
  for (const f of figures) f.fall = 0;
  say("Range reset: a fresh test fixture.");
  refresh();
}

/** Mirror CCJ's projections into the HUD. */
function refresh() {
  const fa = range.firearm, c = range.combat, opp = range.opponent;
  for (const b of weaponBtns) {
    b.setAttribute("aria-pressed", String(b.dataset.weapon === fa.equipped));
    b.disabled = !avatar.loaded;
  }
  ammo.innerHTML = fa.equipped
    ? `<b>${fa.loaded}</b><span>/ ${fa.capacity}</span><small>reserve ${fa.reserve}</small>`
    : `<small>Pick a weapon · reserve ${fa.reserve}</small>`;
  ammo.classList.toggle("empty", !!fa.equipped && fa.loaded === 0);
  carryBtn.textContent = fa.drawn ? "Holster" : "Draw";
  carryBtn.classList.toggle("out", fa.drawn);
  carryBtn.disabled = !avatar.loaded || !fa.equipped;
  reloadBtn.disabled = aimBtn.disabled = fireBtn.disabled = !avatar.loaded || !fa.drawn;
  avatar.setPropShown(fa.equipped !== "arp"); // the ARP has no model yet; the Law-19 model serves both handguns
  if (!avatar.loaded) return;
  if (c?.active && opp) {
    status.textContent = `Drill · ${NAMES[opp]} · ${(c.remainingMs / 1000).toFixed(1)} s`;
  } else if (c) {
    const o = c.encounter.outcome;
    status.textContent = o?.achieved ? "Drill over · target down" : `Drill over · ${o?.reason ?? "closed"}`;
  } else status.textContent = fa.drawn ? "No drill · Fire needs one" : fa.equipped ? "Draw your weapon" : "Pick a weapon";
  status.classList.toggle("live", !!c?.active);
  startBtn.hidden = !!c?.active;
  log.innerHTML = range.log.map((l) => `<li class="${l.ok ? "" : "no"}">${l.text.replace(/</g, "&lt;")}</li>`).join("");
}

for (const b of weaponBtns) b.addEventListener("click", () => selectWeapon(b.dataset.weapon as EquipmentId));
carryBtn.addEventListener("click", toggleCarry);
reloadBtn.addEventListener("click", reload);
aimBtn.addEventListener("click", () => setAim(!aiming));
fireBtn.addEventListener("click", fire);
startBtn.addEventListener("click", startDrill);
$("#reset").addEventListener("click", resetRange);
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const k = e.key.toLowerCase();
  const w = ({ "1": "law-19", "2": "law-19-switch", "3": "arp" } as Record<string, EquipmentId>)[k];
  if (w) selectWeapon(w);
  else if (k === "q") toggleCarry();
  else if (k === "e") setAim(!aiming);
  else if (k === "f" || k === " ") fire();
  else if (k === "r") reload();
  else if (k === "g") startDrill();
});

// Debug panel: animation speed, light, camera view, reset.
const debugBtn = $<HTMLButtonElement>("#debug"), panel = $("#panel");
debugBtn.addEventListener("click", () => {
  panel.hidden = !panel.hidden;
  debugBtn.setAttribute("aria-expanded", String(!panel.hidden));
});
const speedBtn = $<HTMLButtonElement>("#speed");
speedBtn.addEventListener("click", () => {
  speed = speed === 1 ? 0.5 : speed === 0.5 ? 0.25 : 1;
  speedBtn.textContent = `Speed ${speed === 1 ? "1" : speed === 0.5 ? "½" : "¼"}×`;
});
const lightBtn = $<HTMLButtonElement>("#light");
let night = false;
function applyLight() {
  scene.background = new THREE.Color(night ? 0x0b0d16 : 0xd99a6c);
  scene.fog = new THREE.Fog(night ? 0x0b0d16 : 0xd99a6c, 18, 70);
  hemi.color.set(night ? 0x2a3555 : 0x9fb6e0); hemi.groundColor.set(night ? 0x0c0b10 : 0x4a3428);
  hemi.intensity = night ? 0.4 : 0.9;
  sun.color.set(night ? 0x8fa6ff : 0xffb27a); sun.intensity = night ? 0.25 : 2.6;
  lamp.intensity = night ? 14 : 0;
  (bulb.material as THREE.MeshStandardMaterial).emissiveIntensity = night ? 3 : 0;
  renderer.toneMappingExposure = night ? 1.35 : 1;
  scene.environmentIntensity = night ? 0.08 : 0.7;
  lightBtn.textContent = night ? "Dusk" : "Night";
}
lightBtn.addEventListener("click", () => { night = !night; applyLight(); });
// View: put the camera beside, in front of or behind the MC, to judge a pose from every side.
const VIEWS = [["side", Math.PI / 2], ["front", Math.PI], ["behind", 0]] as const;
let view = 0;
const viewBtn = $<HTMLButtonElement>("#view");
viewBtn.addEventListener("click", () => {
  setAim(false);
  cam.yaw = player.heading + VIEWS[view][1];
  view = (view + 1) % VIEWS.length;
  viewBtn.textContent = `View: ${VIEWS[view][0]}`;
});
const hint = $(".hint");
const hideHint = () => hint.classList.add("gone");
pad.addEventListener("pointerdown", hideHint, { once: true });
for (const b of document.querySelectorAll(".hud button, .weapons button")) b.addEventListener("click", hideHint, { once: true });
applyLight();

avatar.ready.then(() => { say(""); refresh(); })
  .catch((e) => { status.textContent = `Couldn't load the MC: ${e?.message ?? e}`; });

// ---------------------------------------------------------------- loop
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 60 : 50;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
const clock = new THREE.Clock();
let hudT = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.1, clock.getDelta()) * speed;
  range.advance(dt * 1000); // the fixture's campaign clock: CCJ times actions and expiry on it
  const kx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  const ky = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
  const kl = Math.hypot(kx, ky) || 1;
  const x = kx ? (kx / kl) * 0.7 : stick.x, y = ky ? (ky / kl) * 0.7 : stick.y;
  player.update(dt, { x, y, cameraYaw: cam.groundYaw, run: keys.has("shift") });
  if (aiming && player.speed > 0.4) setAim(false); // moving off drops the aim (armed walk/run)
  if (aiming) player.heading = wrap(player.heading + wrap(cam.yaw - player.heading) * Math.min(1, dt * 14));
  // CCJ's drawn flag is the truth for the gun in hand once no draw or holster is carrying it.
  if (avatar.loaded && !avatar.oneShot) avatar.setArmed(range.firearm.drawn);
  avatar.update(dt, player);
  cam.update(dt, player);
  const opp = range.opponent;
  for (const f of figures) {
    f.group.rotation.y = Math.atan2(player.x - f.group.position.x, player.z - f.group.position.z);
    const down = range.status(f.id) !== "active";
    f.fall += ((down ? 1 : 0) - f.fall) * Math.min(1, dt * 5);
    f.pose.rotation.x = -f.fall * (Math.PI / 2 - 0.08);
    f.mat.color.set(down ? 0x555555 : TINT[f.id]);
    f.ring.visible = f.id === opp;
  }
  if (aiming) cross.classList.toggle("on", !!aimQuery().targetId);
  fxT += dt;
  const fx = Math.max(0, 1 - fxT / 0.09);
  flash.intensity = 12 * fx;
  tracer.visible = fx > 0;
  (tracer.material as THREE.LineBasicMaterial).opacity = fx;
  puff.visible = fxT < 0.2;
  (puff.material as THREE.MeshBasicMaterial).opacity = Math.max(0, 1 - fxT / 0.2);
  sun.position.set(player.x - 30, 12, player.z - 20);
  sun.target.position.set(player.x, 0, player.z);
  if ((hudT += dt) > 0.1) { hudT = 0; refresh(); }
  renderer.render(scene, camera);
});

// Read-only hooks for the browser test, plus one test helper that turns the view to a figure.
(window as unknown as { __combat: unknown }).__combat = {
  loaded: () => avatar.loaded,
  oneShot: () => avatar.oneShot,
  armed: () => avatar.armed,
  status: () => status.textContent,
  feed: () => feed.textContent,
  player: () => player.view(),
  range: () => ({
    firearm: range.firearm, live: range.live, opponent: range.opponent, ap: range.state.ap,
    log: range.log.map((l) => l.text), standing: range.standing(),
  }),
  aiming: () => aiming,
  aimTarget: () => aimQuery().targetId,
  faceFigure: (id: string) => {
    const f = figures.find((g) => g.id === id)!;
    const yaw = Math.atan2(f.group.position.x - player.x, f.group.position.z - player.z);
    cam.yaw = player.heading = yaw;
  },
};
export { RANGE_WEAPONS };
