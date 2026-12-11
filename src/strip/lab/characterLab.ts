// character-lab.html: the BlackHouse Character Validation Lab (docs/CHARACTER_LAB.md).
//
// Loads one character (?c=<id>, from the registry in characters.ts) through the game's own Avatar class
// with the city's loader setup (GLTFLoader + Meshopt + KTX2 with the same transcoder), so materials,
// skinning, wardrobe dressing, retargeting and scale are what ships. Then runs the standard suite
// (suite.ts): procedural poses, the character's own clips, a clothing sequence and a runtime check, with
// readouts (measure.ts) and the reviewer's PASS / FAIL / N/A per test, exported as the gate report.
//
// Development infrastructure only: no game state, no saves, nothing written to the model.
import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";
import { Avatar, type AvatarSpec } from "../player/avatar";
import { restPoseOf, retargetClip } from "../skeleton/humanoidRetarget";
import humanoidSpec from "../skeleton/humanoid_v1.json";
import type { SkeletonSpec } from "../skeleton/humanoidSkeleton";
import { LAB_CHARACTERS, labCharacter, type LabCharacter } from "./characters";
import { LabRig } from "./rig";
import {
  buildProbes, edgeStrain, probeReadouts, readMeshes, readProbes, restInverses, samplePose, strainReadouts, weightReport,
  worstProbes, worstStrain, shown, type MeshData, type ProbeResult, type Readout, type StrainStats,
} from "./measure";
import { CLOTHING_SEQUENCE, POSE_LENGTH, POSE_PEAK, poseWeight, SUITE, testById, type LabTest } from "./suite";
import { download, gateOf, loadReview, REPORT_FORMAT, REPORT_VERSION, saveReview, type LabReport, type TestRecord, type Verdict } from "./report";
import "./characterLab.css";

const url = (p: string) => (/^(\/|https?:|blob:)/.test(p) ? p : `${import.meta.env.BASE_URL}${p}`);
const params = new URLSearchParams(location.search);
const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!;
const status = $("#status");

// ---------------------------------------------------------------- character
const entry: LabCharacter = labCharacter(params.get("c") ?? "") ?? LAB_CHARACTERS[0];
{
  const sel = $<HTMLSelectElement>("#char");
  const groups: Record<string, string> = { player: "Player", npc: "City NPCs (likeness)", legacy: "Legacy rigs", body: "Base bodies" };
  for (const [g, label] of Object.entries(groups)) {
    const og = document.createElement("optgroup"); og.label = label;
    for (const c of LAB_CHARACTERS.filter((x) => x.group === g)) og.append(new Option(c.label, c.id, false, c.id === entry.id));
    sel.append(og);
  }
  // A new character means a fresh page: the old one's GPU memory goes with it (iPhone Safari is tight).
  sel.addEventListener("change", () => { const q = new URLSearchParams(location.search); q.set("c", sel.value); location.search = q.toString(); });
}

// ---------------------------------------------------------------- renderer and stage
const canvas = $<HTMLCanvasElement>("#view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.AgXToneMapping;
renderer.info.autoReset = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x2a2f38);
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.7;
scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x3a3028, 1.0));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-2, 6, 4);
scene.add(sun);
const grid = new THREE.GridHelper(8, 16, 0x8a93a3, 0x4b5058);
scene.add(grid);
const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1, 0.42), new THREE.MeshStandardMaterial({ color: 0x6d5a48, roughness: 0.9 }));
seat.visible = false;
scene.add(seat);
const camera = new THREE.PerspectiveCamera(40, 1, 0.02, 100);
camera.position.set(0, 1.2, 3.2);
const controls = new OrbitControls(camera, canvas);
controls.target.set(0, 0.95, 0);
controls.enableDamping = true;
controls.minDistance = 0.15;
controls.maxDistance = 12;
/** Holds the avatar; moved down in pose tests so the feet stay on the floor. */
const stage = new THREE.Group();
scene.add(stage);

// The city's loader setup (src/strip/city.ts), wrapped so the Lab can see every file the Avatar loads.
const ktx2 = new KTX2Loader().setTranscoderPath(url("basis/")).detectSupport(renderer);
const gameLoader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
const files = new Map<string, GLTF>();
const recLoader = Object.create(gameLoader) as GLTFLoader;
recLoader.loadAsync = (u: string, onProgress?: (e: ProgressEvent) => void) =>
  gameLoader.loadAsync(u, onProgress).then((g) => { files.set(u, g); return g; });

// ---------------------------------------------------------------- loaded state
let spec: AvatarSpec;
let model: THREE.Object3D;
let rig: LabRig;
let meshes: MeshData[] = [];
let restInv = new Map<THREE.Bone, THREE.Matrix4>();
let height = 1.8;
let weightReadouts: Readout[] = [];
let strayVerts = new Map<MeshData, Set<number>>();
const clips = new Map<string, { clip: THREE.AnimationClip; source: string }>();
let mixer: THREE.AnimationMixer | null = null;
let action: THREE.AnimationAction | null = null;
let ready = false;
const review = loadReview(entry.id);
const records = new Map<string, TestRecord>();
let lastStrain = new Map<MeshData, Float32Array>();
let runtimeReadouts: Readout[] = [];

