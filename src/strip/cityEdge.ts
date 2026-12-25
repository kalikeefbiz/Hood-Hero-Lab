// What lies past the edges of the walkable city (Claude): the streets, small houses and trees that
// make the neighborhoods look like they carry on, where the ground used to stop at bare sky.
// Scenery only. Nobody can get there (cityMap.ts `edge-*`), nothing in the game points at it, and it
// never comes closer than the last real row of lots.
//
// It is built here from a few numbers instead of being downloaded: no file, about 60 triangles a
// house, four draw calls for each stretch in view. The nearest houses stand 10 m or more past where a
// player can walk, and the fog takes over from there.
import * as THREE from "three";
import { SeededRng } from "../sim/rng";

/** A straight background road: along x or z, its middle, and where it starts and ends. */
interface EdgeRoad { along: "x" | "z"; at: number; from: number; to: number; /** Brick walk-ups instead of houses. */ tall?: boolean }
const roads = (along: "x" | "z", ats: readonly number[], from: number, to: number, tall = false): EdgeRoad[] => ats.map((at) => ({ along, at, from, to, tall }));
/** Streets with houses down both sides. */
export const EDGE_STREETS: readonly EdgeRoad[] = [
  ...roads("z", [-107.6, -146], -132, 380),   // west
  ...roads("z", [336, 374.4], -132, 380),     // east
  ...roads("x", [403.6, 442], -190, 420),     // south
  // Round the Nawf
  ...roads("z", [-107.6, -146], -380, -132, true),
  ...roads("z", [336, 374.4], -380, -132, true),
  ...roads("x", [-407, -447], -190, 420, true),
];
/** The city's own streets carried on past the edge, on the same lines. */
export const EDGE_CROSSINGS: readonly EdgeRoad[] = [
  ...roads("x", [-87.3, -35.9, 52.7, 96.7, 154.7, 202.7, 250.7, 298.7, 346.7], -190, -82),
  ...roads("x", [-87.3, -35.9, 8, 52.7, 96.7, 154.7, 202.7, 250.7, 298.7, 346.7], 306, 420),
  ...roads("z", [-59.1, 10.3, 199.7, 260.7, 293.7], 378, 480),
  ...roads("x", [-344, -300, -252, -210, -162], -190, -82),
  ...roads("x", [-344, -300, -252, -210, -162], 310, 420),
  ...roads("z", [-40, 10.3, 60, 106, 152, 204, 260], -480, -378),
];
/** Lengths of city drawn and culled as one: [x0, x1, z0, z1]. Together they are also the ground under it all. */
const STRETCHES: readonly (readonly [number, number, number, number])[] = [
  [-200, -82, -140, 0], [-200, -82, 0, 130], [-200, -82, 130, 260], [-200, -82, 260, 378],
  [306, 430, -140, 0], [306, 430, 0, 130], [306, 430, 130, 260], [306, 430, 260, 378],
  [-200, -82, -378, -260], [-200, -82, -260, -140], [310, 430, -378, -260], [310, 430, -260, -140],
  [-200, -40, -480, -378], [-40, 115, -480, -378], [115, 270, -480, -378], [270, 430, -480, -378],
  [-200, -40, 378, 480], [-40, 115, 378, 480], [115, 270, 378, 480], [270, 430, 378, 480],
];
const ROAD = 7.4, WALK = 1.8, SPACING = 11.5;
/** A little under the real ground, which it runs beneath at the joins. */
const LEVEL = -0.26;

const SIDING = [0x7d8a94, 0x9a8c74, 0x6f7f6c, 0x8d8f8c, 0xa3998a, 0x59667a, 0x8a6f62, 0x73594c];
const ROOFS = [0x3a302d, 0x4a3029, 0x35373a, 0x54382d];
const BRICKS = [0x81604d, 0x7a4f41, 0x9e785f, 0x685954, 0x8a5a48];
const LEAVES = [0x5b6f3e, 0x4f6638, 0x6c7a45];

