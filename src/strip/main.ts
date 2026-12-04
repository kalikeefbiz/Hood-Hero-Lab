// The walkable Reservoir (strip.html): BHWE's live host. The real engine and Codex's location and
// street-conversation APIs on the player's Lab campaign (previewSession.ts), Gemini's NPC
// simulation on the campaign clock (living.ts), and Claude's streets, characters and controls.
// ?sandbox (and the ?select developer selector) run a throwaway campaign that is never saved.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STREETS, START, STREET_LAMPS, BOUNDS, type Placed, type Street } from "./layout";
import { createSharedTextures } from "./sharedTextures";
import { WALLS, FENCES, DOORS, STOREFRONTS, HOUSES, PLAYER_START, GATHERING_SPOTS } from "./cityMap";
import { anchorById } from "./anchors";
import { arrest } from "../systems/Incarceration";
import { startPreview } from "./preview";
import { startWalk } from "./walk";
import { startLiving } from "./living";
import { mountNewsPanel } from "./newsPanel";
import { mountSimControls } from "./simControls";
import { PreviewSession, type PresenceSource } from "./previewSession";
import { loadNeighborhood } from "./neighborhoodPreview";
import { EAST_BOUNDS } from "./eastsideMap";
import "./strip.css";

const base = import.meta.env.BASE_URL.replace(/\/$/, "");
const url = (p: string) => `${base}/${p.replace(/^\//, "")}`;

type Mode = "dusk" | "night";
const params = new URLSearchParams(location.search);
// Hosts that only pass a #name (the hosted preview) can use #select / #dev / #night instead.
for (const flag of ["select", "dev", "night", "sandbox"]) if (location.hash === `#${flag}`) params.set(flag, "");
if (params.has("night")) params.set("mode", "night");
let mode: Mode = params.get("mode") === "night" ? "night" : "dusk";
// Neighborhood preview (neighborhoodPreview.ts): a builder's placement manifest on a throwaway sandbox.
const hood = params.get("hood") ?? (import.meta.env.VITE_NEIGHBORHOOD_PREVIEW as string | undefined) ?? null;
let start0: { eye: number[]; target: number[] } = START;
// ?select&eye=x,y,z&look=x,y,z: open the developer camera at a given view (review screenshots).
const vec = (k: string) => params.get(k)?.split(",").map(Number).filter((n) => Number.isFinite(n));
if (vec("eye")?.length === 3 && vec("look")?.length === 3) start0 = { eye: vec("eye")!, target: vec("look")! };
let bounds = BOUNDS;

// ---------------------------------------------------------------- renderer
const canvas = document.querySelector<HTMLCanvasElement>("#strip")!;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
const dpr = Math.min(window.devicePixelRatio || 1, params.has("hq") ? 3 : 2);
renderer.setPixelRatio(dpr);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
// Fog is opaque from 160 m, so nothing past it can be seen: the far plane sits just beyond, and the
// other neighborhoods' streets are culled instead of drawn as fog (the whole city is loaded at once).
const FAR = 180;
const camera = new THREE.PerspectiveCamera(55, 1, 0.1, FAR);
const pmrem = new THREE.PMREMGenerator(renderer);
const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTex;

