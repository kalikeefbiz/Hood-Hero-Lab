// gait.html: the locomotion quality test. Two copies of the playable MC walk side by side through
// the real Avatar runtime at the same ground speed, seen from the same camera: A plays the shipped
// clips, B the same clips after the Blender plant pass (grounded, stance feet locked). Each foot
// leaves a mark on the floor while it is down, so a planted foot prints a dot and a sliding one a
// streak. Development tool: no game state, no saves.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Avatar, protagonistMC, withModelUrl, type AvatarSpec } from "./player/avatar";
import type { PlayerView } from "./player/controller";
import "./gaitPreview.css";

const url = (p: string) => (/^(\/|https?:)/.test(p) ? p : `${import.meta.env.BASE_URL}${p}`);
const q = new URLSearchParams(location.search);
const MODEL_A = q.get("a") ?? (import.meta.env.VITE_GAIT_A as string | undefined);
const MODEL_B = q.get("b") ?? (import.meta.env.VITE_GAIT_B as string | undefined);
// Authored ground speeds of each build (the plant pass reports the speed its stance feet sweep at).
const SPEED_B = { walk: 1.381, run: 2.477 };

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const canvas = $<HTMLCanvasElement>("#view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2f38);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.8;
scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x3a3028, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2);
sun.position.set(-4, 10, 6);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);

// Floor: 0.5 m stripes across the direction of travel, so speed against the ground reads at a glance.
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
const floor = new THREE.Mesh(new THREE.PlaneGeometry(LEN, 6), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
floor.rotation.x = -Math.PI / 2;
floor.position.x = LEN / 2 - 20;
scene.add(floor);

const ktx2 = new KTX2Loader().setTranscoderPath(url("basis/")).detectSupport(renderer);
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);

interface Lane { avatar: Avatar; z: number; ahead: number; view: PlayerView & { x: number; speed: number; motion: PlayerView["motion"] };
  feet: THREE.Object3D[]; prints: THREE.InstancedMesh; next: number; color: number }
const MAXP = 600;
function lane(spec: AvatarSpec, z: number, ahead: number, color: number): Lane {
  const avatar = new Avatar(spec, loader, url);
  scene.add(avatar.root);
  const c = document.createElement("canvas"); c.width = c.height = 64;
  const x = c.getContext("2d")!;
  x.fillStyle = `#${color.toString(16).padStart(6, "0")}`; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
  x.fillStyle = "#1b1410"; x.font = "bold 40px system-ui"; x.textAlign = "center"; x.textBaseline = "middle";
  x.fillText(color === 0xffb36b ? "A" : "B", 32, 35);
  const tagTex = new THREE.CanvasTexture(c); tagTex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTex, depthTest: false, toneMapped: false }));
  tag.scale.setScalar(0.32); tag.position.y = 2.15;
  avatar.root.add(tag);
  const prints = new THREE.InstancedMesh(new THREE.CircleGeometry(0.028, 10).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color }), MAXP);
  prints.count = 0;
  prints.frustumCulled = false; // instances are added every frame; the bounds would go stale
  prints.position.y = 0.004;
  scene.add(prints);
  return { avatar, z, ahead, color, feet: [], prints, next: 0,
    view: { x: 0, z, heading: Math.PI / 2, speed: 0, motion: "idle", nearby: [] } };
}
const specA = MODEL_A ? withModelUrl(protagonistMC(), MODEL_A) : protagonistMC();
const specB = { ...(MODEL_B ? withModelUrl(protagonistMC(), MODEL_B) : protagonistMC()), clipSpeed: SPEED_B };
// B walks a little ahead and nearer the camera, so the side view shows both bodies clear of each other.
const lanes = [lane(specA, -0.7, -1.1, 0xffb36b), lane(specB, 0.7, 1.1, 0x7fd6ff)];
const status = $("#readout");
status.textContent = MODEL_B ? "Loading both builds…" : "No B build given (?b=<glb>): both lanes show the shipped clips.";
Promise.all(lanes.map((l) => l.avatar.ready)).then(() => {
  for (const l of lanes) {
    l.avatar.root.traverse((o) => { if (/^(Left|Right)(Foot|ToeBase)$/.test(o.name)) l.feet.push(o); });
  }
  status.textContent = "";
}).catch((e) => { status.textContent = `Couldn't load: ${e?.message ?? e}`; });