/** Collects flat-shaded triangles with a color each. */
class Shape {
  readonly at: number[] = [];
  readonly tint: number[] = [];
  readonly uv: number[] = [];
  private readonly c = new THREE.Color();
  constructor(private readonly tile = 1) {}
  face(points: readonly THREE.Vector3[], color: number, shade = 1) {
    this.c.set(color).multiplyScalar(shade);
    for (let i = 1; i + 1 < points.length; i++)
      for (const p of [points[0], points[i], points[i + 1]]) {
        this.at.push(p.x, p.y, p.z);
        this.tint.push(this.c.r, this.c.g, this.c.b);
        this.uv.push(p.x / this.tile, p.z / this.tile);
      }
  }
  flat(x0: number, x1: number, z0: number, z1: number, y: number, color: number) {
    this.face([[x0, z1], [x1, z1], [x1, z0], [x0, z0]].map(([x, z]) => new THREE.Vector3(x, y, z)), color);
  }
  mesh(material: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.tint, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(this.uv, 2));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, material);
    m.matrixAutoUpdate = false;
    return m;
  }
}

/** Draws in a house's own space: x across the front, z out toward the street, y up. */
const placer = (x: number, z: number, turn: number) => {
  const m = new THREE.Matrix4().makeRotationY(turn).setPosition(x, LEVEL, z);
  return (...p: [number, number, number][]) => p.map((v) => new THREE.Vector3(...v).applyMatrix4(m));
};
type Placer = ReturnType<typeof placer>;

function box(s: Shape, at: Placer, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, color: number, top = true) {
  s.face(at([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]), color);
  s.face(at([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]), color);
  s.face(at([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]), color, 0.94);
  s.face(at([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]), color, 0.94);
  if (top) s.face(at([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]), color);
}

function house(solid: Shape, glass: Shape, at: Placer, pick: () => number) {
  const w = 3.5 + pick() * 0.7, d = 5 + pick() * 1.2, tall = pick() < 0.6;
  const eave = tall ? 5.4 : 3.3, ridge = eave + 2.1 + pick() * 0.7;
  const wall = SIDING[Math.floor(pick() * SIDING.length)], roof = ROOFS[Math.floor(pick() * ROOFS.length)];
  box(solid, at, -w, w, 0, eave, -d, d, wall, false);
  // The gable faces the street.
  solid.face(at([-w, eave, d], [w, eave, d], [0, ridge, d]), wall);
  solid.face(at([w, eave, -d], [-w, eave, -d], [0, ridge, -d]), wall);
  const o = 0.35, drop = (o * (ridge - eave)) / w;
  solid.face(at([-w - o, eave - drop, -d - o], [-w - o, eave - drop, d + o], [0, ridge, d + o], [0, ridge, -d - o]), roof);
  solid.face(at([w + o, eave - drop, d + o], [w + o, eave - drop, -d - o], [0, ridge, -d - o], [0, ridge, d + o]), roof, 0.92);
  // Porch: deck, two posts, roof.
  box(solid, at, -w, w, 0, 0.5, d, d + 2, 0x6e655c);
  for (const x of [-w + 0.2, w - 0.4]) box(solid, at, x, x + 0.2, 0.5, 2.8, d + 1.7, d + 1.9, 0xb5ada0, false);
  solid.face(at([-w - 0.2, 2.7, d + 2.2], [w + 0.2, 2.7, d + 2.2], [w + 0.2, 3.2, d], [-w - 0.2, 3.2, d]), roof);
  box(solid, at, w * 0.35, w * 0.35 + 0.7, eave, ridge + 0.7, -d * 0.3, -d * 0.3 + 0.7, 0x6b4034);
  // Windows and a door. Some homes have a light on, some are boarded.
  const boarded = pick() < 0.18, lit = pick() < 0.45;
  const pane = (p: THREE.Vector3[]) => (boarded ? solid : lit ? glass : solid).face(p, boarded ? 0x8a7350 : lit ? 0xf2c27a : 0x2a323b);
  solid.face(at([-0.5, 0.5, d + 0.03], [0.5, 0.5, d + 0.03], [0.5, 2.5, d + 0.03], [-0.5, 2.5, d + 0.03]), 0x4d3529);
  for (const y of tall ? [1.2, 3.7] : [1.2])
    for (const x of [-w * 0.62, w * 0.62]) {
      pane(at([x - 0.5, y, d + 0.03], [x + 0.5, y, d + 0.03], [x + 0.5, y + 1.3, d + 0.03], [x - 0.5, y + 1.3, d + 0.03]));
      pane(at([x + 0.5, y, -d - 0.03], [x - 0.5, y, -d - 0.03], [x - 0.5, y + 1.3, -d - 0.03], [x + 0.5, y + 1.3, -d - 0.03]));
    }
  for (const s of [-1, 1]) for (const z of [-d * 0.45, d * 0.4]) {
    const x = s * (w + 0.03), y = tall ? 3.7 : 1.2;
    pane(at([x, y, z + 0.5 * s], [x, y, z - 0.5 * s], [x, y + 1.3, z - 0.5 * s], [x, y + 1.3, z + 0.5 * s]));
  }
}