// sky dome (gradient)
const skyUniforms = {
  top: { value: new THREE.Color() },
  horizon: { value: new THREE.Color() },
  glow: { value: new THREE.Color() },
  sunDir: { value: new THREE.Vector3() },
};
const sky = new THREE.Mesh(
  new THREE.SphereGeometry(FAR - 8, 32, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 glow; uniform vec3 sunDir; varying vec3 vDir;
      void main(){ float h = clamp(vDir.y*1.6,0.,1.); vec3 c = mix(horizon, top, pow(h,0.6));
        float s = max(dot(normalize(vDir), normalize(sunDir)),0.); c += glow*pow(s,8.)*0.8 + glow*pow(s,90.)*2.;
        gl_FragColor = vec4(c,1.); }`,
  }),
);
sky.frustumCulled = false;
scene.add(sky);

const hemi = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight();
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.03;
const sc = sun.shadow.camera as THREE.OrthographicCamera;
sc.left = -45; sc.right = 45; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 160;
scene.add(hemi, sun, sun.target);

// The shadow box follows the player around the block, snapped to a 4 m grid so
// shadows don't shimmer while walking.
const sunOffset = new THREE.Vector3(-55, 14, -38);
let sunFollows = new THREE.Vector3(0, 0, 4);   // becomes the camera target once controls exist
function followSun(force = false) {
  const t = sunFollows;
  const x = Math.round(t.x / 4) * 4, z = Math.round(t.z / 4) * 4;
  if (!force && x === sun.target.position.x && z === sun.target.position.z) return;
  sun.target.position.set(x, 0, z);
  sun.position.set(x, 0, z).add(sunOffset);
}
const nightLights: THREE.PointLight[] = [];
const emissiveMats: { m: THREE.MeshStandardMaterial; night: number; dusk: number }[] = [];

function applyMode() {
  const night = mode === "night";
  skyUniforms.top.value.set(night ? 0x03050c : 0x2a3f6e);
  skyUniforms.horizon.value.set(night ? 0x1b1f33 : 0xf0a46a);
  skyUniforms.glow.value.set(night ? 0x223355 : 0xffb070);
  const sunPos = night ? new THREE.Vector3(-30, 45, -40) : new THREE.Vector3(-55, 14, -38);
  skyUniforms.sunDir.value.copy(sunPos).normalize();
  sunOffset.copy(sunPos);
  followSun(true);
  sun.color.set(night ? 0x8fa6ff : 0xffb27a);
  sun.intensity = night ? 0.22 : 2.6;
  hemi.color.set(night ? 0x2a3555 : 0x9fb6e0);
  hemi.groundColor.set(night ? 0x0c0b10 : 0x4a3428);
  hemi.intensity = night ? 0.12 : 0.9;
  renderer.toneMappingExposure = night ? 1.35 : 1.0;
  scene.fog = new THREE.Fog(night ? 0x0b0d16 : 0xc98f6c, 35, 160);
  scene.environmentIntensity = night ? 0.07 : 0.7;
  for (const l of nightLights) l.visible = night;
  for (const e of emissiveMats) e.m.emissiveIntensity = night ? e.night : e.dusk;
  document.body.dataset.mode = mode;
}

// ---------------------------------------------------------------- loading
const ktx2 = new KTX2Loader().setTranscoderPath(url("basis/")).detectSupport(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
// strip.html?map draws the gameplay map (cityMap.ts) over the city for checking.
if (params.has("map")) {
  const g = new THREE.Group();
  const line = (pts: number[][], color: number) => {
    const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0.15, z)));
    g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color, depthTest: false })));
  };
  for (const r of WALLS) line([[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1], [r.x0, r.z0]], 0xff3030);
  for (const f of FENCES) line([[f.ax, f.az], [f.bx, f.bz]], 0xff9a20);
  const ring = (x: number, z: number, r: number, color: number) =>
    line(Array.from({ length: 25 }, (_, i) => [x + r * Math.cos((i / 24) * Math.PI * 2), z + r * Math.sin((i / 24) * Math.PI * 2)]), color);
  for (const d of DOORS) ring(d.x, d.z, d.radius, 0x30ff60);
  for (const d of [...STOREFRONTS, ...HOUSES]) ring(d.x, d.z, d.radius, 0x30c0ff);
  for (const g of GATHERING_SPOTS) ring(g.x, g.z, g.radius, 0xffe040);
  ring(PLAYER_START.x, PLAYER_START.z, 0.5, 0xffffff);
  g.renderOrder = 999;
  scene.add(g);
}
const attachShared = createSharedTextures(ktx2, url("assets/tex/"), Math.min(8, renderer.capabilities.getMaxAnisotropy()));
const progress = document.querySelector<HTMLElement>("#progress")!;

// Streets load nearest-first, a few files at a time, so the street you start on is
// playable before the rest of the hood arrives. A file used several times (the
// houses) downloads once and is cloned; clones share geometry, materials, textures.
let ordered: typeof STREETS = [];
let firstStreet = new Set<Placed>();
let firstLeft = 0;
let allLeft = 0;
let hoodName = "the Reservoir";
const tick = (first: boolean) => {
  allLeft--;
  if (first) firstLeft--;
  if (firstLeft > 0) {
    const total = ordered[0].assets.length;
    progress.textContent = `Loading ${ordered[0].name}… ${Math.round(((total - firstLeft) / total) * 100)}%`;
  } else if (allLeft > 0) {
    startClock();
    progress.classList.add("background");
    progress.textContent = `Loading more of ${hoodName}…`;
  } else { startClock(); progress.remove(); }
};
// The campaign clock starts once the street you stand on has loaded, so time doesn't pass (and
// the neighborhood doesn't move on) during the download.
let clockStarted = false;
function startClock() {
  clockStarted = true;
}
const sceneCache = new Map<string, Promise<THREE.Object3D>>();
function loadScene(file: string): Promise<THREE.Object3D> {
  let p = sceneCache.get(file);
  if (!p) {
    p = loader.loadAsync(url(file)).then(async (g) => {
      await attachShared(g.scene);
      tune(g.scene, file);
      return g.scene;
    });
    sceneCache.set(file, p);
    return p;
  }
  return p.then((s) => s.clone());
}
async function place(a: Placed) {
  try {
    const obj = await loadScene(a.file);
    obj.position.set(a.x, 0, a.z);
    obj.rotation.y = a.rotY ?? 0;
    scene.add(obj);
    applyMode();
  } catch (e) {
    console.error("strip asset failed", a.file, e);
  }
  tick(firstStreet.has(a));
}
async function runQueue(items: Placed[], width: number) {
  let i = 0;
  await Promise.all(Array.from({ length: width }, async () => {
    while (i < items.length) await place(items[i++]);
  }));
}
async function startLoading() {
  let streets = STREETS;
  if (hood) {
    const n = await loadNeighborhood(hood, url);
    if (n) {
      streets = n.streets; start0 = n.start; bounds = n.bounds; hoodName = n.name;
      const title = document.querySelector<HTMLElement>("h1");
      if (title) title.textContent = n.name;
      controls?.target.set(n.start.target[0], n.start.target[1], n.start.target[2]);
      camera.position.set(n.start.eye[0], n.start.eye[1], n.start.eye[2]);
    } else {
      progress.textContent = `No ${hood} placement manifest yet: showing the Reservoir.`;
    }
  }
  const startZ = start0.target[2];
  // Nearest street first. Streets that share a z (the Eastside continues the Reservoir's streets)
  // are told apart by where their buildings stand.
  const startX = start0.target[0];
  const midX = (s: Street) => { const b = s.assets.length > 1 ? s.assets.slice(1) : s.assets; return b.reduce((n, a) => n + a.x, 0) / b.length; };
  ordered = [...streets].sort((a, b) => Math.hypot(midX(a) - startX, a.z - startZ) - Math.hypot(midX(b) - startX, b.z - startZ));
  firstStreet = new Set(ordered[0].assets);
  firstLeft = ordered[0].assets.length;
  allLeft = ordered.reduce((n, s) => n + s.assets.length, 0);
  await runQueue(ordered.flatMap((s) => s.assets), 4);
}

function tune(root: THREE.Object3D, file = "") {
  // Southside and Eastside exports leave the emissive colour black (Blender strength 0); their glass
  // and lit signs glow through the emissive map, so it is switched on here.
  const lift = file.includes("/eastside/");
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const raw of mats) {
      const m = raw as THREE.MeshStandardMaterial;
      const n = m.name || "";
      m.side = THREE.FrontSide;
      if (/Decal|Fence|Leaves|Grass|Wire/.test(n)) {
        m.transparent = /Decal/.test(n);
        m.alphaTest = /Decal/.test(n) ? 0.02 : 0.5;
        m.depthWrite = !/Decal/.test(n);
        m.side = THREE.DoubleSide;
        if (/Decal/.test(n)) {
          m.polygonOffset = true;
          m.polygonOffsetFactor = -2;
          mesh.castShadow = false;
        }
        if (/Wire|Leaves/.test(n)) mesh.castShadow = /Leaves/.test(n);
      }
      if (/Window|Glass/.test(n)) m.envMapIntensity = 1.6;
      if (m.aoMap) m.aoMapIntensity = 1.0;
      // Southside glass and shop interiors glow at night through their emissive maps (the exporter
      // leaves the emissive colour black when the Blender strength is 0).
      if (m.emissiveMap && (n.startsWith("SS_") || lift)) m.emissive.set(0xffffff);
      if (/Bulb|Neon|Lamp_Lens/.test(n)) emissiveMats.push({ m, night: 6, dusk: 2.5 });
      else if (m.emissiveMap) emissiveMats.push({ m, night: 1.7, dusk: 0.35 });
      if (m.map && !m.userData.shared?.map) m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    }
  });
}

// People are not placed here: Gemini's NPC simulation decides where everyone is (living.ts).
const mixers: THREE.AnimationMixer[] = [];

// street lamps at night
// A fixed pool of lamp lights moves to the lamps nearest the player, so the city can have many
// more lamps than lights (the light count, and so the shaders, never change).
const LAMP_POOL = Math.min(13, STREET_LAMPS.length);
const lampLights: THREE.PointLight[] = [];
for (let i = 0; i < LAMP_POOL; i++) {
  const l = new THREE.PointLight(0xffb36a, 70, 24, 2);
  const p = STREET_LAMPS[i];
  l.position.set(p[0], p[1], p[2]);
  scene.add(l); nightLights.push(l); lampLights.push(l);
}
let lampTimer = 1;
function placeLampLights(at: THREE.Vector3, dt: number) {
  lampTimer += dt;
  if (lampTimer < 0.5 || STREET_LAMPS.length <= LAMP_POOL) return;
  lampTimer = 0;
  const near = [...STREET_LAMPS].sort((a, b) => Math.hypot(a[0] - at.x, a[2] - at.z) - Math.hypot(b[0] - at.x, b[2] - at.z));
  for (let i = 0; i < LAMP_POOL; i++) lampLights[i].position.set(near[i][0], near[i][1], near[i][2]);
}
for (const p of [[0.0, 4.35, 0.9], [4.75, 3.75, -4.6]]) {
  const l = new THREE.PointLight(0xffd9a0, 16, 9, 2);
  l.position.set(p[0], p[1], p[2]); scene.add(l); nightLights.push(l);
}
const windowGlow = new THREE.PointLight(0xdfe8ff, 14, 8, 2);
windowGlow.position.set(0, 1.6, 1.4); scene.add(windowGlow); nightLights.push(windowGlow);

// ---------------------------------------------------------------- controls
// Default: walk the protagonist (player controller). ?select: the developer location
// selector with a free orbit camera. Both run on the same isolated test campaign.
const view: "walk" | "select" = params.has("select") || hood ? "select" : "walk";
document.body.dataset.view = view;

document.querySelector("#mode")!.addEventListener("click", () => {
  mode = mode === "dusk" ? "night" : "dusk";
  applyMode();
});

let controls: OrbitControls | undefined;
let walk: ReturnType<typeof startWalk> | null = null;
let move: THREE.Vector2 | null = null;
const keys = new Set<string>();
if (view === "select") {
  const orbit = new OrbitControls(camera, canvas);
  controls = orbit;
  sunFollows = orbit.target;
  orbit.enableDamping = true;
  orbit.dampingFactor = 0.08;
  orbit.maxPolarAngle = Math.PI * 0.495;
  orbit.minDistance = 1.2;
  orbit.maxDistance = hood || params.has("eye") ? 160 : 38;
  orbit.target.set(start0.target[0], start0.target[1], start0.target[2]);
  camera.position.set(start0.eye[0], start0.eye[1], start0.eye[2]);

  // joystick: slides the look-target along the ground, camera follows
  const pad = document.querySelector<HTMLElement>("#pad")!;
  const knob = pad.querySelector<HTMLElement>(".knob")!;
  const m = (move = new THREE.Vector2());
  let padId: number | null = null;
  const padMove = (e: PointerEvent) => {
    const r = pad.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2;
    const len = Math.min(max, Math.hypot(dx, dy));
    const a = Math.atan2(dy, dx);
    knob.style.transform = `translate(${Math.cos(a) * len}px, ${Math.sin(a) * len}px)`;
    m.set((Math.cos(a) * len) / max, (Math.sin(a) * len) / max);
  };
  pad.addEventListener("pointerdown", (e) => { padId = e.pointerId; pad.setPointerCapture(e.pointerId); padMove(e); e.stopPropagation(); });
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === padId) padMove(e); });
  const padEnd = (e: PointerEvent) => { if (e.pointerId !== padId) return; padId = null; m.set(0, 0); knob.style.transform = ""; };
  pad.addEventListener("pointerup", padEnd);
  pad.addEventListener("pointercancel", padEnd);
  addEventListener("keydown", (e) => keys.add(e.key.toLowerCase()));
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

  document.querySelector("#street")!.addEventListener("click", () => {
    const dir = new THREE.Vector3().subVectors(camera.position, orbit.target).setY(0).normalize();
    orbit.target.y = 1.6;
    camera.position.copy(orbit.target).addScaledVector(dir, 2.2).setY(1.7);
  });
  document.querySelector("#overview")!.addEventListener("click", () => {
    orbit.target.set(start0.target[0], start0.target[1], start0.target[2]);
    camera.position.set(start0.eye[0], start0.eye[1], start0.eye[2]);
  });
}

// Load the streets (the Reservoir, or a previewed neighborhood) now that the camera exists.
void startLoading();

// The campaign (or a throwaway sandbox), Gemini's NPC simulation reading it, and Codex's location
// API asking the simulation who is where.
let livingRef: ReturnType<typeof startLiving> | null = null;
const presence: PresenceSource = { peopleAt: (id) => livingRef?.presence.peopleAt(id) ?? [] };
const sandbox = view === "select" || params.has("sandbox");
const session = new PreviewSession(presence, { mode: sandbox ? "sandbox" : "campaign" });
const living = (livingRef = startLiving({
  scene, loader, url,
  state: () => session.state,
  revision: () => session.revision,
  // The simulation's NPC intentions and rumors, handed to the engine to settle.
  settle: (proposals, info) => { session.settleWorld(proposals, info); },
}));
const speed = { value: 1 };
const dev = params.has("dev");

// Saving: autosave after every committed change, at dawn, every 30 s of play and when the tab is
// hidden. The simulation checkpoint is captured at the same campaign minute as the game state.
const save = (key: "auto" | "manual" = "auto") => session.save(living.withCheckpoint, key);
let saveDue = false;
// Background settling ("world") and reading the news ("read") wait for the 30 s / leave-page save.
session.onChange((reason) => { if (reason !== "world" && reason !== "read") saveDue = true; });
let saveTimer = 0;
// iPhone Safari can start a reload while the old page still holds its WebGL memory, and the new
// page's context then fails or is lost under memory pressure, leaving a city you can't walk in.
// Leaving for good: save, then hand the GPU memory back. Coming back from the back-forward cache
// with a dead context: reload. A context lost mid-play: save and offer a one-tap reload.
let leaving = false;
addEventListener("pagehide", (e) => {
  save();
  if (e.persisted) return;
  leaving = true;
  renderer.dispose();
  renderer.forceContextLoss();
});
addEventListener("pageshow", (e) => { if (e.persisted && renderer.getContext().isContextLost()) location.reload(); });
canvas.addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  if (leaving) return;
  save();
  const b = document.createElement("button");
  b.id = "glreset";
  b.type = "button";
  b.textContent = "The phone dropped the 3D view. Tap to reload (your game is saved).";
  b.onclick = () => location.reload();
  document.body.append(b);
});
canvas.addEventListener("webglcontextrestored", () => { if (!leaving) location.reload(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") save(); });

// Where the player stands when the city opens: the door of the place the engine has them at.
const at = anchorById(session.placeId);
const start = at && session.mode === "campaign"
  ? { x: at.x + Math.sin(at.facing) * 1.6, z: at.z + Math.cos(at.facing) * 1.6, heading: at.facing + Math.PI }
  : undefined;
// The header says which campaign this is.
const saveState = document.querySelector<HTMLElement>("#savestate");
const campaignNote = session.mode === "sandbox" ? "test state, not saved" : "Lab campaign, autosaves";
if (saveState) saveState.textContent = hood ? "Neighborhood preview · test state, not saved" : `Westside · ${campaignNote}`;
// ...and which neighborhood you are standing in (checked twice a second, not every frame).
const DISTRICTS = [
  { title: "Southside", side: "Southside", at: (x: number, z: number) => z > 112 && x > -2 },
  { title: "Rio Gabriel", side: "Eastside", at: (x: number) => x > EAST_BOUNDS.x0 + 4 },
  { title: "The Reservoir", side: "Westside", at: () => true },
];
let district = DISTRICTS[2], districtTimer = 0;
function updateDistrict(at: THREE.Vector3, dt: number) {
  if (hood || (districtTimer += dt) < 0.5) return;
  districtTimer = 0;
  const d = DISTRICTS.find((k) => k.at(at.x, at.z))!;
  if (d === district) return;
  district = d;
  const title = document.querySelector<HTMLElement>("h1");
  if (title) title.textContent = d.title;
  if (saveState) saveState.textContent = `${d.side} · ${campaignNote}`;
}
mountNewsPanel(session);
const preview = startPreview({ scene, camera, canvas, mode: view, controls, session, presence });
const simUi = mountSimControls({
  sim: living.sim, session, speed, dev, save: () => save("manual"),
  where: () => (walk ? walk.focus() : controls!.target),
});
if (view === "walk") {
  walk = startWalk({ scene, camera, canvas, loader, url, preview: preview.api, living, start });
  sunFollows = walk.focus();
}

const clock = new THREE.Clock();
let wasDaytime = params.has("mode") ? session.time.isDaytime : !session.time.isDaytime;
const fpsEl = document.querySelector<HTMLElement>("#fps")!;
let frames = 0, acc = 0;
// Lab playtest notes (src/devtools/feedback): the same tool as the main game, fed from this page.
let notePaused = false;
addEventListener("hh:pause", () => { notePaused = true; });
addEventListener("hh:resume", () => { notePaused = false; clock.getDelta(); });
if (import.meta.env.VITE_DEV_FEEDBACK === "1" || params.has("feedback")) {
  void import("../devtools/feedback").then((m) =>
    m.mountFeedback({
      capture: () => {
        try {
          renderer.render(scene, camera);
          const src = renderer.domElement;
          const scale = Math.min(1, 960 / Math.max(1, src.width));
          const out = document.createElement("canvas");
          out.width = Math.round(src.width * scale);
          out.height = Math.round(src.height * scale);
          out.getContext("2d")!.drawImage(src, 0, 0, out.width, out.height);
          return out.toDataURL("image/jpeg", 0.72);
        } catch { return null; }
      },
      game: () => session.state,
      screen: () => {
        const p = walk?.api.player();
        const t = session.time.minuteOfDay;
        return `City preview (${view}) · ${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}` +
          (p ? ` · player ${p.x.toFixed(1)},${p.z.toFixed(1)}` : "");
      },
      visibleText: () =>
        [document.querySelector(".place:not([hidden])"), document.querySelector("#prompt:not([hidden])"), document.querySelector("#waiting:not([hidden])")]
          .map((e) => (e?.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" | "),
    }),
  );
}

function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  if (notePaused) { requestAnimationFrame(frame); return; }
  if (walk) {
    walk.update(dt);
    walk.focus();
  } else if (controls && move) {
    const kx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
    const ky = (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
    const mx = move.x + kx, my = move.y + ky;
    if (mx || my) {
      const fwd = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize();
      const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
      const step = new THREE.Vector3().addScaledVector(right, mx).addScaledVector(fwd, -my).multiplyScalar(3.2 * dt);
      controls.target.add(step);
      controls.target.x = THREE.MathUtils.clamp(controls.target.x, bounds.x0, bounds.x1);
      controls.target.z = THREE.MathUtils.clamp(controls.target.z, bounds.z0, bounds.z1);
      camera.position.add(step);
    }
  }
  // Foreground play time moves the campaign clock (World Clock V3); the simulation follows it.
  if (clockStarted) session.advance(dt * 1000 * (session.mode === "sandbox" ? speed.value : 1));
  // Lighting follows the clock at dawn and dusk (the Dusk / Night button still overrides between).
  const daytime = session.time.isDaytime;
  if (daytime !== wasDaytime) { wasDaytime = daytime; mode = daytime ? "dusk" : "night"; applyMode(); }
  const here = walk ? walk.focus() : controls!.target;
  placeLampLights(here, dt);
  updateDistrict(here, dt);
  sky.position.copy(camera.position);   // keep the dome inside the far plane anywhere in the city
  living.update(dt, here, camera);
  saveTimer += dt;
  if (saveDue || saveTimer > 30) { saveDue = false; saveTimer = 0; save(); }
  simUi.update(dt);
  preview.update(dt);
  controls?.update();
  followSun();
  if (camera.position.y < 0.4) camera.position.y = 0.4;
  for (const m of mixers) m.update(dt);
  renderer.render(scene, camera);
  frames++; acc += dt;
  if (acc > 1) { fpsEl.textContent = `${Math.round(frames / acc)} fps`; frames = 0; acc = 0; }
  requestAnimationFrame(frame);
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 62 : 50;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
applyMode();
frame();
(window as unknown as { __strip: unknown }).__strip = {
  scene, camera, controls, renderer, view, preview: preview.api, walk: walk?.api ?? null, sim: living.sim,
  session, living, save, setMode: (m: Mode) => { mode = m; applyMode(); },
  /** Sandbox clock speed (the campaign always runs at 1×). */
  setSpeed: (n: number) => { if (session.mode === "sandbox") speed.value = n; },
  // Developer levers for checking the world reacts to real engine outcomes (?dev only).
  dev: dev ? {
    arrest: (id: string) => session.devApply((s) => arrest(s, id, "Developer check", 1)),
    skip: (minutes: number) => session.skip(minutes),
  } : null,
};
