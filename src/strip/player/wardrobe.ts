// Dresses the protagonist from gameplay's wardrobe (src/systems/Wardrobe.ts, Codex): which items are
// equipped is game state; this only draws them. Assembly follows the delivery's own rules
// (art/incoming/protagonist-male-wardrobe/README.md and pipeline/assemble.mjs):
//   - each garment is rebound to the live body bones by name, with its own inverse binds;
//   - the body hides the union of the visible garments' mask ranges, from a copy of its index;
//   - closed outerwear hides the top; the open windbreaker shows only the top's front ranges;
//   - open footwear lifts the body by its sole offset.
import * as THREE from "three";

export const WARDROBE_SLOTS = ["top", "bottom", "footwear", "outerwear"] as const;
export type Slot = (typeof WARDROBE_SLOTS)[number];
export type Outfit = Readonly<Record<Slot, string | null>>;

export interface BodyMasks {
  bodySha256: string;
  indexCount: number;
  wearables: Record<string, {
    slot: Slot;
    ranges: [number, number][];
    coversTop?: boolean;
    visibleTopRanges?: Record<string, [number, number][]>;
  }>;
}

/** Rebind a skinned part (head or garment) to the body's bones by name. False if the rig differs. */
export function bindToBody(body: THREE.SkinnedMesh, part: THREE.SkinnedMesh) {
  const live = new Map(body.skeleton.bones.map((b) => [b.name, b]));
  const bones = part.skeleton.bones.map((b) => live.get(b.name));
  if (!body.parent || bones.some((b) => !b)) return false;
  const bindMatrix = part.bindMatrix.clone();
  body.parent.add(part);
  // Meshopt's position decode lives in the part's inverse binds: keep them with the live bones.
  part.bind(new THREE.Skeleton(bones as THREE.Bone[], part.skeleton.boneInverses), bindMatrix);
  part.frustumCulled = false;
  part.castShadow = true;
  return true;
}

export function firstSkinned(root: THREE.Object3D, name?: string) {
  let found: THREE.SkinnedMesh | undefined;
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (m.isSkinnedMesh && (!name || m.name === name) && !found) found = m;
  });
  return found;
}

export class Wardrobe {
  private readonly base: THREE.BufferGeometry;
  private readonly indices: ArrayLike<number> & { length: number };
  private readonly slots = new Map<Slot, { id: string; mesh: THREE.SkinnedMesh }>();
  private masked: THREE.BufferGeometry | undefined;
  private underlay: { mesh: THREE.SkinnedMesh; base: THREE.BufferGeometry } | undefined;
  /** False when the body isn't the exact export the masks were made for: garments stay off. */
  readonly ok: boolean;

  constructor(private body: THREE.SkinnedMesh, private masks: BodyMasks) {
    this.base = body.geometry;
    const index = this.base.getIndex();
    this.indices = (index?.array ?? []) as ArrayLike<number> & { length: number };
    this.ok = !!index && this.indices.length === masks.indexCount;
  }

  get equipped(): Partial<Record<Slot, string>> {
    return Object.fromEntries([...this.slots].map(([s, v]) => [s, v.id]));
  }

  /** Put a loaded garment on (replacing that slot). */
  equip(id: string, scene: THREE.Object3D) {
    const record = this.masks.wearables[id];
    const mesh = record && firstSkinned(scene, id);
    if (!this.ok || !mesh || !bindToBody(this.body, mesh)) return false;
    this.slots.get(record.slot)?.mesh.removeFromParent();
    this.slots.set(record.slot, { id, mesh });
    this.update();
    return true;
  }

  remove(slot: Slot) {
    this.slots.get(slot)?.mesh.removeFromParent();
    this.slots.delete(slot);
    this.update();
  }

  private update() {
    if (this.underlay) {
      this.underlay.mesh.geometry.dispose();
      this.underlay.mesh.geometry = this.underlay.base;
      this.underlay = undefined;
    }
    this.masked?.dispose();
    this.masked = undefined;
    this.body.geometry = this.base;
    if (!this.slots.size) return;
    const m = this.masks.wearables;
    const hidden = new Uint8Array(this.indices.length / 3);
    const outer = this.slots.get("outerwear");
    const hideTop = !!(outer && m[outer.id].coversTop);
    for (const [slot, { id, mesh }] of this.slots) {
      mesh.visible = !(slot === "top" && hideTop);
      if (!mesh.visible) continue;
      for (const [start, count] of m[id].ranges) hidden.fill(1, start, start + count);
    }
    const keep: number[] = [];
    for (let t = 0; t < hidden.length; t++) if (!hidden[t]) keep.push(this.indices[3 * t], this.indices[3 * t + 1], this.indices[3 * t + 2]);
    this.masked = this.base.clone();
    this.masked.setIndex(keep);
    this.body.geometry = this.masked;

    // An open jacket over a tee: only the tee's front shows through the placket.
    const top = this.slots.get("top");
    const exposed = top && outer && m[outer.id].visibleTopRanges?.[top.id];
    if (top?.mesh.visible && exposed) {
      const base = top.mesh.geometry;
      const idx = base.getIndex()!.array;
      const vis: number[] = [];
      for (const [start, count] of exposed) for (let i = start * 3; i < (start + count) * 3 && i < idx.length; i++) vis.push(idx[i]);
      const g = base.clone();
      g.setIndex(vis);
      top.mesh.geometry = g;
      this.underlay = { mesh: top.mesh, base };
    }
  }
}