/** A brick walk-up of three to five floors, plain sides, windows front and back. */
function walkUp(solid: Shape, glass: Shape, at: Placer, pick: () => number) {
  const w = 4.6 + pick() * 0.9, d = 5.5 + pick(), floors = 3 + Math.floor(pick() * 3), top = floors * 3.1 + 1;
  box(solid, at, -w, w, 0, top, -d, d, BRICKS[Math.floor(pick() * BRICKS.length)], false);
  box(solid, at, -w - 0.2, w + 0.2, top, top + 0.5, -d - 0.2, d + 0.2, 0x4a4440);
  box(solid, at, w * 0.2, w * 0.2 + 1.8, top + 0.5, top + 2.6, -1, 1, 0x5d4a40);
  solid.face(at([-0.7, 0, d + 0.03], [0.7, 0, d + 0.03], [0.7, 2.6, d + 0.03], [-0.7, 2.6, d + 0.03]), 0x33302e);
  for (let f = 0; f < floors; f++) for (const x of [-w * 0.62, 0, w * 0.62]) {
    if (!f && !x) continue;
    const y = 1.2 + f * 3.1, lit = pick() < 0.3, into = lit ? glass : solid, color = lit ? 0xf2c27a : 0x2a323b;
    into.face(at([x - 0.6, y, d + 0.03], [x + 0.6, y, d + 0.03], [x + 0.6, y + 1.7, d + 0.03], [x - 0.6, y + 1.7, d + 0.03]), color);
    into.face(at([x + 0.6, y, -d - 0.03], [x - 0.6, y, -d - 0.03], [x - 0.6, y + 1.7, -d - 0.03], [x + 0.6, y + 1.7, -d - 0.03]), color);
  }
}

function tree(solid: Shape, x: number, z: number, pick: () => number) {
  const at = placer(x, z, pick() * 6), h = 2.4 + pick() * 1.6, r = 1.5 + pick() * 0.8;
  box(solid, at, -0.16, 0.16, 0, h + 0.8, -0.16, 0.16, 0x4a3d33, false);
  const color = LEAVES[Math.floor(pick() * LEAVES.length)];
  // A crown of a few uneven clumps rather than one ball.
  for (const [dx, dy, dz, size] of [[0, 1.1, 0, 1], [0.9, 0.3, 0.4, 0.8], [-0.8, 0.5, 0.5, 0.72], [0.1, 0.2, -0.9, 0.78]]) {
    const seed = pick() * 9, clump = CLUMP;
    for (let i = 0; i < clump.count; i += 3) {
      const corners = [0, 1, 2].map((k): [number, number, number] => {
        const [a, b, c] = [clump.getX(i + k), clump.getY(i + k), clump.getZ(i + k)];
        // The same corner always moves the same way, so a clump stays closed.
        const reach = r * size * (0.8 + 0.35 * Math.abs(Math.sin(a * 5.1 + b * 7.7 + c * 3.3 + seed)));
        return [dx * r + a * reach, h + (0.5 + dy) * r + b * reach * 0.8, dz * r + c * reach];
      });
      solid.face(at(...corners), color, 0.72 + 0.12 * (corners[0][1] - h) / r);
    }
  }
}
const CLUMP = new THREE.IcosahedronGeometry(1, 0).getAttribute("position");

