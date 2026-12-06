// Hood Hero humanoid skeleton v1: the canonical deformation skeleton for every human character.
// Standard: docs/character-foundation/HUMANOID_SKELETON_STANDARD.md. Reference: Body V1's GameRig
// (public/assets/models/characters/body-male-v1/body_male_v1.glb). Spec: ./humanoid_v1.json.
//
// Pure functions on glTF JSON (no three.js, no imports), shared by scripts/check-skeleton.ts (the
// compliance checker) and the tests. All positions are glTF world space: metres, up +Y, the
// character faces +Z, its left is +X.

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number]; // x, y, z, w (glTF order)

export interface SpecBone {
  name: string;
  parent: string | null;
  group: "root" | "spine" | "arm" | "twist" | "hand" | "finger" | "leg" | "helper";
  /** Local rest rotation (relative to the parent bone). */
  restRotation: Quat;
  /** Local rest translation (proportion-dependent: reference only). */
  restTranslation: Vec3;
  /** World rest position of the joint. */
  restHead: Vec3;
}

export interface SkeletonSpec {
  id: string;
  version: number;
  reference: string;
  bones: SpecBone[];
  /** Roots of subtrees a documented reduced variant may drop whole. */
  droppable: string[];
  /** Name prefixes for auxiliary bones. */
  auxPrefixes: string[];
}

export interface Bone {
  name: string;
  parent: string | null;
  restRotation: Quat;
  restTranslation: Vec3;
  head: Vec3;
  children: string[];
}

export interface Skeleton {
  bones: Map<string, Bone>;
  root: string;
  /** Animation name -> channels as { bone, path }. */
  clips: Map<string, { bone: string; path: string }[]>;
}

export interface Variant {
  variant: string;
  justification: string;
  /** Spec bones (droppable subtree roots) this variant leaves out. */
  dropped?: string[];
}

export interface CheckResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  info: string[];
  /** Largest core-bone rest-rotation difference from the spec, degrees. */
  maxRestDeg: number;
}

// ---------------------------------------------------------------- small math
type Mat4 = number[]; // column-major, like glTF
const mul = (a: Mat4, b: Mat4): Mat4 => {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
};
const trs = (t: Vec3 = [0, 0, 0], q: Quat = [0, 0, 0, 1], s: Vec3 = [1, 1, 1]): Mat4 => {
  const [x, y, z, w] = q;
  return [
    (1 - 2 * (y * y + z * z)) * s[0], 2 * (x * y + z * w) * s[0], 2 * (x * z - y * w) * s[0], 0,
    2 * (x * y - z * w) * s[1], (1 - 2 * (x * x + z * z)) * s[1], 2 * (y * z + x * w) * s[1], 0,
    2 * (x * z + y * w) * s[2], 2 * (y * z - x * w) * s[2], (1 - 2 * (x * x + y * y)) * s[2], 0,
    t[0], t[1], t[2], 1,
  ];
};
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2]);
const angleBetween = (a: Vec3, b: Vec3) =>
  (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b))))) * 180) / Math.PI;
/** Angle of the rotation taking quaternion a to b, degrees. */
export function quatAngleDeg(a: Quat, b: Quat): number {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) /
    (Math.hypot(...a) * Math.hypot(...b));
  return (2 * Math.acos(Math.min(1, d)) * 180) / Math.PI;
}

// ---------------------------------------------------------------- reading
/** The JSON chunk of a .glb file. */
export function glbJson(buf: Uint8Array): any {
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB file");
  const n = dv.getUint32(12, true);
  return JSON.parse(new TextDecoder().decode(buf.subarray(20, 20 + n)));
}

/** The first skin's skeleton, with world rest positions, and each animation's channels. */
export function readSkeleton(gltf: any): Skeleton {
  const nodes: any[] = gltf.nodes ?? [];
  const joints: number[] = gltf.skins?.[0]?.joints ?? [];
  if (!joints.length) throw new Error("no skin");
  const parentOf = new Map<number, number>();
  nodes.forEach((n, i) => (n.children ?? []).forEach((c: number) => parentOf.set(c, i)));
  const world = new Map<number, Mat4>();
  const worldOf = (i: number): Mat4 => {
    if (!world.has(i)) {
      const n = nodes[i];
      const local = n.matrix ?? trs(n.translation, n.rotation, n.scale);
      const p = parentOf.get(i);
      world.set(i, p === undefined ? local : mul(worldOf(p), local));
    }
    return world.get(i)!;
  };
  const jointSet = new Set(joints);
  const bones = new Map<string, Bone>();
  for (const i of joints) {
    const n = nodes[i]; const p = parentOf.get(i); const m = worldOf(i);
    bones.set(n.name ?? `joint${i}`, {
      name: n.name ?? `joint${i}`,
      parent: p !== undefined && jointSet.has(p) ? nodes[p].name : null,
      restRotation: (n.rotation ?? [0, 0, 0, 1]) as Quat,
      restTranslation: (n.translation ?? [0, 0, 0]) as Vec3,
      head: [m[12], m[13], m[14]],
      children: [],
    });
  }
  for (const b of bones.values()) if (b.parent) bones.get(b.parent)!.children.push(b.name);
  const roots = [...bones.values()].filter((b) => !b.parent);
  const clips = new Map<string, { bone: string; path: string }[]>();
  for (const a of gltf.animations ?? [])
    clips.set(a.name ?? "", (a.channels ?? []).map((c: any) => ({ bone: nodes[c.target.node]?.name ?? "", path: c.target.path })));
  return { bones, root: roots[0]?.name ?? "", clips };
}

