// The rooms you walk into (registry.ts), alive in the city: brings a shop's room in when you come near and lets
// it go when you leave, swings its door for whoever is at it, clears its windows so you can see in, and keeps
// the door shut out of hours. The room's light is baked, so it adds a handful of draws and no lamps.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Rect } from "../cityMap";
import { INTERIORS, interiorAt, type Interior } from "./registry";
import { inside, splitTriangles } from "./split";

/** Metres from the door: fetch the room, draw it, let go of it. */
const FETCH = 28, DRAW = 22, DROP = 70;
/** How close someone has to be for the door to open. */
const REACH = 1.9;
const OPEN = 1.5;

export interface InteriorsHost {
  scene: THREE.Scene;
  loader: GLTFLoader;
  url: (p: string) => string;
  /** Builds a model's shaders before it is first drawn. */
  compile: (o: THREE.Object3D) => Promise<unknown>;
  player: () => { x: number; z: number };
  /** Everyone the simulation has on their feet. */
  people: () => readonly { x: number; z: number }[];
  /** Shops trade while this is true. */
  daytime: () => boolean;
  setObstacles: (who: string, rects: readonly Rect[]) => void;
}

interface Shop {
  at: Interior;
  /** The building the door was cut from. A street that is let go and comes back is a new one, to cut again. */
  building: THREE.Object3D | null;
  door: THREE.Group | null;
  windows: THREE.Group | null;
  painted: THREE.Material[];
  clear: THREE.Material[];
  room: THREE.Object3D | null;
  mats: { m: THREE.MeshBasicMaterial; glow: boolean }[];
  loading: boolean;
  retryAt: number;
  swing: number;
  shut: boolean | null;
}

