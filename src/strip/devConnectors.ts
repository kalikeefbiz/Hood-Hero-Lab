// Temporary connector roads across Downtown's reserved footprint (cityGeography.ts DEV_CONNECTORS).
// Development infrastructure, not Downtown: plain asphalt and sidewalks with construction barriers
// along the reserve's edge, built from a few shared materials and two instanced meshes. Everything
// here is tagged `userData.devInfrastructure` and goes when Downtown is built; no location, anchor or
// asset id points at it.
import * as THREE from "three";
import { DEV_CONNECTORS, CONNECTOR_LAMPS, DISTRICT_FRAMES, ROAD_WIDTH, SIDEWALK, RESERVOIR_ASPHALT_END, RIO_ASPHALT_START } from "./cityGeography";
import { EAST_GRID } from "./eastsideMap";
import { STREETS } from "./layout";

/**
 * Levels, matched to the Reservoir's streets at the x 22 join (art/reservoir: sidewalk top at 0,
 * road surface 0.15 below it). Downtown has no ground plane, so nothing fights the lowered road.
 */
const KERB = 0.15;
export const CONNECTOR_SIDEWALK_TOP = 0;
export const CONNECTOR_ROAD_TOP = CONNECTOR_SIDEWALK_TOP - KERB;
/** Spacing of the barriers along the corridor edges. */
const BARRIER_STEP = 2.6;

export function buildDevConnectors(): THREE.Group {
  const g = new THREE.Group();
  g.name = "dev-connectors";
  g.userData.devInfrastructure = true;
  const asphalt = new THREE.MeshStandardMaterial({ color: 0x3b3c3f, roughness: 0.95 });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x8f8c85, roughness: 0.9 });
  const paint = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.8 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xe0601c, roughness: 0.6 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf0ede6, roughness: 0.6 });
  const dt = DISTRICT_FRAMES.downtown.bounds;

  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  const barriers: { x: number; z: number; rotY: number }[] = [];
  for (const c of DEV_CONNECTORS) {
    const len = c.x1 - c.x0, cx = (c.x0 + c.x1) / 2;
    // Road (sits a hair above the land so it never fights it), and a dashed lane line.
    box(len, 0.02, ROAD_WIDTH, asphalt, cx, CONNECTOR_ROAD_TOP - 0.01, c.zn + ROAD_WIDTH / 2);
    for (let x = c.x0 + 2; x < c.x1 - 2; x += 6) box(3, 0.01, 0.15, paint, x + 1.5, CONNECTOR_ROAD_TOP + 0.005, c.zn + ROAD_WIDTH / 2);
    // Sidewalks, kerb-high, from the end of the Reservoir's to the start of Rio Gabriel's.
    for (const z of [c.zn - SIDEWALK / 2, c.zn + ROAD_WIDTH + SIDEWALK / 2]) box(len, KERB, SIDEWALK, concrete, cx, CONNECTOR_SIDEWALK_TOP - KERB / 2, z);
    // Barriers along the reserve's edge on both sides, inside Downtown only.
    for (let x = dt.x0 + 1; x < dt.x1 - 1; x += BARRIER_STEP)
      for (const z of [c.corridor.z0 + 0.35, c.corridor.z1 - 0.35]) barriers.push({ x, z, rotY: 0 });
  }
  // Dead ends: Reservoir streets without a connector end at the reserve; so do Rio Gabriel's.
  const connected = (name: string) => DEV_CONNECTORS.some((c) => c.west === name || c.east === name);
  const closeOff = (x: number, zn: number) => {
    for (let z = zn - SIDEWALK + 0.6; z < zn + ROAD_WIDTH + SIDEWALK; z += 1.3) barriers.push({ x, z, rotY: Math.PI / 2 });
  };
  for (const s of STREETS.slice(0, 5)) if (!connected(s.name)) closeOff(dt.x0 + 0.4, s.z - ROAD_WIDTH / 2);
  for (const e of EAST_GRID) if (!connected(e.street)) closeOff(dt.x1 - 0.4, e.zn);

  // Street lamps: a post on the south sidewalk, an arm out over the road, a lit head (the material
  // name "Lamp_Lens" is what city.ts brightens at night). Three instanced meshes, three draw calls.
  const steel = new THREE.MeshStandardMaterial({ color: 0x5d6166, roughness: 0.55, metalness: 0.6 });
  const lens = new THREE.MeshStandardMaterial({ name: "Lamp_Lens", color: 0xfff1d6, emissive: 0xffc27a, emissiveIntensity: 2.5 });
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.07, 0.1, 6.3, 8), steel, CONNECTOR_LAMPS.length);
  const arm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.08, 0.08, 1.9), steel, CONNECTOR_LAMPS.length);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(0.34, 0.12, 0.6), lens, CONNECTOR_LAMPS.length);
  const lm = new THREE.Matrix4();
  CONNECTOR_LAMPS.forEach(([x, y, z], i) => {
    const pz = z + 1.6; // post on the south sidewalk, 0.4 m in from the kerb
    post.setMatrixAt(i, lm.makeTranslation(x, CONNECTOR_SIDEWALK_TOP + 3.15, pz));
    arm.setMatrixAt(i, lm.makeTranslation(x, y + 0.2, z + 0.75));
    head.setMatrixAt(i, lm.makeTranslation(x, y + 0.1, z));
  });
  post.castShadow = true;
  for (const im of [post, arm, head]) g.add(im);

  // Water-filled barrier: orange body, white band. Two instanced meshes, two draw calls.
  const body = new THREE.InstancedMesh(new THREE.BoxGeometry(1.2, 0.8, 0.45), orange, barriers.length);
  const band = new THREE.InstancedMesh(new THREE.BoxGeometry(1.22, 0.16, 0.47), white, barriers.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  barriers.forEach((b, i) => {
    q.setFromAxisAngle(up, b.rotY);
    body.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, CONNECTOR_SIDEWALK_TOP + 0.4, b.z), q, one));
    band.setMatrixAt(i, m.compose(new THREE.Vector3(b.x, CONNECTOR_SIDEWALK_TOP + 0.58, b.z), q, one));
  });
  for (const im of [body, band]) { im.receiveShadow = true; im.castShadow = false; g.add(im); }
  g.userData.extent = { x0: RESERVOIR_ASPHALT_END, x1: RIO_ASPHALT_START, barriers: barriers.length, lamps: CONNECTOR_LAMPS.length };
  g.userData.lampLens = lens;
  return g;
}