async function load() {
  spec = entry.spec();
  const avatar = new Avatar(spec, recLoader, url);
  await avatar.ready;
  stage.add(avatar.root);
  // Avatar.root > tilt > model: the loaded scene exactly as the game dressed and scaled it.
  model = avatar.root.children[0].children[0];
  model.updateMatrixWorld(true);
  height = spec.height;
  rig = new LabRig(model);
  restInv = restInverses(rig);
  meshes = readMeshes(model);
  const w = weightReport(meshes, rig, height);
  weightReadouts = w.readouts; strayVerts = w.stray;
  // Clips: what the game plays for each role ("game:idle"), then every named clip in the files it loaded.
  const rest = spec.retarget ? restPoseOf(model) : null;
  const fit = (c: THREE.AnimationClip) => (rest ? retargetClip(c, rest, humanoidSpec as unknown as SkeletonSpec) : c);
  const resolve = (ref: string | undefined) => {
    if (!ref) return null;
    const [path, name] = ref.split("#");
    const g = files.get(url(path));
    const c = g && (name ? g.animations.find((a) => a.name === name) : g.animations[0]);
    return c ? { clip: fit(c), source: name ? `${name} (${path.split("/").pop()})` : `first clip of ${path.split("/").pop()}` } : null;
  };
  const roles: Record<string, string | undefined> = { ...spec.clips };
  for (const [role, ref] of Object.entries(roles)) {
    const r = resolve(ref);
    if (r) clips.set(`game:${role}`, r);
  }
  // The game's idle falls back to the model's first clip when the spec names none (Avatar.load).
  if (!clips.has("game:idle")) { const r = resolve(spec.model); if (r) clips.set("game:idle", { ...r, source: `${r.source}, the game's idle fallback` }); }
  for (const [u, g] of [...files].sort(([a], [b]) => (a === url(spec.model) ? -1 : b === url(spec.model) ? 1 : 0))) {
    for (const c of g.animations) if (!clips.has(c.name) && !c.name.includes("|")) clips.set(c.name, { clip: fit(c), source: `${c.name} (${u.split("/").pop()})` });
  }
  for (const x of SUITE) probeCache.set(x.id, buildProbes(x.probes ?? [], meshes, rig, height, model));
  mixer = new THREE.AnimationMixer(model);
  buildBoneList();
  ready = true;
}

// ---------------------------------------------------------------- test state
let test: LabTest = testById(params.get("t") ?? "") ?? SUITE[0];
let t = 0, playing = true, speed = 1;
const SPEEDS = [1, 0.5, 0.25, 0.1];
let clipName: string | null = null;
let crowd: { root: THREE.Object3D; mixer: THREE.AnimationMixer }[] = [];

function clipFor(tst: LabTest): string | null {
  for (const c of tst.clips ?? []) if (clips.has(c)) return c;
  return null;
}
/**
 * A fresh action for the current clip. The mixer only writes a bone when its sampled value changes, so
 * after anything else has moved the bones (a measurement, a pose) the action is rebuilt from rest.
 */
function restartAction() {
  if (!mixer || !clipName) return;
  mixer.stopAllAction(); mixer.uncacheRoot(model); rig.reset();
  action = mixer.clipAction(clips.get(clipName)!.clip);
  action.setLoop(THREE.LoopRepeat, Infinity).play();
  mixer.setTime(t);
}
function length(): number {
  if (test.kind === "pose") return POSE_LENGTH;
  if (test.kind === "sequence") return POSE_LENGTH * CLOTHING_SEQUENCE.length;
  return clipName ? clips.get(clipName)!.clip.duration : 1;
}
const missingRoles = (tst: LabTest) => (tst.needs ?? []).filter((r) => !rig.has(r));

function selectTest(next: LabTest) {
  test = next;
  t = 0;
  mixer?.stopAllAction();
  if (mixer) mixer.uncacheRoot(model);
  action = null;
  rig.reset();
  stage.position.y = 0;
  clipName = test.kind === "clip" || test.kind === "runtime" ? clipFor(test) : null;
  restartAction();
  setCrowd(false);
  seat.visible = !!test.seat;
  if (test.seat) placeSeat();
  const q = new URLSearchParams(location.search); q.set("t", test.id); history.replaceState(null, "", `?${q}`);
  for (const b of document.querySelectorAll<HTMLButtonElement>("#tests button")) b.setAttribute("aria-pressed", String(b.dataset.test === test.id));
  buildCams(); buildExtra();
  setCamera(0);
  if (!records.has(test.id)) measure(test);
  renderReadouts(); renderVerdict(); renderStatus();
  if (viewMode === "weights") pickBone(test.cameras[0]?.role);
  applyView();
}

/** Poses the model for the current test at time `time` (pose and sequence tests), grounding the feet. */
function applyPose(tst: LabTest, time: number) {
  if (tst.kind === "pose") rig.pose(tst.pose!, poseWeight(time));
  else if (tst.kind === "sequence") {
    const i = Math.min(CLOTHING_SEQUENCE.length - 1, Math.floor(time / POSE_LENGTH));
    const sub = testById(CLOTHING_SEQUENCE[i])!;
    rig.pose(sub.pose!, poseWeight(time - i * POSE_LENGTH));
    seat.visible = !!sub.seat && poseWeight(time - i * POSE_LENGTH) > 0.6;
    if (seat.visible) placeSeat(sub);
  } else return;
  ground();
}
/** Keep the lowest foot joint at its rest height (procedural poses move the body, not the floor). */
const FEET = ["foot_l", "foot_r", "ball_l", "ball_r"];
function ground() {
  stage.position.y = 0;
  stage.updateMatrixWorld(true);
  let restMin = Infinity, now = Infinity;
  const v = new THREE.Vector3();
  for (const r of FEET) {
    const b = rig.role(r); if (!b) continue;
    restMin = Math.min(restMin, v.setFromMatrixPosition(new THREE.Matrix4().copy(restInv.get(b)!).invert()).y);
    now = Math.min(now, b.getWorldPosition(v).y);
  }
  if (Number.isFinite(restMin) && Number.isFinite(now)) stage.position.y = restMin - now;
  stage.updateMatrixWorld(true);
}
/** A seat at the height the hips come down to in the seated pose. */
function placeSeat(tst: LabTest = test) {
  const keep = t;
  rig.pose(tst.pose!, 1); ground();
  const hip = rig.role("thigh_l"), pelvis = rig.role("pelvis");
  if (hip && pelvis) {
    const h = hip.getWorldPosition(new THREE.Vector3()), p = pelvis.getWorldPosition(new THREE.Vector3());
    const top = Math.max(0.2, h.y - 0.1 * (height / 1.8));
    seat.scale.set(height / 1.8, top, height / 1.8);
    seat.position.set(p.x, top / 2, p.z - 0.04);
  }
  t = keep;
}

