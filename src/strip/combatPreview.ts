// combat.html: a small test lot for previewing the MC's combat animations (draw one hand, draw two
// hands, holster) with the real player controller, avatar and follow camera. Presentation only:
// no game state, no rules, no saves. The practice targets are boards on posts, not people.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { PlayerController } from "./player/controller";
import { Avatar, protagonistMC } from "./player/avatar";
import { FollowCamera } from "./player/followCamera";
import type { Rect } from "./cityMap";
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
function block(id: string, x: number, z: number, sx: number, sz: number, h: number, mat: THREE.Material) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, h, sz), mat);
  m.position.set(x, h / 2, z);
  m.castShadow = m.receiveShadow = true;
  scene.add(m);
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

// Practice targets: a ringed board on a post. Solid, so you can't walk through them.
const ring = canvasTex(256, (g) => {
  g.fillStyle = "#efe7d6"; g.fillRect(0, 0, 256, 256);
  for (const [r, c] of [[118, "#1d1d1f"], [92, "#efe7d6"], [66, "#1d1d1f"], [40, "#efe7d6"], [16, "#c8321e"]] as const) {
    g.fillStyle = c; g.beginPath(); g.arc(128, 128, r, 0, Math.PI * 2); g.fill();
  }
});
const targets: THREE.Vector3[] = [];
const circles: { x: number; z: number; r: number }[] = [];
for (const [x, z] of [[-4, -9], [2.5, -10], [8, -4]]) {
  const g = new THREE.Group();
  const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.3, 0.08), new THREE.MeshStandardMaterial({ color: 0x5a4a38 }));
  stand.position.y = 0.65;
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.03), [
    ...Array(4).fill(new THREE.MeshStandardMaterial({ color: 0xd8cfbd })),
    new THREE.MeshStandardMaterial({ map: ring, roughness: 0.8 }),
    new THREE.MeshStandardMaterial({ color: 0xd8cfbd }),
  ]);
  board.position.y = 1.45;
  const foot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 0.5), stand.material);
  foot.position.y = 0.03;
  for (const m of [stand, board, foot]) { m.castShadow = true; g.add(m); }
  g.position.set(x, 0, z);
  scene.add(g);
  targets.push(g.position);
  circles.push({ x, z, r: 0.3 });
}
// The targets turn to face the player, so the rings read from wherever you stand.
const targetGroups = scene.children.filter((o) => o instanceof THREE.Group) as THREE.Group[];