// ---------------------------------------------------------------- spec
const GROUP: [RegExp, SpecBone["group"]][] = [
  [/^root$/, "root"], [/helper|pelvis_side/, "helper"], [/twist/, "twist"],
  [/^(index|middle|ring|pinky|thumb|metacarpal)_/, "finger"], [/^hand_/, "hand"],
  [/^(clavicle|upperarm|lowerarm)_/, "arm"], [/^(thigh|calf|foot|ball)_/, "leg"],
];
/** Build the canonical spec from the reference skeleton (Body V1's GameRig). */
export function buildSpec(sk: Skeleton, reference: string): SkeletonSpec {
  const bones: SpecBone[] = [...sk.bones.values()].map((b) => ({
    name: b.name, parent: b.parent,
    group: GROUP.find(([re]) => re.test(b.name))?.[1] ?? "spine",
    restRotation: b.restRotation.map((v) => +v.toFixed(6)) as Quat,
    restTranslation: b.restTranslation.map((v) => +v.toFixed(5)) as Vec3,
    restHead: b.head.map((v) => +v.toFixed(5)) as Vec3,
  }));
  const droppable = bones.filter((b) => /^metacarpal_|^thumb_01_|helper|^pelvis_side_/.test(b.name) &&
    !/helper/.test(b.parent ?? "")).map((b) => b.name);
  return { id: "hood-hero-humanoid", version: 1, reference, bones, droppable,
    auxPrefixes: ["aux_", "hair_", "cloth_", "prop_", "face_", "acc_"] };
}

// ---------------------------------------------------------------- check
const subtree = (sk: Map<string, { children: string[] }>, name: string, out = new Set<string>()) => {
  out.add(name); for (const c of sk.get(name)?.children ?? []) subtree(sk, c, out); return out;
};