// ---------------------------------------------------------------- measuring
function sampleNow() { stage.updateMatrixWorld(true); return samplePose(meshes, model); }
const notGarment = (m: MeshData) => m.kind !== "garment" && m.kind !== "prop";
const garment = (m: MeshData) => m.kind === "garment";
const hasGarments = () => meshes.some(garment);

function measure(tst: LabTest): TestRecord {
  const base = { id: tst.id, n: tst.n, name: tst.name, verdict: null, note: "", verdictAt: null } as const;
  let rec: TestRecord;
  const keepT = t;
  if (tst.kind === "pose") {
    const miss = missingRoles(tst);
    if (miss.length) {
      rec = { ...base, source: "procedural pose", status: "not-applicable",
        readouts: [{ key: "na", label: "Not applicable", value: `the rig has no ${miss.join(", ")} (no finger bones)`, flag: "info" }] };
    } else {
      const missed = rig.pose(tst.pose!, 1); ground();
      const s = sampleNow();
      const perVertex = new Map<MeshData, Float32Array>();
      const body = edgeStrain(meshes, s, notGarment, perVertex);
      const cloth = edgeStrain(meshes, s, garment, perVertex);
      lastStrain = perVertex;
      const probes = readProbes(buildProbesFor(tst), s, restInv);
      rec = { ...base, source: "procedural pose (suite.ts)", status: "measured", readouts: [
        ...(missed.length ? [{ key: "unposed", label: "Joints this rig lacks (left at rest)", value: missed.join(", "), flag: "watch" as const }] : []),
        ...probeReadouts(probes), ...strainReadouts("skin", "Skin", body),
        ...(hasGarments() ? strainReadouts("garments", "Garments", cloth) : []),
      ] };
    }
  } else if (tst.kind === "sequence") {
    if (!hasGarments()) {
      rec = { ...base, source: "pose sequence", status: "not-applicable",
        readouts: [{ key: "na", label: "Not applicable", value: "no separate garment meshes on this model (a bare body, or clothes baked into one mesh: judge them by eye in the other tests)", flag: "info" }] };
    } else {
      const bodies: StrainStats[] = [], cloths: StrainStats[] = [], probes: ProbeResult[][] = [];
      const per: Readout[] = [];
      const perVertex = new Map<MeshData, Float32Array>();
      for (const id of CLOTHING_SEQUENCE) {
        const sub = testById(id)!;
        rig.pose(sub.pose!, 1); ground();
        const s = sampleNow();
        const c = edgeStrain(meshes, s, garment, perVertex);
        cloths.push(c); bodies.push(edgeStrain(meshes, s, notGarment));
        probes.push(readProbes(buildProbesFor(tst), s, restInv));
        per.push({ key: `garments.${id}`, label: `Garments in ${sub.name.toLowerCase()}: extremes`, value: `${c.min.toFixed(2)}× … ${c.max.toFixed(2)}× (${c.worstMesh})`,
          raw: Math.max(c.max, 1 / Math.max(c.min, 1e-3)), flag: c.max > 2 || c.min < 0.35 ? "high" : c.max > 1.5 || c.min < 0.5 ? "watch" : "ok" });
      }
      lastStrain = perVertex;
      rec = { ...base, source: `pose sequence: ${CLOTHING_SEQUENCE.join(", ")}`, status: "measured", readouts: [
        ...strainReadouts("garments", "Garments, worst over the sequence", worstStrain(cloths)), ...per,
        ...strainReadouts("skin", "Skin, worst over the sequence", worstStrain(bodies)),
        ...probeReadouts(worstProbes(probes)),
        { key: "pokeThrough", label: "Skin through garments", value: "judge by eye (not automated)", flag: "info" },
      ] };
    }
  } else if (tst.kind === "clip") {
    const name = clipFor(tst);
    if (!name) {
      rec = { ...base, source: "MISSING CLIP", status: "missing-clip",
        readouts: [{ key: "missingClip", label: "MISSING CLIP", value: `none of: ${(tst.clips ?? []).map((c) => c.replace("game:", "the game's ")).join(", ")}`, flag: "high" }] };
    } else rec = { ...base, ...measureClip(tst, name) };
  } else {
    rec = { ...base, source: clipFor(tst) ? `${clips.get(clipFor(tst)!)!.source}, live` : "rest pose, live", status: "measured", readouts: [...staticStats(), ...runtimeReadouts] };
  }
  const prev = review.tests[tst.id];
  if (prev) Object.assign(rec, { verdict: prev.verdict, note: prev.note, verdictAt: prev.at });
  records.set(tst.id, rec);
  // Put the model back where the current test is.
  t = keepT;
  if (action) restartAction(); else { rig.reset(); applyPose(test, t); }
  return rec;
}

