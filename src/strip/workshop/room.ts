// The inside of the workshop: its own small scene, far from the city's coordinates, drawn instead of the
// city while the player is in there. Walls only show from inside, so the follow camera never has to
// squeeze in: the near wall simply isn't drawn, like a stage set.
import * as THREE from "three";
import type { MerchandiseId } from "../../content/street";
import type { ProcessStation } from "../../content/workshop";
import type { Workshop, WorkshopBatch } from "../../systems/Workshop";
import type { Rect } from "../cityMap";
import type { Solids } from "../player/collision";
import { CRATE, TRAY, crateMesh, mixMesh, packMesh, shirtMesh, trayMesh } from "./goods";
import { Kit, signTexture } from "./kit";

/** The room's middle. Far outside the city, so no street, door or person is ever near it. */
const CX = 1000, CZ = 1000;
export const ROOM = { x0: CX - 5, x1: CX + 5, z0: CZ - 4, z1: CZ + 4, h: 3.5 };

export type SpotId = ProcessStation | "bench" | "shelf" | "board" | "mat" | "door";
export interface Spot {
  readonly id: SpotId;
  /** The furniture's middle, and which way its front faces. */
  readonly x: number; readonly z: number; readonly facing: number;
  /** Footprint along and away from its front. */
  readonly w: number; readonly d: number;
  /** Where goods rest on it. */
  readonly top: number;
}
const spot = (id: SpotId, x: number, z: number, facing: number, w: number, d: number, top = 0.9): Spot => ({ id, x: CX + x, z: CZ + z, facing, w, d, top });
const N = 0, E = Math.PI / 2, S = Math.PI, W = -Math.PI / 2;
export const SPOTS: readonly Spot[] = [
  spot("table", 0.9, -3.35, N, 1.7, 0.8),
  spot("lab", -2.3, -3.35, N, 1.7, 0.8),
  spot("oven", -4.45, -0.9, E, 1.2, 0.85, 1.02),
  spot("press", -4.15, 2.1, E, 1.3, 1.1, 0.92),
  spot("bench", -0.7, 3.4, S, 2.1, 0.8),
  spot("shelf", 2.5, 3.65, S, 1.7, 0.5),
  spot("board", 3.6, -3.92, N, 1.5, 0.1),
  spot("mat", 3.9, -1.2, W, 1.6, 1.5, 0.13),
  spot("door", 4.95, 2.1, W, 1, 0.1),
];
export const spotOf = (id: SpotId) => SPOTS.find((s) => s.id === id)!;
/** Where the player stands to use a spot, facing it. */
export function standAt(s: Spot, gap = 0.42) {
  const out = s.d / 2 + gap;
  return { x: s.x + Math.sin(s.facing) * out, z: s.z + Math.cos(s.facing) * out, heading: s.facing + Math.PI };
}
/** A point in a spot's own frame (x along it, z out of its front) in the room. */
export function local(s: Spot, x: number, y: number, z: number, out = new THREE.Vector3()) {
  const c = Math.cos(s.facing), n = Math.sin(s.facing);
  return out.set(s.x + x * c + z * n, y, s.z - x * n + z * c);
}
const footprint = (s: Spot): Rect => {
  const turned = Math.abs(Math.sin(s.facing)) > 0.5, w = turned ? s.d : s.w, d = turned ? s.w : s.d;
  return { id: `workshop-${s.id}`, x0: s.x - w / 2, x1: s.x + w / 2, z0: s.z - d / 2, z1: s.z + d / 2 };
};
/** Solid furniture for the stations owned so far. */
export function roomSolids(w: Workshop): Solids {
  const solid = SPOTS.filter((s) => ["bench", "shelf"].includes(s.id) || (s.id in w.stations));
  return { rects: solid.map(footprint), segments: [], circles: [], bounds: { x0: ROOM.x0, x1: ROOM.x1, z0: ROOM.z0, z1: ROOM.z1 } };
}

// ------------------------------------------------------------ furniture, front along +z
const STEEL = 0x9aa1ab, DARK = 0x2b2f37, WOOD = 0x8f6a43;
function legs(k: Kit, w: number, d: number, h: number, color: number, finish: "metal" | "matte" = "metal") {
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.05, h, 0.05, color, [x * (w / 2 - 0.05), h / 2, z * (d / 2 - 0.05)], finish);
}
const jar = (k: Kit, x: number, y: number, z: number, color: number, r = 0.05, h = 0.14) =>
  k.tube(r, h, color, [x, y + h / 2, z], "gloss").tube(r * 0.9, 0.025, DARK, [x, y + h + 0.012, z]);

