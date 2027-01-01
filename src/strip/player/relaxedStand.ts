// Standing easy, for everyone but the player: Astra's stand holds the arms away from the sides. Weight on one leg and slowly over
// to the other, shoulders down, elbows a little bent, forearms resting in front of the hips. The feet stay put.
// The same stand as BHLab's hero/pose.js relax(), which Keith approved on Mega (2026-12-28). It is its own layer here
// because the rest of that file's changes wait for Astra to finish the walk, run and aim; when they come in with
// scripts/sync-astra.mjs, this file can go.
import type { Quaternion, Vector3 } from "three";
import { fingers } from "../../astra/grip.js";
import { GRIP, type Pose } from "../../astra/pose.js";
import { V, clamp, palm, rot, smooth, type Rig } from "../../astra/rig.js";

const SIDES = [[1, ".L"], [-1, ".R"]] as const;
/** Each arm: out, forward (for 1 down), and how straight it hangs. */
const HANG = { ".L": [0.075, 0.34, 0.95], ".R": [0.1, 0.27, 0.965] } as const;
const UP = V(0, 1, 0);

export class RelaxedStand {
  private calm = 0;
  /** Their own side to rest on, pace and arms. 0 is Mega's. */
  constructor(private who = 0) {}
  /** The pose underneath, kept to put back; the same few objects every time. */
  private saved: { locals: Quaternion[]; root: Vector3 } | null = null;
  private held = false;

  /** On top of everything but the gun. `easy`: standing still with empty hands. */
  apply(rig: Rig, pose: Pose, dt: number, time: number, easy: boolean) {
    this.calm = clamp(this.calm + (easy ? dt : -2 * dt) / 0.7);
    if (this.calm <= 0) return;
    const w = smooth(0, 1, this.calm), b = rig.b, who = this.who;
    const t = time * (1 + 0.07 * ((who % 5) - 2) * Number(who > 0)) + (who % 97), mirror = who % 2 ? -1 : 1;
    if (this.saved) { this.saved.root.copy(rig.root); rig.list.forEach((x, i) => this.saved!.locals[i]!.copy(x.local)); }
    else this.saved = { locals: rig.list.map((x) => x.local.clone()), root: rig.root.clone() };
    this.held = true;
    const f = V(0, 0, 1).applyQuaternion(b["root"]!.q); f.y = 0; f.normalize();
    const left = V(f.z, 0, -f.x), face = rot(0, Math.atan2(f.x, f.z), 0);
    const feet = SIDES.map(([, sd]) => ({ p: b["foot" + sd]!.p.clone(), q: b["foot" + sd]!.q.clone() }));
    // Rests on one side, then drifts across.
    const lean = mirror * (0.55 + 0.45 * Math.tanh(2.2 * Math.sin(t * 0.42))) * w;
    const add = (name: string, q: Quaternion) => b[name]!.local.multiply(q);
    rig.root.addScaledVector(left, 0.034 * lean - 0.006 * w); rig.root.y -= 0.006 * w;
    add("pelvis", rot(0, 0.05 * lean, -0.045 * lean));
    add("lumbar", rot(0, 0, 0.03 * lean)); add("chest", rot(0.025 * w, -0.03 * lean, 0.03 * lean));
    add("neck", rot(0.02 * w, 0, -0.015 * lean)); add("head", rot(-0.02 * w, 0.07 * Math.sin(t * 0.31 + 1) * w, -0.02 * lean));
    for (const [s, sd] of SIDES) add("clavicle" + sd, rot(0, 0, -s * 0.05 * w));
    rig.fk();
    SIDES.forEach(([s, sd], i) => {
      const knee = V(0, 0, 1).applyQuaternion(face).addScaledVector(left, s * 0.25);
      rig.solve("thigh" + sd, "shin" + sd, "foot" + sd, feet[i].p, knee, face.clone().multiply(rot(0, s * 0.2, 0)), 2.5, 0);
      rig.world("foot" + sd, feet[i].q);
    });
    rig.fk();
    for (const [s, sd] of SIDES) {
      const [wide, fore, bend] = HANG[mirror > 0 ? sd : sd === ".L" ? ".R" : ".L"], side = who ? wide * 0.3 : wide, out = left.clone().multiplyScalar(s);
      const reach = b["forearm" + sd]!.length + b["twist" + sd]!.length + b["hand" + sd]!.length;
      const hang = V().addScaledVector(out, side).addScaledVector(UP, -1).addScaledVector(f, fore + 0.004 * Math.sin(t * 1.37 + s));
      const goal = b["upperArm" + sd]!.p.clone().addScaledVector(hang.normalize(), reach * bend);
      const along = UP.clone().negate().addScaledVector(out, -0.16).addScaledVector(f, 0.2).normalize();
      pose.arm(rig, s, goal, palm(s, along, out.clone().addScaledVector(f, 0.75).normalize()), out.clone().multiplyScalar(who ? 0.2 : 0.55).addScaledVector(f, -1), face, w);
      fingers(rig, s, { curl: 0.3, grip: 0, radius: GRIP.radius, time: t });
    }
  }

  /** Puts the pose underneath back before the motion's next tick. */
  restore(rig: Rig) {
    if (!this.held || !this.saved) return;
    this.saved.locals.forEach((q, i) => rig.list[i].local.copy(q));
    rig.root.copy(this.saved.root);
    rig.fk();
    this.held = false;
  }
}