const probeCache = new Map<string, ReturnType<typeof buildProbes>>();
/** Probe vertices are picked once, at rest, when the character loads. */
const buildProbesFor = (tst: LabTest) => probeCache.get(tst.id) ?? [];
const deg = (r: number) => `${THREE.MathUtils.radToDeg(r).toFixed(1)}°`;
function measureClip(tst: LabTest, name: string): Omit<TestRecord, "id" | "n" | "name" | "verdict" | "note" | "verdictAt"> {
  const { clip, source } = clips.get(name)!;
  const m = new THREE.AnimationMixer(model);
  const a = m.clipAction(clip); a.play();
  stage.position.y = 0;
  const frames = Math.max(8, Math.min(40, Math.round(clip.duration * 15)));
  const bodies: StrainStats[] = [], cloths: StrainStats[] = [], probes: ProbeResult[][] = [];
  const pelvis = rig.role("pelvis"), chest = rig.role("spine3"), fl = rig.role("foot_l"), fr = rig.role("foot_r");
  const pel: THREE.Vector3[] = [], chestQ: THREE.Quaternion[] = [], feetPos: [THREE.Vector3, THREE.Vector3][] = [], support: number[] = [];
  let maxJump = 0, jumpBone = "";
  const prevQ = new Map<THREE.Bone, THREE.Quaternion>();
  const core = rig.coreBones();
  const perVertex = new Map<MeshData, Float32Array>();
  const tq = new THREE.Quaternion();
  const probeSets = buildProbesFor(tst);
  // Fine pass for pops (every 1/30 s) and the motion indicators; deformation on `frames` samples.
  const fine = Math.max(2, Math.round(clip.duration * 30));
  for (let i = 0; i <= fine; i++) {
    m.setTime((i / fine) * clip.duration * 0.9999);
    model.updateMatrixWorld(true);
    for (const b of core) {
      b.getWorldQuaternion(tq);
      const p = prevQ.get(b);
      if (p) { const ang = tq.angleTo(p); if (ang > maxJump) { maxJump = ang; jumpBone = b.name; } p.copy(tq); } else prevQ.set(b, tq.clone());
    }
    if (pelvis) pel.push(pelvis.getWorldPosition(new THREE.Vector3()));
    if (chest) chestQ.push(chest.getWorldQuaternion(new THREE.Quaternion()));
    if (fl && fr) {
      const L = fl.getWorldPosition(new THREE.Vector3()), R = fr.getWorldPosition(new THREE.Vector3());
      feetPos.push([L, R]);
      if (pelvis) support.push(Math.hypot(pel[pel.length - 1].x - (L.x + R.x) / 2, pel[pel.length - 1].z - (L.z + R.z) / 2));
    }
  }
  for (let i = 0; i < frames; i++) {
    m.setTime((i / frames) * clip.duration);
    const s = sampleNow();
    bodies.push(edgeStrain(meshes, s, notGarment, i === 0 ? undefined : undefined));
    if (hasGarments()) cloths.push(edgeStrain(meshes, s, garment));
    probes.push(readProbes(probeSets, s, restInv));
  }
  // The worst frame's per-vertex strain, for the strain view.
  const worstI = bodies.reduce((w, s, i) => (s.max > bodies[w].max ? i : w), 0);
  m.setTime((worstI / frames) * clip.duration); edgeStrain(meshes, sampleNow(), () => true, perVertex); lastStrain = perVertex;
  a.stop(); m.uncacheRoot(model); rig.reset();

  const range = (xs: number[]) => (xs.length ? Math.max(...xs) - Math.min(...xs) : 0);
  const motion: Readout[] = [];
  motion.push({ key: "clip", label: "Clip", value: `${source} · ${clip.duration.toFixed(2)} s`, flag: "info" });
  if (name !== tst.clips?.[0] && !(tst.clips?.[0] ?? "").startsWith("game:")) {
    motion.push({ key: "substitute", label: `No "${tst.clips?.[0]}" clip`, value: `measured on ${name} (${name === "game:run" ? "the game's top gait" : "next in the test's list"})`, flag: "watch" });
  }
  if (name === "Sprint" && clips.has("game:run") && clips.get("game:run")!.clip !== clip) {
    motion.push({ key: "inGame", label: "In the city", value: "the game plays Run as its top gait; Sprint is in the file but unused", flag: "info" });
  }
  motion.push({ key: "pops", label: "Largest joint turn between frames (30 fps)", value: `${deg(maxJump)} (${jumpBone})`, raw: THREE.MathUtils.radToDeg(maxJump),
    // A sprint's legs turn ~20-35° a frame at 30 fps; more than that is a pop or a flip.
    flag: maxJump > THREE.MathUtils.degToRad(60) ? "high" : maxJump > THREE.MathUtils.degToRad(40) ? "watch" : "ok" });
  if (clip.duration < 0.1) motion.push({ key: "singleFrame", label: "Clip length", value: "a single pose: nothing moves", flag: "high" });
  if (tst.id === "idle") {
    const breath = chestQ.length ? Math.max(...chestQ.map((q) => q.angleTo(chestQ[0]))) : 0;
    motion.push({ key: "breathing", label: "Chest movement (breathing proxy)", value: deg(breath), raw: THREE.MathUtils.radToDeg(breath), flag: breath < THREE.MathUtils.degToRad(0.3) ? "watch" : "ok" });
    motion.push({ key: "weightShift", label: "Pelvis side-to-side / front-back travel", value: `${(range(pel.map((p) => p.x)) * 100).toFixed(1)} / ${(range(pel.map((p) => p.z)) * 100).toFixed(1)} cm`, flag: "info" });
    const over = support.length ? Math.max(...support) : 0;
    motion.push({ key: "balance", label: "Pelvis off the centre of the feet (max)", value: `${(over * 100).toFixed(1)} cm`, raw: over, flag: over > 0.25 * height / 1.8 ? "watch" : "info" });
    const slide = feetPos.length ? Math.max(range(feetPos.map((f) => f[0].x)) + range(feetPos.map((f) => f[0].z)), range(feetPos.map((f) => f[1].x)) + range(feetPos.map((f) => f[1].z))) : 0;
    motion.push({ key: "feetPlanted", label: "Foot travel over the idle (x + z)", value: `${(slide * 100).toFixed(1)} cm`, raw: slide, flag: slide > 0.04 ? "watch" : "ok" });
  }
  if (tst.id === "stop") {
    motion.push({ key: "pelvisTravel", label: "Pelvis forward-back excursion", value: `${(range(pel.map((p) => p.z)) * 100).toFixed(1)} cm`, flag: "info" });
    const pitch = chestQ.length ? Math.max(...chestQ.map((q) => q.angleTo(chestQ[chestQ.length - 1]))) : 0;
    motion.push({ key: "torsoComp", label: "Chest turn vs the final stance (compensation)", value: deg(pitch), raw: THREE.MathUtils.radToDeg(pitch), flag: pitch < THREE.MathUtils.degToRad(3) ? "watch" : "ok" });
    const tail = feetPos.slice(Math.floor(feetPos.length * 0.6));
    const slide = tail.length ? Math.max(range(tail.map((f) => f[0].z)), range(tail.map((f) => f[1].z))) : 0;
    motion.push({ key: "plant", label: "Foot travel in the last 40% (settling)", value: `${(slide * 100).toFixed(1)} cm`, raw: slide, flag: slide > 0.05 ? "watch" : "ok" });
  }
  return {
    source, status: "measured",
    readouts: [...motion, ...probeReadouts(worstProbes(probes)), ...strainReadouts("skin", `Skin, worst of ${frames} frames`, worstStrain(bodies)),
      ...(cloths.length ? strainReadouts("garments", `Garments, worst of ${frames} frames`, worstStrain(cloths)) : [])],
  };
}

