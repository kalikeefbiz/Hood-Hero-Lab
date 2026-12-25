// Developer fly camera ("no-clip"): leave the player standing and move the camera anywhere, through
// anything, from the pavement up to the whole city from the sky. Keyboard and mouse only.
//
//   strip.html?fly                     start in the air over the Reservoir
//   strip.html?fly=x,y,z,turn,tilt     start at a copied view (C copies one)
//
// Always a throwaway sandbox (app.tsx), never the player's save. While it is on, the fog is off, the
// whole city is loaded, Downtown and the Nawf keep their full detail at any distance, and shadows,
// street lamps and people gather around what the camera is looking at (city.ts reads `focus`).
import * as THREE from "three";
import { CITY_ANCHORS } from "./anchors";
import { CITY_BUILT_BOUNDS, DISTRICT_FRAMES, type GeoDistrictId } from "./cityGeography";
import { districtAt, streetDistance } from "./districts";
import { STREETS } from "./layout";
import { uiRoot } from "./uiRoot";

export interface FlyPose { x: number; y: number; z: number; /** Radians; 0 looks south (+z), as player headings do. */ yaw: number; /** Radians, down is negative. */ pitch: number }

const RAD = Math.PI / 180;
const FOV = 50;
const LOWEST = 0.4, HIGHEST = 1200, STEEPEST = Math.PI / 2;
/** Metres a second for each notch of the mouse wheel. */
const SPEEDS = [3, 6, 12, 25, 50, 100, 200];
const JUMPS: readonly GeoDistrictId[] = ["reservoir", "downtown", "rio", "south", "southwest", "southeast", "nawf"];

/** "x,y,z,turn,tilt" with the angles in degrees (turn as a compass bearing, 0 = north), or null. */
export function parsePose(text: string | null): FlyPose | null {
  const n = (text ?? "").split(",").map((s) => (s.trim() ? Number(s) : NaN));
  if (n.length !== 5 || !n.every(Number.isFinite)) return null;
  return {
    x: n[0], y: THREE.MathUtils.clamp(n[1], LOWEST, HIGHEST), z: n[2],
    yaw: Math.PI - n[3] * RAD, pitch: THREE.MathUtils.clamp(n[4] * RAD, -STEEPEST, STEEPEST),
  };
}
/** Compass bearing in whole degrees: 0 north (-z), 90 east (+x). */
export const bearingOf = (yaw: number) => ((Math.round(180 - yaw / RAD) % 360) + 360) % 360;
export const poseText = (p: FlyPose) =>
  [p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1), bearingOf(p.yaw), Math.round(p.pitch / RAD)].join(",");
export const compass = (yaw: number) =>
  ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][Math.round(bearingOf(yaw) / 45) % 8];

/** Looking down at a district from its south side, high enough to see all of it. */
export function districtPose(id: GeoDistrictId): FlyPose {
  const b = DISTRICT_FRAMES[id].bounds;
  const size = Math.max(b.x1 - b.x0, b.z1 - b.z0);
  return { x: (b.x0 + b.x1) / 2, y: size * 0.75, z: (b.z0 + b.z1) / 2 + size * 0.6, yaw: Math.PI, pitch: -50 * RAD };
}
/** Straight down on the whole city, north up. */
export function cityPose(aspect: number): FlyPose {
  const b = CITY_BUILT_BOUNDS;
  const y = Math.max(b.z1 - b.z0, (b.x1 - b.x0) / aspect) / 2 / Math.tan((FOV / 2) * RAD) * 1.04;
  return { x: (b.x0 + b.x1) / 2, y: Math.min(HIGHEST, y), z: (b.z0 + b.z1) / 2, yaw: Math.PI, pitch: -STEEPEST };
}

const nameOfPlace = (label: string) => label.split(" · ").pop()!;
/** What stands at a point of the map, in words: its street, its neighborhood and the nearest named place. */
export function whereIs(x: number, z: number): { street: string | null; district: string | null; place: string | null } {
  const b = CITY_BUILT_BOUNDS;
  if (x < b.x0 - 20 || x > b.x1 + 20 || z < b.z0 - 20 || z > b.z1 + 20) return { street: null, district: null, place: null };
  const district = districtAt(x, z);
  const [street] = district.streets.map((s) => ({ s, d: streetDistance(s, { x, z }) })).sort((a, c) => a.d - c.d);
  const [place] = CITY_ANCHORS.filter((a) => a.kind !== "npc" && a.kind !== "gathering")
    .map((a) => ({ a, d: Math.hypot(a.x - x, a.z - z) })).sort((a, c) => a.d - c.d);
  return {
    street: street && street.d < 45 ? street.s.name : null,
    district: district.title,
    place: place && place.d < 18 ? nameOfPlace(place.a.label) : null,
  };
}

export interface FlyHost {
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  signal: AbortSignal;
  /** Something else has the camera or the player (a fight, a story shot, the workshop). */
  busy(): boolean;
  /** Stand the player on the ground at the nearest free spot to here. */
  land(at: { x: number; z: number; heading: number }): void;
  /** Streets standing now, and how many the city has. */
  loaded(): { standing: number; total: number };
  onChange(on: boolean): void;
}