// ---------------------------------------------------------------- controls
let want: number | "cycle" = 1.6, slow = 1, camMode = 0, cycleT = 0;
const speedBtns = [...document.querySelectorAll<HTMLButtonElement>("[data-speed]")];
for (const b of speedBtns) b.addEventListener("click", () => {
  want = b.dataset.speed === "cycle" ? "cycle" : Number(b.dataset.speed);
  cycleT = 0;
  for (const o of speedBtns) o.setAttribute("aria-pressed", String(o === b));
});
const slowBtn = $<HTMLButtonElement>("#slow");
slowBtn.addEventListener("click", () => {
  slow = slow === 1 ? 0.5 : slow === 0.5 ? 0.25 : 1;
  slowBtn.textContent = `Speed ${slow === 1 ? "1" : slow === 0.5 ? "½" : "¼"}×`;
});
const CAMS = ["side", "3/4 front", "behind"];
const camBtn = $<HTMLButtonElement>("#cam");
camBtn.addEventListener("click", () => { camMode = (camMode + 1) % CAMS.length; camBtn.textContent = `View: ${CAMS[camMode]}`; });
const clearPrints = () => { for (const l of lanes) { l.prints.count = 0; l.next = 0; } };
$("#clear").addEventListener("click", clearPrints);

/** The "Cycle" programme: stand, walk, speed up to a run, hold, ease back down, stop. */
function cycleSpeed(t: number) {
  const k = t % 14;
  if (k < 1.5) return 0;
  if (k < 5) return 1.6;
  if (k < 9) return 4.2;
  if (k < 12) return 1.6;
  return 0;
}

// ---------------------------------------------------------------- loop
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth < innerHeight ? 55 : 38;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
const clock = new THREE.Clock();
const m = new THREE.Matrix4(), tmp = new THREE.Vector3();
let speed = 0, distance = 0, statT = 0;
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.05, clock.getDelta()) * slow;
  cycleT += dt;
  const target = want === "cycle" ? cycleSpeed(cycleT) : want;
  // Same easing as the player controller: quick to start, a short slide to stop.
  speed += (target - speed) * Math.min(1, dt * (target > speed ? 10 : 7));
  if (speed < 0.02 && target === 0) speed = 0;
  distance += speed * dt;
  if (distance > LEN - 60) { distance = 0; clearPrints(); }
  const motion = speed < 0.15 ? "idle" : speed > 2.9 ? "run" : "walk";
  for (const l of lanes) {
    Object.assign(l.view, { x: distance + l.ahead, speed, motion });
    l.avatar.update(dt, l.view);
    if (!l.feet.length) continue;
    l.avatar.root.updateMatrixWorld(true);
    for (const f of l.feet) {
      f.getWorldPosition(tmp);
      const floorY = /Toe/.test(f.name) ? 0.03 : 0.16; // joint heights with the foot flat on the floor
      if (tmp.y > floorY) continue;
      m.makeTranslation(tmp.x, 0, tmp.z);
      l.prints.setMatrixAt(l.next, m);
      l.next = (l.next + 1) % MAXP;
      l.prints.count = Math.min(MAXP, l.prints.count + 1);
      l.prints.instanceMatrix.needsUpdate = true;
    }
  }
  const cx = distance;
  if (camMode === 0) { camera.position.set(cx, 1.2, 8); camera.lookAt(cx, 0.75, 0); }
  else if (camMode === 1) { camera.position.set(cx + 5, 1.6, 4.5); camera.lookAt(cx, 0.8, 0); }
  else { camera.position.set(cx - 5.5, 2.0, 0); camera.lookAt(cx, 0.9, 0); }
  sun.position.set(cx - 4, 10, 6); sun.target.position.set(cx, 0, 0); sun.target.updateMatrixWorld();
  if ((statT += dt) > 0.2) { statT = 0; if (lanes[0].feet.length) status.textContent = `${speed.toFixed(2)} m/s · ${motion}`; }
  renderer.render(scene, camera);
});
(window as unknown as { __gait: unknown }).__gait = { loaded: () => lanes.every((l) => l.feet.length > 0) };