// ---------------------------------------------------------------- stats
function staticStats(): Readout[] {
  let tris = 0, draws = 0, verts = 0, morphs = 0, skinned = 0;
  const bones = new Set<THREE.Bone>(), textures = new Set<THREE.Texture>();
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !shown(m)) return;
    const g = m.geometry;
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3;
    verts += g.attributes.position.count;
    draws += Math.max(1, Array.isArray(m.material) ? g.groups.length : 1);
    morphs = Math.max(morphs, g.morphAttributes.position?.length ?? 0);
    if ((m as THREE.SkinnedMesh).isSkinnedMesh) { skinned++; for (const b of (m as THREE.SkinnedMesh).skeleton.bones) bones.add(b); }
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) textures.add(v as THREE.Texture);
    }
  });
  let bytes = 0;
  for (const tex of textures) {
    const ct = tex as THREE.CompressedTexture;
    const mips = (ct.isCompressedTexture ? ct.mipmaps : []) as { data?: ArrayBufferView }[] | undefined;
    const fromMips = mips?.reduce((s, m) => s + (m.data?.byteLength ?? 0), 0) ?? 0;
    const img = tex.image as { width?: number; height?: number } | undefined;
    const px = (img?.width ?? 0) * (img?.height ?? 0);
    // GPU-compressed (KTX2 transcodes to ~1 byte a pixel); otherwise RGBA8; plus a third for mip levels.
    bytes += fromMips || px * (ct.isCompressedTexture ? 1 : 4) * 1.33;
  }
  const mb = bytes / 1048576;
  return [
    { key: "triangles", label: "Triangles (character)", value: Math.round(tris).toLocaleString("en-US"), raw: tris, flag: tris > 90000 ? "watch" : "ok" },
    { key: "drawCalls", label: "Draw calls (character)", value: `${draws}`, raw: draws, flag: draws > 25 ? "watch" : "ok" },
    { key: "vertices", label: "Vertices", value: verts.toLocaleString("en-US"), raw: verts, flag: "info" },
    { key: "bones", label: "Bones", value: `${bones.size} (${skinned} skinned meshes)`, raw: bones.size, flag: "info" },
    { key: "morphTargets", label: "Morph targets (most on one mesh)", value: `${morphs}`, raw: morphs, flag: "info" },
    { key: "textureMemory", label: "Texture memory (estimate)", value: `${mb.toFixed(1)} MB in ${textures.size} textures`, raw: mb, flag: mb > 64 ? "high" : mb > 32 ? "watch" : "ok" },
  ];
}

// FPS over the last second, and frame times for the runtime test.
const frameTimes: number[] = [];
let runtimeRun: { until: number; times: number[] } | null = null;
function runtimeStart(seconds = 6) {
  runtimeRun = { until: performance.now() + seconds * 1000, times: [] };
  renderStatus();
}
function runtimeFinish() {
  const ts = runtimeRun!.times.slice(5).sort((a, b) => a - b);
  runtimeRun = null;
  if (!ts.length) return;
  const avg = ts.reduce((s, x) => s + x, 0) / ts.length, p95 = ts[Math.floor(ts.length * 0.95)];
  const where = `${crowd.length ? `crowd of ${crowd.length + 1}` : "one character"}, ${navigator.userAgent.includes("iPhone") ? "iPhone" : "this device"}`;
  const fps = 1000 / avg;
  runtimeReadouts = [
    { key: "fps", label: `Frame rate (${where})`, value: `${fps.toFixed(0)} fps avg`, raw: fps, flag: fps < 30 ? "high" : fps < 55 ? "watch" : "ok" },
    { key: "frameP95", label: "95th percentile frame time", value: `${p95.toFixed(1)} ms`, raw: p95, flag: p95 > 33 ? "high" : p95 > 20 ? "watch" : "ok" },
    { key: "frameDevice", label: "Device", value: navigator.userAgent.replace(/^Mozilla\/5\.0 /, "").slice(0, 90), flag: "info" },
  ];
  measure(SUITE.find((x) => x.id === "runtime")!);
  if (test.id === "runtime") renderReadouts();
  renderStatus();
}
function setCrowd(on: boolean) {
  for (const c of crowd) stage.remove(c.root);
  crowd = [];
  if (!on || !clipName) return;
  const clip = clips.get(clipName)!.clip;
  for (let i = 0; i < 7; i++) {
    const root = SkeletonUtils.clone(model);
    const a = (i / 7) * Math.PI * 2;
    root.position.set(Math.sin(a) * 1.6, 0, Math.cos(a) * 1.6 - 1.2);
    root.scale.copy(model.scale);
    const mx = new THREE.AnimationMixer(root);
    mx.clipAction(clip).play(); mx.setTime(i * 0.13);
    stage.add(root);
    crowd.push({ root, mixer: mx });
  }
}