export function mountFlyCamera(host: FlyHost) {
  const { camera, canvas, signal } = host;
  const pose: FlyPose = districtPose("reservoir");
  const focus = new THREE.Vector3();
  const keys = new Set<string>();
  const velocity = new THREE.Vector3();
  const wanted = new THREE.Vector3(), forward = new THREE.Vector3(), right = new THREE.Vector3();
  const usual = { near: camera.near, far: camera.far, order: camera.rotation.order };
  let on = false, gear = 3, dragging: number | null = null;

  const panel = document.createElement("div");
  panel.id = "fly";
  panel.hidden = true;
  panel.innerHTML = `<div class="aim"></div><div class="where" role="status"><b></b><span></span><small></small></div>
    <div class="keys">
      <p><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move, <kbd>E</kbd> up, <kbd>Q</kbd> down, <kbd>Shift</kbd> 4× faster</p>
      <p>Drag to look, or click once to lock the mouse (<kbd>Esc</kbd> frees it). Wheel sets the speed.</p>
      <p><kbd>M</kbd> whole city, <kbd>1</kbd> Reservoir <kbd>2</kbd> Downtown <kbd>3</kbd> Rio <kbd>4</kbd> Southside <kbd>5</kbd> Nawf</p>
      <p><kbd>C</kbd> copy this view as a link, <kbd>H</kbd> hide all text, <kbd>G</kbd> land here, <kbd>F</kbd> back to walking</p>
    </div>`;
  uiRoot().append(panel);
  const title = panel.querySelector("b")!, line = panel.querySelector("span")!, small = panel.querySelector("small")!;
  let note = "", noteUntil = 0;
  const say = (text: string) => { note = text; noteUntil = performance.now() + 2500; };

  const aim = () => {
    forward.set(Math.sin(pose.yaw) * Math.cos(pose.pitch), Math.sin(pose.pitch), Math.cos(pose.yaw) * Math.cos(pose.pitch));
    right.set(-Math.cos(pose.yaw), 0, Math.sin(pose.yaw));
    // The ground in the middle of the picture; looking level or up, the ground a little way ahead.
    const reach = forward.y < -0.02 ? pose.y / -forward.y : Infinity;
    if (reach < 900) focus.set(pose.x + forward.x * reach, 0, pose.z + forward.z * reach);
    else focus.set(pose.x + Math.sin(pose.yaw) * 30, 0, pose.z + Math.cos(pose.yaw) * 30);
  };
  const go = (p: FlyPose) => { Object.assign(pose, p); velocity.set(0, 0, 0); aim(); };

  function start(at?: FlyPose) {
    if (on || host.busy()) return false;
    if (at) go(at);
    else {
      // From where the walking camera is, looking the same way.
      camera.getWorldDirection(forward);
      go({ x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: Math.atan2(forward.x, forward.z), pitch: Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)) });
    }
    on = true;
    panel.hidden = false;
    document.body.classList.add("flying");
    host.onChange(true);
    return true;
  }
  function stop() {
    if (!on) return;
    on = false;
    dragging = null;
    keys.clear();
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    panel.hidden = true;
    document.body.classList.remove("flying", "fly-clean");
    camera.near = usual.near; camera.far = usual.far;
    camera.rotation.order = usual.order;
    camera.updateProjectionMatrix();
    host.onChange(false);
  }

  function copyView() {
    const link = new URL(location.href);
    link.search = "";
    link.hash = "";
    const text = `${link.href}?fly=${poseText(pose)}`;
    const failed = () => { say("Couldn't copy, so the link is in the address bar"); history.replaceState(null, "", text); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => say("Link to this view copied"), failed);
    else failed();
  }

  const typing = (e: Event) => Boolean((e.target as HTMLElement | null)?.closest?.("input, textarea, select, [contenteditable]"));
  const HELD = new Set(["w", "a", "s", "d", "q", "e", "shift", "arrowup", "arrowdown", "arrowleft", "arrowright"]);
  addEventListener("keydown", (e) => {
    if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (!on) {
      if (k === "f" && !e.repeat && start()) e.stopImmediatePropagation();
      return;
    }
    if (HELD.has(k)) keys.add(k);
    else if (k === "f") { if (!e.repeat) stop(); }
    else if (k === "g") { if (!e.repeat) { host.land({ x: focus.x, z: focus.z, heading: pose.yaw }); stop(); } }
    else if (k === "c") { if (!e.repeat) copyView(); }
    else if (k === "h") { if (!e.repeat) document.body.classList.toggle("fly-clean"); }
    else if (k === "m") go(cityPose(camera.aspect));
    else if (/^[1-5]$/.test(k)) go(districtPose(JUMPS[Number(k) - 1]));
    else if (k !== " ") return;   // anything else (N for a note) is not ours
    e.preventDefault();
    e.stopImmediatePropagation();
  }, { signal, capture: true });
  // Not stopped: the walking controls must hear a key let go of that was pressed before take-off.
  addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()), { signal, capture: true });
  addEventListener("blur", () => keys.clear(), { signal });

  const turn = (dx: number, dy: number) => {
    const k = 0.0024;
    pose.yaw -= dx * k;
    pose.pitch = THREE.MathUtils.clamp(pose.pitch - dy * k, -STEEPEST, STEEPEST);
  };
  // Ahead of the follow camera and the tap-a-door listeners, which sit on the canvas itself.
  let last = { x: 0, y: 0 }, moved = 0;
  const locked = () => document.pointerLockElement === canvas;
  const mouse = (type: string, fn: (e: PointerEvent) => void) => addEventListener(type, (e) => {
    if (!on || (e.target !== canvas && dragging === null)) return;
    e.stopImmediatePropagation();
    fn(e as PointerEvent);
  }, { signal, capture: true });
  mouse("pointerdown", (e) => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    if (locked()) return;
    dragging = e.pointerId; moved = 0; last = { x: e.clientX, y: e.clientY };
  });
  mouse("pointermove", (e) => {
    if (locked()) { turn(e.movementX, e.movementY); return; }
    if (dragging !== e.pointerId) return;
    const dx = e.clientX - last.x, dy = e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
    moved += Math.abs(dx) + Math.abs(dy);
    turn(dx, dy);
  });
  mouse("pointerup", (e) => {
    if (dragging !== e.pointerId) return;
    dragging = null;
    // A plain click locks the mouse; a browser that refuses still has dragging.
    if (moved < 4 && e.button === 0 && e.pointerType === "mouse") void Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
  });
  mouse("pointercancel", () => { dragging = null; });
  addEventListener("contextmenu", (e) => { if (on && e.target === canvas) e.preventDefault(); }, { signal });
  addEventListener("wheel", (e) => {
    if (!on || e.target !== canvas || !e.deltaY) return;
    e.stopImmediatePropagation();
    gear = THREE.MathUtils.clamp(gear + (e.deltaY < 0 ? 1 : -1), 0, SPEEDS.length - 1);
  }, { signal, capture: true, passive: true });

  let sayTimer = 1;
  /** Moves the camera. After the walking camera has had its turn, so this one wins. */
  function update(dt: number) {
    if (!on) return;
    aim();
    const key = (a: string, b = a) => (keys.has(a) || keys.has(b) ? 1 : 0);
    wanted.set(0, key("e") - key("q"), 0)
      .addScaledVector(forward, key("w", "arrowup") - key("s", "arrowdown"))
      .addScaledVector(right, key("d", "arrowright") - key("a", "arrowleft"));
    if (wanted.lengthSq()) wanted.normalize().multiplyScalar(SPEEDS[gear] * (keys.has("shift") ? 4 : 1));
    velocity.lerp(wanted, 1 - Math.exp(-dt * 12));
    pose.x = THREE.MathUtils.clamp(pose.x + velocity.x * dt, CITY_BUILT_BOUNDS.x0 - 600, CITY_BUILT_BOUNDS.x1 + 600);
    pose.y = THREE.MathUtils.clamp(pose.y + velocity.y * dt, LOWEST, HIGHEST);
    pose.z = THREE.MathUtils.clamp(pose.z + velocity.z * dt, CITY_BUILT_BOUNDS.z0 - 600, CITY_BUILT_BOUNDS.z1 + 600);
    aim();
    camera.position.set(pose.x, pose.y, pose.z);
    camera.rotation.set(pose.pitch, pose.yaw + Math.PI, 0, "YXZ");
    // The near plane goes out with height: road paint lies on the asphalt and flickers without the depth precision.
    camera.near = THREE.MathUtils.clamp(pose.y * 0.02, 0.1, 12);
    camera.far = 2600;
    camera.updateProjectionMatrix();
    if ((sayTimer += dt) < 0.15) return;
    sayTimer = 0;
    const w = whereIs(focus.x, focus.z);
    title.textContent = w.district ? [w.street, w.district].filter(Boolean).join(", ") : "Outside the city";
    line.textContent = `${w.place ? `Near ${w.place}. ` : ""}Pointing at x ${Math.round(focus.x)}, z ${Math.round(focus.z)}`;
    const { standing, total } = host.loaded();
    small.textContent = performance.now() < noteUntil ? note
      : `Camera ${Math.round(pose.y)} m up, facing ${compass(pose.yaw)} · ${SPEEDS[gear]} m/s${standing < total ? ` · loading the city, ${standing} of ${total}` : ""}`;
  }

  return {
    get on() { return on; },
    /** The ground in the middle of the picture. */
    focus,
    /** How much wider than usual the shadows have to reach, in doublings. */
    get spread() { return pose.y < 30 ? 1 : pose.y < 80 ? 2 : pose.y < 200 ? 4 : 6; },
    pose: () => ({ ...pose }),
    text: () => `${title.textContent} · ${poseText(pose)}`,
    start, stop, go, update,
    dispose: () => { stop(); panel.remove(); },
  };
}