/** Is a point of a street within `room` of a road that crosses it? */
const atCorner = (s: EdgeRoad, along: number, room: number) =>
  [...EDGE_CROSSINGS, ...EDGE_STREETS].some((c) => c.along !== s.along && s.at > c.from && s.at < c.to && Math.abs(along - c.at) < room);

/** The scenery, ready to add to the scene. `lit` is the material of lamplit windows, brighter at night. */
export function cityEdge() {
  const group = new THREE.Group();
  group.name = "city-edge";
  const material = (name: string, map?: string, rough = 0.95) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough });
    m.name = name;
    if (map) m.userData.shared = { map };
    return m;
  };
  const yard = material("Edge_Yard", "yard_albedo"), road = material("Edge_Road", "asphalt_albedo"), walls = material("Edge_Houses");
  const lit = material("Edge_Windows", undefined, 0.4);
  lit.emissive.set(0xffb765);
  STRETCHES.forEach(([x0, x1, z0, z1], i) => {
    const rng = new SeededRng(71 + i), pick = () => rng.next();
    const ground = new Shape(6), paving = new Shape(4), solid = new Shape(), glass = new Shape();
    ground.flat(x0, x1, z0, z1, LEVEL, 0xffffff);
    const lay = (r: EdgeRoad, half: number, y: number, color: number) => {
      const [a, b, c0, c1] = r.along === "z" ? [z0, z1, x0, x1] : [x0, x1, z0, z1];
      const from = Math.max(r.from, a), to = Math.min(r.to, b);
      if (from >= to || r.at < c0 || r.at >= c1) return null;
      if (r.along === "z") paving.flat(r.at - half, r.at + half, from, to, y, color);
      else paving.flat(from, to, r.at - half, r.at + half, y, color);
      return { from, to };
    };
    for (const s of EDGE_STREETS) {
      const run = lay(s, ROAD / 2 + WALK, LEVEL + 0.05, 0xc9c2b6);
      if (!run) continue;
      lay(s, ROAD / 2, LEVEL + 0.1, 0xa8a8a8);
      const spot = (across: number, along: number): [number, number] => (s.along === "z" ? [s.at + across, along] : [along, s.at + across]);
      for (let at = run.from + SPACING / 2; at < run.to; at += SPACING)
        for (const side of [-1, 1]) {
          if (atCorner(s, at, 11) || pick() < 0.16) {
            if (!atCorner(s, at, 7) && pick() < 0.7) tree(solid, ...spot(side * (11 + pick() * 5), at), pick);
            continue;
          }
          // Every house faces its street.
          const turn = s.along === "z" ? (side < 0 ? Math.PI / 2 : -Math.PI / 2) : side < 0 ? 0 : Math.PI;
          (s.tall ? walkUp : house)(solid, glass, placer(...spot(side * 13.5, at + (pick() - 0.5)), turn), pick);
          if (pick() < 0.4) tree(solid, ...spot(side * (19.5 + pick() * 2), at + SPACING / 2), pick);
        }
    }
    for (const c of EDGE_CROSSINGS) {
      lay(c, ROAD / 2 + WALK, LEVEL + 0.07, 0xc9c2b6);
      lay(c, ROAD / 2, LEVEL + 0.12, 0xa8a8a8);
    }
    for (const [shape, m] of [[ground, yard], [paving, road], [solid, walls], [glass, lit]] as const) if (shape.at.length) {
      const mesh = shape.mesh(m);
      mesh.receiveShadow = false;
      group.add(mesh);
    }
  });
  return { group, lit };
}