// ---------------------------------------------------------------- views
type ViewMode = "shaded" | "wire" | "bones" | "weights" | "influences" | "strain";
const VIEWS: [ViewMode, string][] = [["shaded", "Shaded"], ["wire", "Wireframe"], ["bones", "Bones"], ["weights", "Weights"], ["influences", "Influences"], ["strain", "Strain"]];
let viewMode: ViewMode = "shaded";
let heatBone = "";
const heatMat = new THREE.MeshBasicMaterial({ vertexColors: true });
const original = new Map<THREE.Mesh, { material: THREE.Material | THREE.Material[]; color?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute }>();
let skelHelper: THREE.SkeletonHelper | null = null;
const ramp = (x: number, out: THREE.Color) => {
  // 0 deep blue → cyan → green → yellow → red at 1.
  const stops = [[0.1, 0.12, 0.45], [0.0, 0.65, 0.9], [0.2, 0.8, 0.3], [0.98, 0.86, 0.2], [0.95, 0.2, 0.15]];
  const f = THREE.MathUtils.clamp(x, 0, 1) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), k = f - i;
  return out.setRGB(...(stops[i].map((s, j) => s + (stops[i + 1][j] - s) * k) as [number, number, number]));
};
function applyView() {
  if (!ready) return;
  // Back to the shipped materials first.
  for (const [m, o] of original) {
    m.material = o.material;
    if (o.color) m.geometry.setAttribute("color", o.color); else m.geometry.deleteAttribute("color");
  }
  original.clear();
  model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) for (const mat of [m.material].flat()) (mat as THREE.MeshStandardMaterial).wireframe = false; });
  if (skelHelper) { scene.remove(skelHelper); skelHelper.dispose(); skelHelper = null; }
  $(".bonepick").hidden = viewMode !== "weights";
  const legend: Record<ViewMode, string> = {
    shaded: "As shipped: the game's materials and lighting setup.",
    wire: "Wireframe over the shipped materials.",
    bones: "The skeleton drawn over the model.",
    weights: "Weight of the chosen bone on each vertex: blue 0 → red 1.",
    influences: "Bones per vertex: blue 1, green 2, yellow 3, red 4; magenta = unweighted or stray.",
    strain: "Edge stretch at the last measurement (worst frame for clips): blue none → red 50% or more.",
  };
  $("#legend").textContent = legend[viewMode];
  if (viewMode === "shaded") return;
  if (viewMode === "wire") {
    model.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) for (const mat of [m.material].flat()) (mat as THREE.MeshStandardMaterial).wireframe = true; });
    return;
  }
  if (viewMode === "bones") {
    skelHelper = new THREE.SkeletonHelper(model);
    (skelHelper.material as THREE.LineBasicMaterial).depthTest = false;
    skelHelper.renderOrder = 999;
    scene.add(skelHelper);
    return;
  }
  const c = new THREE.Color();
  for (const md of meshes) {
    const g = md.mesh.geometry;
    original.set(md.mesh, { material: md.mesh.material, color: g.attributes.color });
    const col = new Float32Array(md.count * 3);
    const si = g.attributes.skinIndex, sw = g.attributes.skinWeight;
    const bi = viewMode === "weights" ? md.mesh.skeleton.bones.findIndex((b) => b.name === heatBone) : -1;
    const stray = strayVerts.get(md), strain = lastStrain.get(md);
    for (let i = 0; i < md.count; i++) {
      if (viewMode === "weights") {
        let w = 0;
        for (let k = 0; k < 4; k++) if (si.getComponent(i, k) === bi) w += sw.getComponent(i, k);
        ramp(w, c);
      } else if (viewMode === "influences") {
        if (stray?.has(i)) c.setRGB(1, 0, 1);
        else ramp([0, 0, 0.45, 0.72, 1][md.influences[i]] ?? 1, c);
      } else ramp(strain ? strain[i] / Math.log(1.5) : 0, c);
      c.toArray(col, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    md.mesh.material = heatMat;
  }
}
function buildBoneList() {
  const sel = $<HTMLSelectElement>("#bone");
  sel.replaceChildren(...[...rig.bones.keys()].map((n) => new Option(n, n)));
  sel.addEventListener("change", () => { heatBone = sel.value; applyView(); });
}
function pickBone(role: string | undefined) {
  const b = role ? rig.role(role) : null;
  if (b) { heatBone = b.name; $<HTMLSelectElement>("#bone").value = b.name; }
}

// ---------------------------------------------------------------- camera
let follow: { role: string; offset: THREE.Vector3 } | null = null;
let camIndex = 0;
function setCamera(i: number) {
  camIndex = i;
  const preset = test.cameras[i];
  for (const [k, b] of [...document.querySelectorAll<HTMLButtonElement>("#cams button")].entries()) b.setAttribute("aria-pressed", String(k === i));
  if (!preset || !rig) { follow = null; return; }
  const k = height / 1.8;
  const dir = new THREE.Vector3(...preset.dir).normalize();
  follow = { role: preset.role, offset: dir.multiplyScalar(preset.dist * k) };
  updateFollow(true);
}
function updateFollow(jump = false) {
  if (!follow) return;
  const b = rig.role(follow.role) ?? rig.role("pelvis");
  const target = b ? b.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0.95, 0);
  if (jump) { controls.target.copy(target); camera.position.copy(target).add(follow.offset); }
  else { const d = target.clone().sub(controls.target); controls.target.add(d); camera.position.add(d); }
}
controls.addEventListener("start", () => {
  // Touching the view hands the camera to the reviewer: the preset stops following.
  follow = null;
  for (const b of document.querySelectorAll<HTMLButtonElement>("#cams button")) b.setAttribute("aria-pressed", String(b.dataset.free === "1"));
});