/** Check a skeleton against the canonical spec. Tolerance: core-bone rest rotation, degrees. */
export function checkSkeleton(sk: Skeleton, spec: SkeletonSpec, variant?: Variant, tolDeg = 25): CheckResult {
  const errors: string[] = [], warnings: string[] = [], info: string[] = [];
  const S = new Map(spec.bones.map((b) => [b.name, b]));
  const specTree = new Map(spec.bones.map((b) => [b.name, { children: spec.bones.filter((c) => c.parent === b.name).map((c) => c.name) }]));

  // A documented reduced variant may drop whole droppable subtrees, nothing else.
  const dropped = new Set<string>();
  if (variant) {
    if (!variant.justification || variant.justification.trim().length < 20) errors.push("variant: a technical justification is required");
    for (const d of variant.dropped ?? []) {
      if (!spec.droppable.includes(d)) errors.push(`variant: ${d} is not a droppable subtree root`);
      else subtree(specTree, d, dropped);
    }
    info.push(`variant "${variant.variant}" drops ${dropped.size} bones`);
  }

  // Core bones: present, same names, same parents.
  if (sk.root !== "root") errors.push(`skeleton root is "${sk.root}", must be "root"`);
  const missing = spec.bones.filter((b) => !dropped.has(b.name) && !sk.bones.has(b.name)).map((b) => b.name);
  if (missing.length) errors.push(`missing core bones (${missing.length}): ${missing.slice(0, 12).join(", ")}${missing.length > 12 ? "…" : ""}`);
  const stillThere = [...dropped].filter((n) => sk.bones.has(n));
  if (stillThere.length) warnings.push(`variant declares dropped bones that are present: ${stillThere.join(", ")}`);
  for (const b of spec.bones) {
    const got = sk.bones.get(b.name);
    if (got && got.parent !== b.parent) errors.push(`${b.name}: parent is ${got.parent ?? "none"}, must be ${b.parent ?? "none"}`);
  }

  // Auxiliary bones: under a core bone, never between core bones, named by category.
  const lower = new Set(spec.bones.map((b) => b.name.toLowerCase()));
  for (const b of sk.bones.values()) {
    if (S.has(b.name)) continue;
    if (lower.has(b.name.toLowerCase())) errors.push(`${b.name}: differs from a canonical name only by case`);
    if (!spec.auxPrefixes.some((p) => b.name.startsWith(p))) warnings.push(`${b.name}: auxiliary bone without a category prefix (${spec.auxPrefixes.join(" ")})`);
    const coreBelow = [...subtree(sk.bones, b.name)].filter((n) => n !== b.name && S.has(n));
    if (coreBelow.length) errors.push(`${b.name}: auxiliary bone inserted above core bones (${coreBelow.slice(0, 4).join(", ")})`);
  }
  const aux = [...sk.bones.keys()].filter((n) => !S.has(n));
  if (aux.length) info.push(`auxiliary bones: ${aux.length}`);

  // Rest-pose conventions (only once the core bones are there).
  const H = (n: string) => sk.bones.get(n)?.head;
  const need = ["root", "pelvis", "head", "foot_l", "foot_r", "ball_l", "clavicle_l", "clavicle_r", "upperarm_l", "lowerarm_l", "hand_l"];
  if (need.every((n) => H(n))) {
    const [root, pelvis, head, fl, fr, bl, cl, cr, ua, la, ha] = need.map((n) => H(n)!);
    if (len(root) > 0.01) errors.push(`root is ${len(root).toFixed(3)} m from the origin; it sits on the floor at the origin`);
    if (!(head[1] > pelvis[1] && pelvis[1] > fl[1])) errors.push("up is not +Y (head above pelvis above feet)");
    if (!(head[1] > 1.0 && head[1] < 2.2)) errors.push(`head joint at ${head[1].toFixed(2)} m: units must be metres (expected 1.0–2.2)`);
    const ankle = Math.min(fl[1], fr[1]);
    if (!(ankle > 0.02 && ankle < 0.2)) errors.push(`ankles at ${ankle.toFixed(3)} m: feet must stand on the floor (Y = 0)`);
    if (!(bl[2] > fl[2])) errors.push("the character must face +Z (toes ahead of the ankle)");
    if (!(cl[0] > 0 && cr[0] < 0)) errors.push("the character's left must be +X");
    const down = (Math.asin(Math.max(-1, Math.min(1, (la[1] - ua[1]) / len(sub(la, ua))))) * -180) / Math.PI;
    if (!(down > 25 && down < 65)) errors.push(`upper arm ${down.toFixed(0)}° below horizontal: rest pose is the A-pose (about 45°)`);
    const bend = angleBetween(sub(la, ua), sub(ha, la));
    if (!(bend > 20 && bend < 70)) errors.push(`elbow bent ${bend.toFixed(0)}° at rest: the canonical rest bends it about 46°`);
    let asym = 0;
    for (const b of sk.bones.values()) {
      if (!b.name.endsWith("_l")) continue;
      const r = sk.bones.get(b.name.slice(0, -2) + "_r"); if (!r) continue;
      asym = Math.max(asym, len(sub(b.head, [-r.head[0], r.head[1], r.head[2]])));
    }
    if (asym > 0.01) warnings.push(`left/right rest positions differ by up to ${(asym * 100).toFixed(1)} cm (the rest pose should be symmetric)`);
    info.push(`height ${head[1].toFixed(3)} m to the head joint, pelvis ${pelvis[1].toFixed(3)} m`);
  }

  // Rest orientations: proportions may differ, bone axes and roll may not (or rotations won't transfer).
  let maxRestDeg = 0, worst = "";
  for (const b of spec.bones) {
    const got = sk.bones.get(b.name); if (!got) continue;
    const d = quatAngleDeg(got.restRotation, b.restRotation);
    if (d > maxRestDeg) { maxRestDeg = d; worst = b.name; }
    if (d > tolDeg) errors.push(`${b.name}: rest orientation differs from the canonical by ${d.toFixed(0)}° (max ${tolDeg}°)`);
  }
  if (worst) info.push(`largest rest-orientation difference ${maxRestDeg.toFixed(1)}° (${worst})`);

  // Clips: every channel on a skeleton bone; scale only on helpers, leaf bones and auxiliary bones.
  for (const [name, chans] of sk.clips) {
    const stray = [...new Set(chans.filter((c) => !sk.bones.has(c.bone)).map((c) => c.bone))];
    if (stray.length) errors.push(`clip ${name}: channels on non-skeleton nodes: ${stray.slice(0, 5).join(", ")}`);
    const badScale = [...new Set(chans.filter((c) => c.path === "scale" && S.has(c.bone) &&
      S.get(c.bone)!.group !== "helper" && (specTree.get(c.bone)?.children.length ?? 0) > 0).map((c) => c.bone))];
    if (badScale.length) errors.push(`clip ${name}: scale animated on core bones: ${badScale.slice(0, 5).join(", ")}`);
  }
  if (sk.clips.size) info.push(`clips: ${sk.clips.size}`);

  return { ok: errors.length === 0, errors, warnings, info, maxRestDeg };
}