const FURNITURE: Record<ProcessStation | "bench" | "shelf", (tier: number) => { mesh: THREE.Group; moving?: THREE.Object3D }> = {
  table: (tier) => {
    const k = new Kit();
    legs(k, 1.7, 0.8, 0.86, STEEL);
    k.box(1.7, 0.045, 0.8, tier > 1 ? 0xc4cad2 : 0x8d939c, [0, 0.878, 0], "metal").box(1.6, 0.03, 0.7, 0x747b85, [0, 0.28, 0], "metal");
    k.box(1.7, 0.16, 0.02, STEEL, [0, 0.98, -0.39], "metal");
    k.turned([[0.0, 0.0], [0.1, 0.0], [0.17, 0.05], [0.215, 0.13], [0.225, 0.17], [0.21, 0.17], [0.16, 0.06], [0, 0.03]], 0xc9ced6, [0.48, 0.9, 0.02], "metal");
    jar(k, -0.72, 0.9, -0.25, 0xe88bb6); jar(k, -0.58, 0.9, -0.27, 0xd7dbe2); jar(k, -0.71, 0.9, -0.1, 0xb03a72, 0.04, 0.1);
    k.box(0.36, 0.26, 0.3, 0x6d5136, [-0.45, 0.43, 0]).tube(0.13, 0.3, 0x3f6f9c, [0.35, 0.44, 0]);
    if (tier > 1) k.box(0.13, 0.5, 0.15, tier > 2 ? 0xb4262d : 0x46515e, [0.48, 1.14, -0.27], "gloss").box(0.14, 0.12, 0.36, tier > 2 ? 0xb4262d : 0x46515e, [0.48, 1.36, -0.1], "gloss");
    const moving = new Kit().tube(0.012, 0.36, 0xd9b27a, [0.09, 0.16, 0], "matte", 0.012, [0, 0, -0.35]).box(0.05, 0.09, 0.012, 0xd9b27a, [0.025, 0, 0]).build();
    moving.position.set(0.48, 0.99, 0.02);
    return { mesh: k.build(), moving };
  },
  lab: (tier) => {
    const k = new Kit();
    k.box(1.7, 0.05, 0.8, 0x23262c, [0, 0.875, 0], "gloss").box(1.62, 0.82, 0.68, tier > 1 ? 0xdfe5ea : 0xa9b5b2, [0, 0.43, -0.03]);
    for (const x of [-0.54, 0, 0.54]) k.box(0.5, 0.7, 0.02, 0xc3cdca, [x, 0.45, 0.32]).box(0.14, 0.018, 0.02, STEEL, [x, 0.7, 0.34], "metal");
    k.box(1.7, 0.03, 0.2, 0x8a9490, [0, 1.42, -0.29]).box(0.03, 0.55, 0.2, 0x8a9490, [-0.83, 1.15, -0.29]).box(0.03, 0.55, 0.2, 0x8a9490, [0.83, 1.15, -0.29]);
    [0x6bd3bd, 0xe0b04a, 0x7c8bff, 0xd96c8a, 0x6bd3bd].forEach((c, i) => jar(k, -0.66 + i * 0.33, 1.435, -0.29, c, 0.045, 0.12));
    k.turned([[0, 0], [0.13, 0], [0.135, 0.03], [0.05, 0.17], [0.045, 0.26], [0.055, 0.27]], 0x7fd9c8, [0.42, 0.9, 0.02], "gloss");
    k.turned([[0, 0], [0.06, 0.01], [0.085, 0.07], [0.055, 0.13], [0.025, 0.16], [0.025, 0.24]], 0xe3c46e, [0.68, 0.9, -0.1], "gloss");
    k.box(0.3, 0.2, 0.28, tier > 2 ? 0xf2f4f6 : 0x59636b, [-0.62, 1, -0.14], "gloss").box(0.16, 0.05, 0.01, 0x55e0a0, [-0.62, 1.03, 0.006]);
    const moving = new Kit().tube(0.008, 0.34, 0xdfeaf0, [0, 0.17, 0], "gloss", 0.008, [0, 0, -0.18]).build();
    moving.position.set(0.42, 0.98, 0.02);
    return { mesh: k.build(), moving };
  },
  oven: (tier) => {
    const k = new Kit(), body = tier > 2 ? 0xd4d9de : tier > 1 ? 0x9ca4ac : 0x767d82;
    k.box(1.2, 0.72, 0.85, body, [0, 0.46, 0], "metal").box(1.2, 0.42, 0.85, body, [0, 1.75, 0], "metal");
    k.box(0.12, 0.74, 0.85, body, [-0.54, 1.18, 0], "metal").box(0.12, 0.74, 0.85, body, [0.54, 1.18, 0], "metal").box(1, 0.74, 0.05, 0x34302c, [0, 1.18, -0.39]);
    k.box(0.96, 0.02, 0.7, 0x5b5f66, [0, 0.95, 0], "metal").box(1.1, 0.06, 0.03, DARK, [0, 0.7, 0.43]);
    for (const x of [-0.4, -0.22, -0.04]) k.tube(0.035, 0.03, DARK, [x, 1.75, 0.44], "gloss", 0.035, [Math.PI / 2, 0, 0]);
    k.box(0.26, 0.1, 0.012, 0x14251c, [0.32, 1.75, 0.43], "gloss").tube(0.13, 1.6, STEEL, [0.25, 2.75, -0.2], "metal");
    for (const x of [-1, 1]) k.tube(0.05, 0.1, DARK, [x * 0.5, 0.05, 0.3]).tube(0.05, 0.1, DARK, [x * 0.5, 0.05, -0.3]);
    return { mesh: k.build() };
  },
  press: (tier) => {
    const k = new Kit(), frame = tier > 2 ? 0x2368a2 : tier > 1 ? 0x3d7a55 : 0x596069;
    k.tube(0.08, 0.86, frame, [0, 0.43, -0.12], "metal").box(1, 0.06, 0.1, DARK, [0, 0.03, -0.12]).box(0.1, 0.06, 1, DARK, [0, 0.03, -0.12]);
    k.box(0.44, 0.035, 0.54, WOOD, [0, 0.9, 0.24]).box(0.06, 0.05, 0.4, frame, [0, 0.86, 0.05], "metal");
    k.tube(0.13, 0.05, frame, [0, 0.98, -0.2], "metal");
    k.box(0.4, 0.5, 0.36, 0x4b4f57, [-0.62, 0.25, -0.3]);
    // A stool at the side for the crate and the finished shirts.
    k.box(0.52, 0.04, 0.42, WOOD, [0.72, 0.6, 0.1]);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.04, 0.58, 0.04, 0x6d5136, [0.72 + x * 0.21, 0.29, 0.1 + z * 0.16]);
    [0xc8372d, 0xf0c24b, 0x2d6fc4].forEach((c, i) => jar(k, -0.74 + i * 0.12, 0.5, -0.28, c, 0.05, 0.13));
    // The arm with its screen, hinged at the back; its nose comes down onto the shirt.
    const arm = new Kit().box(0.07, 0.04, 0.42, frame, [0, 0.02, 0.2], "metal");
    for (const s of [-1, 1]) arm.box(0.03, 0.03, 0.52, 0xd8c08c, [s * 0.21, 0, 0.6]).box(0.45, 0.03, 0.03, 0xd8c08c, [0, 0, 0.6 + s * 0.25]);
    arm.box(0.4, 0.004, 0.48, 0x3c4b57, [0, -0.006, 0.6], "gloss").box(0.16, 0.05, 0.02, 0xc8372d, [0, 0.03, 0.88]);
    const moving = arm.build();
    moving.position.set(0, 0.97, -0.34);
    moving.rotation.x = -0.6;
    return { mesh: k.build(), moving };
  },
  bench: () => {
    const k = new Kit();
    legs(k, 2.1, 0.8, 0.85, WOOD, "matte");
    k.box(2.1, 0.06, 0.8, 0xa67c4e, [0, 0.87, 0]).box(1.9, 0.03, 0.6, 0x7d5b37, [0, 0.25, 0]);
    k.box(0.56, 0.008, 0.42, 0x2f6e58, [0.42, 0.904, 0.06]);
    k.tube(0.09, 0.32, 0xe8eaee, [-0.82, 1.02, -0.22], "matte", 0.09, [0, 0, Math.PI / 2]).box(0.36, 0.04, 0.12, DARK, [-0.82, 0.92, -0.22]);
    k.box(0.24, 0.05, 0.2, 0x3a3f49, [-0.28, 0.925, -0.2], "gloss").box(0.2, 0.012, 0.17, 0xc9ced6, [-0.28, 0.957, -0.2], "metal");
    k.box(0.34, 0.07, 0.09, 0x2368a2, [0.42, 0.94, -0.22], "gloss").tube(0.055, 0.05, 0xc9a25a, [0.85, 0.925, -0.2]);
    k.box(0.5, 0.3, 0.4, 0xb08a5c, [-0.6, 0.42, 0]).box(0.44, 0.26, 0.36, 0xa57f52, [0, 0.4, 0]);
    // The sealer's bar comes down on each bag.
    const moving = new Kit().box(0.34, 0.03, 0.05, 0xd8dde3, [0, 0, 0], "metal").box(0.03, 0.03, 0.16, DARK, [0.12, 0.01, 0.09]).build();
    moving.position.set(0.42, 1.04, -0.2);
    return { mesh: k.build(), moving };
  },
  shelf: () => {
    const k = new Kit();
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(0.04, 1.9, 0.04, 0x4a5058, [x * 0.82, 0.95, z * 0.21], "metal");
    for (const y of [0.35, 0.85, 1.35, 1.85]) k.box(1.7, 0.03, 0.48, 0x868d96, [0, y, 0], "metal");
    return { mesh: k.build() };
  },
};
const SHELF_LEVELS = [0.865, 1.365, 0.365], PER_LEVEL = 20;