export function mountInteriors(host: InteriorsHost) {
  let disposed = false;
  const shops: Shop[] = INTERIORS.map((at) => ({ at, building: null, door: null, windows: null, painted: [], clear: [], room: null, mats: [], loading: false, retryAt: 0, swing: 0, shut: null }));

  /** Cut the door and the painted windows out of the building once it has arrived. */
  function cut(s: Shop) {
    const building = host.scene.children.find((o) => o.userData.file === s.at.building);
    if (!building) return;
    s.building = building;
    const d = s.at.door;
    // The leaf: everything set back in the doorway, but not the reveals (which reach the wall's face) or the step.
    const leaf = splitTriangles(building, (p) =>
      inside({ x0: d.x0 - 0.02, x1: d.x1 + 0.02, y0: -0.02, y1: d.top + 0.02, z0: d.z0 - 0.02, z1: -0.03 }, p) && p.some((q) => q.y > 0.03));
    const hinge = new THREE.Group();
    hinge.name = `${s.at.id}-door`;
    hinge.position.set(d[d.hinge], 0, -0.18);
    host.scene.add(hinge);
    hinge.updateWorldMatrix(true, false);
    for (const m of [...leaf.children] as THREE.Mesh[]) {
      const both = (m.material as THREE.Material).clone();
      both.side = THREE.DoubleSide;
      if (/Window/.test(both.name)) glass(both);
      m.material = both;
      hinge.attach(m);
    }
    s.door = hinge;
    s.windows = splitTriangles(building, (p, name) => /Window/.test(name)
      && s.at.windows.some((w) => inside({ ...w, z0: d.z0 - 0.1, z1: 0 }, p)));
    s.windows.name = `${s.at.id}-windows`;
    host.scene.add(s.windows);
    for (const m of s.windows.children as THREE.Mesh[]) {
      s.painted.push(m.material as THREE.Material);
      s.clear.push(glass((m.material as THREE.Material).clone()));
    }
  }
  /** The building has gone: its door and windows, which borrow its shape and pictures, go with it. */
  function uncut(s: Shop) {
    s.door?.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } });
    s.windows?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const m of s.clear) m.dispose();
    s.door?.removeFromParent();
    s.windows?.removeFromParent();
    s.building = s.door = s.windows = null;
    s.painted = [];
    s.clear = [];
    s.swing = 0;
  }
  /** See-through, with what was painted on it left as a faint reflection. */
  function glass(m: THREE.Material) {
    m.transparent = true;
    m.opacity = 0.16;
    m.depthWrite = false;
    return m;
  }

  async function fetchRoom(s: Shop) {
    s.loading = true;
    try {
      const { scene: room } = await host.loader.loadAsync(host.url(s.at.model));
      if (disposed) return;
      room.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        const was = mesh.material as THREE.MeshStandardMaterial;
        const m = new THREE.MeshBasicMaterial({ name: was.name, map: was.map });
        if (m.map) m.map.anisotropy = 8;
        const glow = !was.aoMap;
        if (was.aoMap) {
          // The baked light rides in the model's occlusion slot (art/strip/interiors/store.py).
          was.aoMap.colorSpace = THREE.SRGBColorSpace;
          m.lightMap = was.aoMap;
          m.lightMapIntensity = s.at.light * Math.PI;
        }
        was.dispose();
        mesh.material = m;
        s.mats.push({ m, glow });
      });
      room.name = `${s.at.id}-inside`;
      room.visible = false;
      host.scene.add(room);
      await host.compile(room);
      s.room = room;
    } catch (e) {
      s.retryAt = performance.now() + 8000;
      console.error("interior didn't load", s.at.id, e);
    } finally { s.loading = false; }
  }
  function drop(s: Shop) {
    s.room?.removeFromParent();
    s.room?.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    const pictures = new Set<THREE.Texture>();
    for (const { m } of s.mats) { for (const t of [m.map, m.lightMap]) if (t) pictures.add(t); m.dispose(); }
    for (const t of pictures) t.dispose();
    s.room = null;
    s.mats = [];
  }

  // The room's light is baked, so nobody casts a shadow on its floor: a soft patch under each pair of feet instead.
  const patch = document.createElement("canvas");
  patch.width = patch.height = 64;
  const ink = patch.getContext("2d")!, fade = ink.createRadialGradient(32, 32, 4, 32, 32, 32);
  fade.addColorStop(0, "rgba(0,0,0,.62)"); fade.addColorStop(0.45, "rgba(0,0,0,.34)"); fade.addColorStop(1, "rgba(0,0,0,0)");
  ink.fillStyle = fade; ink.fillRect(0, 0, 64, 64);
  const feet = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.95, 0.95).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ name: "Feet", map: new THREE.CanvasTexture(patch), transparent: true, depthWrite: false }), 6);
  feet.frustumCulled = false;
  feet.count = 0;
  feet.visible = false;
  host.scene.add(feet);
  const spot = new THREE.Matrix4();
  function shadeFeet(drawn: boolean, all: readonly { x: number; z: number }[]) {
    feet.count = 0;
    if (drawn) for (const p of all) {
      const at = interiorAt(p.x, p.z);
      if (at && p.z < at.room.z1 && feet.count < 6) feet.setMatrixAt(feet.count++, spot.makeTranslation(p.x, 0.012, p.z));
    }
    feet.visible = feet.count > 0;
    feet.instanceMatrix.needsUpdate = feet.visible;
  }

  let cutTimer = 1;
  function update(dt: number) {
    const you = host.player();
    const day = host.daytime();
    const inRoom = interiorAt(you.x, you.z);
    cutTimer += dt;
    for (const s of shops) {
      const d = s.at.door, x = (d.x0 + d.x1) / 2, z = (d.z0 + d.z1) / 2;
      const far = Math.hypot(you.x - x, you.z - z), here = inRoom === s.at;
      if (s.building && s.building.parent !== host.scene) uncut(s);
      if (!s.door && cutTimer > 0.5) cut(s);
      if (!s.room && !s.loading && far < FETCH && performance.now() > s.retryAt) void fetchRoom(s);
      if (s.room && far > DROP) drop(s);

      // Out of hours the door is locked from the street, never from the inside.
      const shut = !day && !here;
      if (shut !== s.shut) {
        s.shut = shut;
        host.setObstacles(`${s.at.id}-door`, shut ? [{ id: `${s.at.id}-door`, x0: d.x0, x1: d.x1, z0: d.z0, z1: d.z1 }] : []);
      }
      const seen = Boolean(s.room) && far < DRAW;
      if (s.room) {
        s.room.visible = seen;
        // The street's night exposure is higher; a closed shop is left with one light on.
        const level = day ? 1 : here ? 0.7 : 0.25;
        for (const { m, glow } of s.mats) m.color.setScalar(level * (glow ? 1.25 : 1));
      }
      if (s.windows) (s.windows.children as THREE.Mesh[]).forEach((m, i) => { m.material = seen && (day || here) ? s.clear[i] : s.painted[i]; });
      if (s.door && far < 60) {
        const near = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) < REACH;
        const want = (!shut && near(you)) || host.people().some(near) ? OPEN : 0;
        s.swing += (want - s.swing) * Math.min(1, dt * (want ? 7 : 3));
        s.door.rotation.y = d.hinge === "x1" ? -s.swing : s.swing;
      }
    }
    if (cutTimer > 0.5) cutTimer = 0;
    shadeFeet(shops.some((s) => s.room?.visible), [you, ...host.people()]);
  }

  return {
    update,
    /** The shop the player is standing in. */
    get inside() { const p = host.player(); return interiorAt(p.x, p.z); },
    state: () => shops.map((s) => ({ id: s.at.id, room: Boolean(s.room), drawn: Boolean(s.room?.visible), cut: Boolean(s.door), swing: s.swing, shut: s.shut })),
    dispose() {
      disposed = true;
      feet.dispose();
      for (const s of shops) { drop(s); uncut(s); }
    },
  };
}