// ---------------------------------------------------------------- UI
function buildTests() {
  const nav = $("#tests");
  nav.replaceChildren(...SUITE.map((x) => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.test = x.id;
    b.textContent = `${x.n} ${x.short}`;
    b.setAttribute("aria-label", `${x.n}. ${x.name}`);
    b.addEventListener("click", () => selectTest(x));
    const v = review.tests[x.id]?.verdict;
    if (v) { const d = document.createElement("span"); d.className = `dot ${v === "N/A" ? "NA" : v}`; b.append(d); }
    return b;
  }));
}
function buildCams() {
  const box = $("#cams");
  const btns = test.cameras.map((c, i) => {
    const b = document.createElement("button"); b.type = "button"; b.textContent = c.label;
    b.addEventListener("click", () => setCamera(i));
    return b;
  });
  const free = document.createElement("button"); free.type = "button"; free.textContent = "Free orbit"; free.dataset.free = "1";
  free.addEventListener("click", () => { follow = null; for (const b of box.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b === free)); });
  box.replaceChildren(...btns, free);
}
function buildExtra() {
  const box = $("#extra");
  box.replaceChildren();
  if (test.kind !== "runtime") return;
  const run = document.createElement("button"); run.type = "button"; run.textContent = "Measure 6 s";
  run.addEventListener("click", () => runtimeStart(6));
  const cr = document.createElement("button"); cr.type = "button"; cr.textContent = "Crowd ×8"; cr.setAttribute("aria-pressed", String(crowd.length > 0));
  cr.addEventListener("click", () => { setCrowd(crowd.length === 0); cr.setAttribute("aria-pressed", String(crowd.length > 0)); });
  box.append(run, cr);
}
function renderStatus() {
  if (!ready) return;
  const rec = records.get(test.id);
  const parts = [`<b>${test.n}. ${test.name}</b>`];
  if (rec?.status === "missing-clip") parts.push(`<span class="missing">MISSING CLIP</span>`);
  else if (rec?.status === "not-applicable") parts.push("not applicable on this rig");
  else parts.push(rec?.source ?? "");
  if (runtimeRun) parts.push("measuring frame rate…");
  status.innerHTML = parts.join(" · ");
}
function renderReadouts() {
  const rec = records.get(test.id);
  $("#checks").textContent = test.checks;
  const box = $("#readouts");
  const row = (r: Readout) => {
    const d = document.createElement("div"); d.className = `r ${r.flag}`;
    const l = document.createElement("span"); l.textContent = r.label;
    const v = document.createElement("span"); v.className = "v"; v.textContent = r.value;
    d.append(l, v); return d;
  };
  const h = (s: string) => { const e = document.createElement("h3"); e.textContent = s; return e; };
  const p = document.createElement("p"); p.className = "disclaimer";
  p.textContent = "Indicators, not verdicts: green, amber and red say where to look. The verdict is the reviewer's.";
  box.replaceChildren(p, h(test.name), ...(rec?.readouts ?? []).map(row), h("Skin weights (whole character)"), ...weightReadouts.map(row));
}
function renderVerdict() {
  const v = review.tests[test.id];
  for (const b of document.querySelectorAll<HTMLButtonElement>("[data-verdict]")) b.setAttribute("aria-pressed", String(v?.verdict === b.dataset.verdict));
  $<HTMLTextAreaElement>("#note").value = v?.note ?? "";
  $<HTMLInputElement>("#reviewer").value = review.reviewer;
  const recs = SUITE.map((x) => records.get(x.id) ?? null);
  const done = SUITE.filter((x) => review.tests[x.id]).length, failed = SUITE.filter((x) => review.tests[x.id]?.verdict === "FAIL").length;
  $("#gate").textContent = `${done} of ${SUITE.length} tests reviewed${failed ? `, ${failed} failed` : ""}. ${done === SUITE.length && !failed
    ? "Ready for the owner's review." : "A character enters production only after the owner reviews its report."}`;
  void recs;
}
function setVerdict(v: Verdict) {
  review.tests[test.id] = { verdict: v, note: $<HTMLTextAreaElement>("#note").value.trim(), at: new Date().toISOString() };
  saveReview(entry.id, review);
  const rec = records.get(test.id);
  if (rec) Object.assign(rec, { verdict: v, note: review.tests[test.id].note, verdictAt: review.tests[test.id].at });
  buildTests(); renderVerdict();
  for (const b of document.querySelectorAll<HTMLButtonElement>("#tests button")) b.setAttribute("aria-pressed", String(b.dataset.test === test.id));
}
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-verdict]")) b.addEventListener("click", () => setVerdict(b.dataset.verdict as Verdict));
$<HTMLTextAreaElement>("#note").addEventListener("change", () => {
  const v = review.tests[test.id];
  if (v) { v.note = $<HTMLTextAreaElement>("#note").value.trim(); saveReview(entry.id, review); const rec = records.get(test.id); if (rec) rec.note = v.note; }
});
$<HTMLInputElement>("#reviewer").addEventListener("change", () => { review.reviewer = $<HTMLInputElement>("#reviewer").value.trim(); saveReview(entry.id, review); });
for (const b of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) b.addEventListener("click", () => {
  for (const x of document.querySelectorAll<HTMLButtonElement>("[data-tab]")) x.setAttribute("aria-selected", String(x === b));
  for (const p of document.querySelectorAll<HTMLElement>("[data-pane]")) p.hidden = p.dataset.pane !== b.dataset.tab;
});
$("#views").replaceChildren(...VIEWS.map(([id, label]) => {
  const b = document.createElement("button"); b.type = "button"; b.textContent = label; b.dataset.view = id;
  b.setAttribute("aria-pressed", String(id === viewMode));
  b.addEventListener("click", () => {
    viewMode = id;
    for (const x of document.querySelectorAll<HTMLButtonElement>("#views button")) x.setAttribute("aria-pressed", String(x === b));
    if (id === "weights" && !heatBone) pickBone(test.cameras[0]?.role);
    applyView();
  });
  return b;
}));
const playBtn = $<HTMLButtonElement>("#playBtn"), scrub = $<HTMLInputElement>("#scrub"), speedBtn = $<HTMLButtonElement>("#speedBtn");
function setPlaying(on: boolean) { playing = on; playBtn.textContent = on ? "❚❚" : "▶"; playBtn.setAttribute("aria-label", on ? "Pause" : "Play"); }
playBtn.addEventListener("click", () => setPlaying(!playing));
scrub.addEventListener("input", () => { setPlaying(false); t = (+scrub.value / 1000) * length(); });
speedBtn.addEventListener("click", () => { speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]; speedBtn.textContent = `${speed}×`; });
$("#measureBtn").addEventListener("click", () => { records.delete(test.id); measure(test); renderReadouts(); renderStatus(); applyView(); });
const statsBtn = $<HTMLButtonElement>("#statsBtn");
statsBtn.addEventListener("click", () => { const on = $("#stats").hidden; $("#stats").hidden = !on; statsBtn.setAttribute("aria-pressed", String(on)); });