export class WorkshopRoom {
  readonly scene = new THREE.Scene();
  /** Each station's moving part, for the hands-on work. */
  readonly moving = new Map<SpotId, THREE.Object3D>();
  private furniture = new THREE.Group();
  private goods = new THREE.Group();
  private stock = new THREE.Group();
  /** Things fixed to a wall, hidden with it when the camera is on the wall's far side. */
  private onWall: { group: THREE.Group; hidden: (eye: THREE.Vector3) => boolean }[] = [];
  private built = "";
  private stocked = "";
  private packs = new Map<MerchandiseId, THREE.Group>();
  private glow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private lamp: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;

  constructor(environment: THREE.Texture | null, attach: (root: THREE.Object3D) => Promise<void>) {
    const { scene } = this;
    scene.background = new THREE.Color(0x0b0c10);
    scene.environment = environment;
    scene.environmentIntensity = 0.32;
    scene.add(new THREE.HemisphereLight(0xdfe6f2, 0x5b4a3a, 0.75));
    const key = new THREE.DirectionalLight(0xfff0d8, 1.9);
    key.position.set(CX + 2.5, 7, CZ + 3.2);
    key.target.position.set(CX - 0.4, 0, CZ - 0.6);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -6, near: 1, far: 14 });
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.03;
    const fill = new THREE.PointLight(0x9fd0ff, 5, 9, 2);
    fill.position.set(CX - 3, 2.6, CZ);
    scene.add(key, key.target, fill, this.furniture, this.goods, this.stock, this.output);

    const shell = new THREE.Group();
    const surface = (map: string, normal: string | null, color: number, roughness: number) => {
      const m = new THREE.MeshStandardMaterial({ color, roughness });
      m.userData.shared = { map, ...(normal ? { normalMap: normal, normalScale: 0.8 } : {}) };
      return m;
    };
    const plane = (w: number, h: number, mat: THREE.Material, x: number, y: number, z: number, ry: number, tile: number, rx = 0) => {
      const g = new THREE.PlaneGeometry(w, h), uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / tile, (uv.getY(i) * h) / tile);
      const m = new THREE.Mesh(g, mat);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, 0);
      m.receiveShadow = true;
      shell.add(m);
      return m;
    };
    const { x0, x1, z0, z1, h } = ROOM, L = x1 - x0, D = z1 - z0;
    const brick = surface("south_brick_albedo", "south_brick_normal", 0xcfc6bb, 0.92);
    plane(L, D, surface("concrete_albedo", "concrete_normal", 0xb9c0c8, 0.78), CX, 0, CZ, 0, 1.6, -Math.PI / 2);
    plane(L, h, brick, CX, h / 2, z0, 0, 2.4);
    plane(L, h, brick, CX, h / 2, z1, Math.PI, 2.4);
    plane(D, h, brick, x0, h / 2, CZ, Math.PI / 2, 2.4);
    plane(D, h, brick, x1, h / 2, CZ, -Math.PI / 2, 2.4);

    // Fixed dressing. Anything on a wall sits flat against it, so it doesn't float when that wall is hidden.
    const k = new Kit();
    const { x0: west, x1: east, z0: north, z1: south } = ROOM;
    for (const [x, z, w, d, hidden] of [
      [CX, z0 + 0.02, L, 0.04, (e: THREE.Vector3) => e.z < north],
      [CX, z1 - 0.02, L, 0.04, (e: THREE.Vector3) => e.z > south],
      [x0 + 0.02, CZ, 0.04, D, (e: THREE.Vector3) => e.x < west],
      [x1 - 0.02, CZ, 0.04, D, (e: THREE.Vector3) => e.x > east],
    ] as const) {
      const group = new Kit().box(w, 0.14, d, 0x3a4048, [x, 0.07, z]).build();
      this.onWall.push({ group, hidden });
      shell.add(group);
    }
    k.tube(0.035, L, 0x6f767f, [CX, 3.12, z0 + 0.08], "metal", 0.035, [0, 0, Math.PI / 2]);
    k.tube(0.035, 3.1, 0x6f767f, [x0 + 0.08, 1.55, z0 + 0.1], "metal").box(0.34, 0.46, 0.12, 0x596069, [CX - 0.75, 1.75, z0 + 0.07], "metal");
    // The pallet the crates land on.
    const mat = spotOf("mat");
    for (let i = 0; i < 6; i++) k.box(1.5, 0.022, 0.2, 0xa9824f, [mat.x, 0.115, mat.z - 0.62 + i * 0.25]);
    for (const dx of [-0.65, 0, 0.65]) k.box(0.09, 0.1, 1.45, 0x86643b, [mat.x + dx, 0.052, mat.z]);
    // Corners that make it a place somebody works.
    k.box(0.55, 0.42, 0.45, 0xb08a5c, [x0 + 0.42, 0.21, z0 + 0.5]).box(0.46, 0.34, 0.4, 0xa57f52, [x0 + 0.4, 0.59, z0 + 0.48], "matte", [0, 0.2, 0]);
    k.tube(0.16, 0.34, 0xc8552d, [CX + 4.55, 0.17, z1 - 0.45], "gloss", 0.19).tube(0.014, 1.3, 0xd9b27a, [CX + 4.6, 0.78, z1 - 0.32], "matte", 0.014, [0.12, 0, 0.05]);
    k.box(0.5, 0.05, 0.4, 0x2b2f37, [CX + 1, 0.62, z1 - 0.35]).tube(0.02, 0.6, STEEL, [CX + 1, 0.3, z1 - 0.35], "metal").box(0.4, 0.04, 0.4, DARK, [CX + 1, 0.02, z1 - 0.35]);
    shell.add(k.build());

    // Doors: the roll-up behind the pallet and the way out.
    const rollup = plane(2.2, 2.5, surface("south_rollup", null, 0xaab2ba, 0.6), x1 - 0.03, 1.25, mat.z, -Math.PI / 2, 1);
    { const uv = rollup.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 2.2, uv.getY(i) / 2.5); }
    const way = spotOf("door"), trim = new Kit();
    trim.box(0.05, 2.2, 1.06, 0x3a4048, [x1 - 0.03, 1.1, way.z]).box(0.05, 2.06, 0.92, 0x5d7285, [x1 - 0.05, 1.03, way.z], "metal").box(0.05, 0.04, 0.14, 0xc9ced6, [x1 - 0.1, 1.02, way.z + 0.34], "metal");
    for (const z of [-1, 1]) trim.box(0.07, 2.6, 0.09, 0x3a4048, [x1 - 0.04, 1.3, mat.z + z * 1.14]);
    trim.box(0.24, 0.24, 2.4, 0x6f767f, [x1 - 0.13, 2.68, mat.z], "metal");
    const sign = (into: THREE.Object3D, w: number, hgt: number, tex: THREE.Texture, x: number, y: number, z: number, ry: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hgt), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8 }));
      m.position.set(x, y, z); m.rotation.y = ry;
      into.add(m);
    };
    const eastWall = this.onWall[3].group, northWall = this.onWall[0].group;
    eastWall.add(trim.build());
    sign(eastWall, 0.62, 0.2, signTexture([{ text: "EXIT", size: 46, color: "#eafff0" }], 192, 62, "#1f7a4c"), x1 - 0.02, 2.36, way.z, -Math.PI / 2);
    // The supply board: a clipboard wall with the phone you order on.
    const board = spotOf("board"), cork = new Kit();
    cork.box(1.5, 0.95, 0.04, 0x6b4c2c, [board.x, 1.55, z0 + 0.03]).box(1.4, 0.85, 0.02, 0xb98f5c, [board.x, 1.55, z0 + 0.05]);
    [[-0.5, 0.2, 0xf2efe6], [-0.18, 0.14, 0xfde58a], [-0.48, -0.2, 0xcfe3f2], [-0.12, -0.18, 0xf2efe6]].forEach(([x, y, c], i) => cork.box(0.24, 0.3, 0.006, c, [board.x + x, 1.55 + y, z0 + 0.064], "matte", [0, 0, (i - 1.5) * 0.04]));
    cork.box(0.2, 0.34, 0.09, 0xb4262d, [board.x + 0.42, 1.55, z0 + 0.1], "gloss").box(0.07, 0.3, 0.06, 0x8d1c22, [board.x + 0.42, 1.56, z0 + 0.17], "gloss");
    northWall.add(cork.build());
    sign(northWall, 1.1, 0.24, signTexture([{ text: "SUPPLIES", size: 48, color: "#f6e7b8" }], 256, 58, "#22252c"), board.x, 2.2, z0 + 0.03, 0);
    // Tube lights, bright enough to read as the light source.
    const tube = new THREE.MeshBasicMaterial({ color: 0xfff6e2 });
    for (const x of [-2.6, 1.6]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.05, 0.1), tube);
      m.position.set(CX + x, 3.2, CZ - 1.6);
      shell.add(m);
    }
    scene.add(shell);
    void attach(shell).catch((e) => console.error("workshop surfaces", e));

    // The oven's window and its light: amber while it cooks, green when it's done, red when it's burning.
    const oven = spotOf("oven");
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(0.96, 0.72), new THREE.MeshBasicMaterial({ color: 0xff8a2d, transparent: true, opacity: 0, depthWrite: false }));
    this.glow.position.copy(local(oven, 0, 1.18, 0.41));
    this.glow.rotation.y = oven.facing;
    this.lamp = new THREE.Mesh(new THREE.CircleGeometry(0.035, 14), new THREE.MeshBasicMaterial({ color: 0x30343b }));
    this.lamp.position.copy(local(oven, 0.32, 1.86, 0.435));
    this.lamp.rotation.y = oven.facing;
  }

  /** Put the owned stations in, and tape outlines where the others would go. */
  furnish(w: Workshop) {
    const key = JSON.stringify(w.stations);
    if (key === this.built) return;
    this.built = key;
    this.furniture.traverse((o) => { if (o !== this.glow && o !== this.lamp) (o as THREE.Mesh).geometry?.dispose(); });
    this.furniture.clear();
    this.moving.clear();
    for (const s of SPOTS) {
      if (!(s.id in FURNITURE)) continue;
      const id = s.id as keyof typeof FURNITURE, tier = id === "bench" || id === "shelf" ? 1 : (w.stations[id] ?? 0);
      const group = new THREE.Group();
      group.position.set(s.x, 0, s.z);
      group.rotation.y = s.facing;
      if (tier) {
        const { mesh, moving } = FURNITURE[id](tier);
        group.add(mesh);
        if (moving) { group.add(moving); this.moving.set(id, moving); }
      } else {
        const tape = new Kit();
        for (const z of [-1, 1]) tape.box(s.w, 0.004, 0.05, 0xd8b93a, [0, 0.003, (z * s.d) / 2]);
        for (const x of [-1, 1]) tape.box(0.05, 0.004, s.d, 0xd8b93a, [(x * s.w) / 2, 0.003, 0]);
        group.add(tape.build());
      }
      this.furniture.add(group);
    }
    if (w.stations.oven) this.furniture.add(this.glow, this.lamp);
  }

  private meshOf(b: WorkshopBatch) {
    return b.scores.length ? trayMesh(b.product) : crateMesh(b.product);
  }
  boxOf = (b: WorkshopBatch) => (b.scores.length ? TRAY : CRATE);
  /** Lay out everything that isn't in the player's hands. `waiting`: crates still on the way. */
  stockUp(w: Workshop, waiting: ReadonlySet<string>): WorkshopBatch | null {
    const key = JSON.stringify([w.batches.map((b) => [b.id, b.place, b.scores.length, waiting.has(b.id)]), w.shelf.map((p) => [p.id, p.units])]);
    const held = w.batches.find((b) => b.place === "hands") ?? null;
    if (key === this.stocked) return held;
    this.stocked = key;
    this.goods.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.goods.clear();
    let onMat = 0;
    for (const b of w.batches) {
      if (b.place === "hands" || waiting.has(b.id)) continue;
      const mesh = this.meshOf(b), box = this.boxOf(b), s = spotOf(b.place);
      const [x, z] = b.place === "mat" ? [[-0.38, 0.38][onMat % 2], [-0.32, 0.32][Math.floor(onMat++ / 2) % 2]] : b.place === "press" ? [0.72, 0.1] : b.place === "bench" ? [-0.32, 0.18] : [b.place === "oven" ? 0 : -0.12, 0.08];
      mesh.position.copy(local(s, x, (b.place === "press" ? 0.62 : s.top) + box.h / 2, z));
      mesh.rotation.y = s.facing;
      this.goods.add(mesh);
    }
    this.stock.clear();
    const shelf = spotOf("shelf"), at = new Map<MerchandiseId, THREE.Matrix4[]>();
    let i = 0;
    for (const p of w.shelf) for (let n = 0; n < p.units && i < PER_LEVEL * SHELF_LEVELS.length; n++, i++) {
      const col = i % 10, row = Math.floor((i % PER_LEVEL) / 10);
      const m = new THREE.Matrix4().makeRotationY(shelf.facing + (p.product === "knockoffs" ? Math.PI / 2 : 0));
      m.setPosition(local(shelf, -0.7 + col * 0.156, SHELF_LEVELS[Math.floor(i / PER_LEVEL)], 0.1 - row * 0.2));
      (at.get(p.product) ?? at.set(p.product, []).get(p.product)!).push(m);
    }
    for (const [product, places] of at) {
      let unit = this.packs.get(product);
      if (!unit) this.packs.set(product, (unit = packMesh(product)));
      for (const part of unit.children as THREE.Mesh[]) {
        const all = new THREE.InstancedMesh(part.geometry, part.material, places.length);
        places.forEach((m, n) => all.setMatrixAt(n, m));
        all.frustumCulled = false;
        this.stock.add(all);
      }
    }
    return held;
  }
  /** What the player's hands are turning out right now: the mix in the bowl, the shirt on the press, sealed bags. */
  private output = new THREE.Group();
  private outputKey = "";
  showWork(on: { spot: Spot; batch: WorkshopBatch; made: number } | null) {
    const key = on ? `${on.spot.id}:${on.batch.id}:${on.made}` : "";
    if (key === this.outputKey) return;
    this.outputKey = key;
    this.output.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.output.clear();
    if (!on) return;
    const { spot: s, batch: b, made } = on;
    const put = (o: THREE.Object3D, x: number, y: number, z: number) => { o.position.copy(local(s, x, y, z)); o.rotation.y = s.facing; this.output.add(o); };
    if (s.id === "table") put(mixMesh(b.product), 0.48, 0.99, 0.02);
    else if (s.id === "press") put(shirtMesh(made > 0), 0, 0.92, 0.24);
    else if (s.id === "bench") for (let i = 0; i < made; i++) put(packMesh(b.product), 0.24 + (i % 4) * 0.125, 0.91, -0.04 + Math.floor(i / 4) * 0.11);
  }
  heldMesh = (b: WorkshopBatch) => this.meshOf(b);

  /** Call every frame, after the camera has moved. */
  hideNearWall(eye: THREE.Vector3) {
    for (const w of this.onWall) w.group.visible = !w.hidden(eye);
  }

  /** `bake`: null when the oven is off. */
  showOven(bake: { done: boolean; score: number } | null, time: number) {
    const burning = bake && bake.score < 1;
    this.glow.material.opacity = bake ? 0.42 + Math.sin(time * 5) * 0.05 : 0;
    this.glow.material.color.set(burning ? 0xff3a1a : 0xff9a3d);
    this.lamp.material.color.set(!bake ? 0x30343b : burning ? (time % 0.5 < 0.25 ? 0xff2a1a : 0x401410) : bake.done ? 0x35e07a : 0xffb02e);
  }
  dispose() {
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.MeshStandardMaterial | undefined;
      if (mat?.map instanceof THREE.CanvasTexture) mat.map.dispose();
    });
    this.scene.clear();
  }
}