// ---------------------------------------------------------------- player
const player = new PlayerController({
  x: 0, z: 4, heading: Math.PI, // facing north, towards the targets
  solids: { rects: solids, segments: [], circles, bounds: { x0: -W, x1: W, z0: -W, z1: W } },
  arrivalKinds: [],
});
const ktx2 = new KTX2Loader().setTranscoderPath(url("basis/")).detectSupport(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
const spec = protagonistMC();
const modelUrl = import.meta.env.VITE_MC_MODEL as string | undefined;
if (modelUrl) {
  const swap = (ref: string) => ref.replace(spec.model, modelUrl);
  spec.clips = Object.fromEntries(Object.entries(spec.clips).map(([k, v]) => [k, v && swap(v)])) as typeof spec.clips;
  spec.actions = Object.fromEntries(Object.entries(spec.actions ?? {}).map(([k, v]) => [k, swap(v)]));
  spec.model = modelUrl;
}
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

// ---------------------------------------------------------------- actions
type Act = "drawOneHand" | "drawTwoHand" | "holster" | "holsterTwoHand";
const LABEL: Record<Act, string> = {
  drawOneHand: "Drawing · one hand", drawTwoHand: "Drawing · two hands", holster: "Holstering", holsterTwoHand: "Holstering",
};
let lastDraw: Act = "drawOneHand"; // the holster mirrors the draw: two hands come back together
let aimAt: THREE.Vector3 | null = null; // the target held while aiming
let speed = 1;
const nearestTarget = () => targets.reduce((a, b) =>
  Math.hypot(b.x - player.x, b.z - player.z) < Math.hypot(a.x - player.x, a.z - player.z) ? b : a);
function act(name: Act) {
  if (!avatar.loaded) return;
  if (name === "holster") { aimAt = null; if (lastDraw === "drawTwoHand") name = "holsterTwoHand"; }
  else { aimAt = nearestTarget(); lastDraw = name; }
  avatar.perform(name, name.startsWith("draw"));
}
const buttons: Partial<Record<Act, HTMLButtonElement>> = { drawOneHand: $<HTMLButtonElement>("#draw1"), drawTwoHand: $<HTMLButtonElement>("#draw2"), holster: $<HTMLButtonElement>("#holster") };
for (const [n, b] of Object.entries(buttons)) b.addEventListener("click", () => act(n as Act));
addEventListener("keydown", (e) => {
  if (e.repeat) return;
  const n = ({ "1": "drawOneHand", "2": "drawTwoHand", "3": "holster" } as Record<string, Act>)[e.key];
  if (n) act(n);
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
// View: put the camera behind, beside or in front of the MC, to judge a pose from every side.
const VIEWS = [["side", Math.PI / 2], ["front", Math.PI], ["behind", 0]] as const;
let view = 0;
const viewBtn = $<HTMLButtonElement>("#view");
viewBtn.addEventListener("click", () => {
  const [, off] = VIEWS[view];
  cam.yaw = player.heading + off;
  view = (view + 1) % VIEWS.length;
  viewBtn.textContent = `View: ${VIEWS[view][0]}`;
});
// The hint goes once you've started playing.
const hint = $(".hint");
const hideHint = () => hint.classList.add("gone");
pad.addEventListener("pointerdown", hideHint, { once: true });
for (const b of document.querySelectorAll(".acts button")) b.addEventListener("click", hideHint, { once: true });
applyLight();

const idleText = () => (avatar.armed ? "Law-19 out. Holster to put it away." : "Ready. Try Draw.");
avatar.ready.then(() => {
  for (const b of Object.values(buttons)) b!.disabled = false;
  status.textContent = idleText();
}).catch((e) => { status.textContent = `Couldn't load the MC: ${e?.message ?? e}`; });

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
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
let lastShot: string | null = null;
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.1, clock.getDelta()) * speed;
  const kx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
  const ky = (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
  const kl = Math.hypot(kx, ky) || 1;
  const x = kx ? (kx / kl) * 0.7 : stick.x, y = ky ? (ky / kl) * 0.7 : stick.y;
  player.update(dt, { x, y, cameraYaw: cam.groundYaw, run: keys.has("shift") });
  // Aiming: stand square to the held target (presentation only; there is no shot or hit).
  if (aimAt && player.speed < 0.3) {
    const want = Math.atan2(aimAt.x - player.x, aimAt.z - player.z);
    player.heading = wrap(player.heading + wrap(want - player.heading) * Math.min(1, dt * 10));
  }
  avatar.update(dt, player);
  cam.update(dt, player);
  for (const g of targetGroups) g.rotation.y = Math.atan2(player.x - g.position.x, player.z - g.position.z);
  sun.position.set(player.x - 30, 12, player.z - 20);
  sun.target.position.set(player.x, 0, player.z);

  const shot = avatar.oneShot;
  if (shot !== lastShot) {
    lastShot = shot;
    if (shot?.startsWith("act:")) status.textContent = LABEL[shot.slice(4) as Act];
    else if (avatar.loaded) { aimAt = null; status.textContent = idleText(); }
  }
  if (shot?.startsWith("act:draw") && aimAt && player.speed < 0.3) {
    const held = status.textContent!.startsWith("Aiming");
    if (!held && avatar.actionDone) status.textContent = shot === "act:drawTwoHand" ? "Aiming · two hands" : "Aiming · one hand";
  }
  renderer.render(scene, camera);
});
// Read-only hooks for the browser test.
(window as unknown as { __combat: unknown }).__combat = {
  loaded: () => avatar.loaded,
  oneShot: () => avatar.oneShot,
  armed: () => avatar.armed,
  status: () => status.textContent,
  player: () => player.view(),
};