async function buildReport(): Promise<LabReport> {
  for (const x of SUITE) if (!records.has(x.id)) measure(x);
  const build = await fetch(url("build-info.json")).then((r) => (r.ok ? r.json() : null)).then((j) => j?.commit ?? "dev").catch(() => "dev");
  const gl = renderer.getContext();
  const dbg = gl.getExtension("WEBGL_debug_renderer_info");
  const tests = SUITE.map((x) => records.get(x.id)!);
  return {
    format: REPORT_FORMAT, version: REPORT_VERSION, generatedAt: new Date().toISOString(), build,
    device: { userAgent: navigator.userAgent, pixelRatio: devicePixelRatio, screen: `${screen.width}x${screen.height}`,
      gpu: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : "unknown" },
    character: { id: entry.id, label: entry.label, group: entry.group, usedIn: entry.usedIn, model: spec.model, rig: rig.kind,
      bones: rig.bones.size, heightM: height, clips: [...clips.keys()], note: entry.note },
    reviewer: review.reviewer, gate: gateOf(tests), weights: weightReadouts, runtime: staticStats().concat(runtimeReadouts), tests,
  };
}
$("#exportBtn").addEventListener("click", async () => {
  const r = await buildReport();
  download(`character-lab-${entry.id}-${r.generatedAt.slice(0, 10)}.json`, JSON.stringify(r, null, 2));
});
$("#copyBtn").addEventListener("click", async () => {
  const r = await buildReport();
  try { await navigator.clipboard.writeText(JSON.stringify(r, null, 2)); $("#gate").textContent = "Report copied."; }
  catch { $("#gate").textContent = "Copy isn't allowed here: use Export."; }
});

// ---------------------------------------------------------------- loop
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.fov = innerWidth < innerHeight ? 50 : 36;
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
resize();
const clock = new THREE.Clock();
let statT = 0, last = performance.now();
renderer.setAnimationLoop(() => {
  const now = performance.now(), frame = now - last; last = now;
  frameTimes.push(frame); if (frameTimes.length > 120) frameTimes.shift();
  if (runtimeRun) { runtimeRun.times.push(frame); if (now > runtimeRun.until) runtimeFinish(); }
  const dt = Math.min(0.05, clock.getDelta());
  if (ready) {
    const L = length();
    if (playing) t = (t + dt * speed) % L;
    if (action && mixer) mixer.setTime(t);
    else applyPose(test, t);
    for (const c of crowd) c.mixer.update(dt * speed);
    if (document.activeElement !== scrub) scrub.value = String(Math.round((t / L) * 1000));
    updateFollow();
  }
  controls.update();
  renderer.render(scene, camera);
  if ((statT += dt) > 0.5 && !$("#stats").hidden && ready) {
    statT = 0;
    const avg = frameTimes.reduce((s, x) => s + x, 0) / frameTimes.length;
    const st = staticStats();
    $("#stats").textContent = [`${(1000 / avg).toFixed(0)} fps · ${avg.toFixed(1)} ms`,
      `scene: ${renderer.info.render.calls} draws, ${renderer.info.render.triangles.toLocaleString("en-US")} tris`,
      ...st.map((r) => `${r.label.replace(/ \(.*\)$/, "")}: ${r.value}`)].join("\n");
  }
});

// ---------------------------------------------------------------- start
buildTests();
load().then(() => {
  status.textContent = "";
  selectTest(test);
}).catch((e) => { status.textContent = `Couldn't load ${entry.label}: ${e?.message ?? e}`; console.error(e); });

/** Automation hooks for the baseline run and the e2e test (scripts/character-lab-baseline.mjs). */
(window as unknown as { __lab: unknown }).__lab = {
  ready: () => ready,
  characters: () => LAB_CHARACTERS.map((c) => ({ id: c.id, label: c.label, group: c.group })),
  info: () => ({ id: entry.id, rig: rig?.kind, bones: rig?.bones.size, clips: [...clips.keys()], meshes: meshes.map((m) => `${m.name}:${m.kind}`),
    nativeHeight: model ? spec.height / model.scale.y : null }),
  select: (id: string) => { const x = testById(id); if (x) selectTest(x); return test.id; },
  measure: (id: string) => { records.delete(id); return measure(testById(id)!); },
  setTime: (sec: number) => { setPlaying(false); t = sec; },
  peak: () => POSE_PEAK,
  view: (v: ViewMode) => { viewMode = v; applyView(); },
  camera: (i: number) => setCamera(i),
  runtime: (seconds: number) => new Promise<Readout[]>((res) => { runtimeStart(seconds); const iv = setInterval(() => { if (!runtimeRun) { clearInterval(iv); res(runtimeReadouts); } }, 100); }),
  report: () => buildReport(),
  camIndex: () => camIndex,
  /** The loaded objects, for investigating a readout from the console. */
  internals: () => ({ THREE, model, meshes, clips, rig, stage, camera, controls }),
  /**
   * Measurement self-check: at rest every edge must measure 1.000× and every probe 0%, or the readouts
   * are wrong for this model. Returns the rest extremes.
   */
  selfCheck: () => {
    rig.reset(); stage.position.y = 0;
    const s = sampleNow(), st = edgeStrain(meshes, s, () => true);
    const probes = SUITE.flatMap((x) => readProbes(buildProbesFor(x), s, restInv)).filter((p) => !p.missing);
    const out = { min: st.min, max: st.max, probeWorst: Math.max(0, ...probes.map((p) => Math.abs(p.volume))) };
    if (action) restartAction(); else applyPose(test, t);
    return out;
  },
};
