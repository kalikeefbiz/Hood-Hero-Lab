import { Continuity } from "./continuity";
import { Rhythm } from "./rhythm";
import { Awareness } from "./awareness";
import { Reach } from "./reach";
import { Bends } from "./bends";
import * as T from "three";
import { dressSurface } from "./fabrics";
import { accessories, type Inertia } from "./inertia";
import { Expression } from "./expression";
import { Conversation } from "./acting";
import { Fall } from "./fall";
import { Neck } from "./neck";
import { Leg, Support } from "./feet";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { restPoseOf, retargetClip } from "../strip/skeleton/humanoidRetarget";
import type { SkeletonSpec } from "../strip/skeleton/humanoidSkeleton";
import skeleton from "../strip/skeleton/humanoid_v1.json";
import { clamp, damp, ground, smooth, wrap } from "./space";

const rot = new T.Quaternion(),
  vec = new T.Vector3(),
  sole = new T.Vector3(),
  parent = new T.Quaternion(),
  up = new T.Vector3(0, 1, 0);

type Channel = {
  obj: T.Object3D;
  property: string;
  sample: T.Interpolant;
  upper: boolean;
};
class Take {
  channels: Channel[] = [];
  constructor(
    public duration: number,
    clip: T.AnimationClip,
    bones: Map<string, T.Object3D>,
    upper: Set<string>,
  ) {
    for (const key of clip.tracks) {
      const { nodeName, propertyName } = T.PropertyBinding.parseTrackName(
        key.name,
      );
      const obj = bones.get(nodeName);
      if (!obj || propertyName === "scale") continue;
      // Some takes bake stretch into the forearm and shin translations.
      // Keep each fitted skeleton's actual segment lengths through blends.
      if (
        propertyName === "position" &&
        bones.has("cervical1") &&
        /^(upperarm_twist|lowerarm|lowerarm_twist|hand|thigh_twist|calf|calf_twist|foot|ball)_[lr]$/.test(
          nodeName,
        )
      )
        continue;
      this.channels.push({
        obj,
        property: propertyName,
        sample: key.createInterpolant(),
        upper: upper.has(nodeName),
      });
    }
  }
  apply(t: number, weight = 1, legs = weight) {
    for (const c of this.channels) {
      const alpha = c.upper ? weight : legs;
      if (alpha <= 0) continue;
      const v = c.sample.evaluate(t);
      if (c.property === "quaternion") {
        if (alpha >= 1) c.obj.quaternion.fromArray(v);
        else c.obj.quaternion.slerp(rot.fromArray(v), alpha);
      } else c.obj.position.lerp(vec.fromArray(v), alpha);
    }
  }
}
let blob: T.DataTexture;
function shadow() {
  if (!blob) {
    const n = 64,
      rgba = new Uint8Array(n * n * 4);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const r = Math.hypot(x - 31.5, y - 31.5) / 32;
        const falloff =
          r < 0.6 ? 0.64 - (0.4 * r) / 0.6 : 0.24 * clamp((1 - r) / 0.4);
        rgba.set([20, 10, 10, Math.round(255 * falloff)], (y * n + x) * 4);
      }
    blob = new T.DataTexture(rgba, n, n);
    blob.magFilter = T.LinearFilter;
    blob.minFilter = T.LinearMipmapLinearFilter;
    blob.generateMipmaps = true;
    blob.needsUpdate = true;
  }
  const s = new T.Mesh(
    new T.PlaneGeometry(1.18, 0.91),
    new T.MeshBasicMaterial({
      map: blob,
      transparent: true,
      depthWrite: false,
    }),
  );
  s.rotation.x = -Math.PI / 2;
  s.position.y = 0.012;
  return s;
}
export class Body {
  root = new T.Group();
  model: T.Group;
  shadow = shadow();
  private soles: ReturnType<typeof shadow>[] = [];
  prop?: T.Object3D;
  bones = new Map<string, T.Object3D>();
  private takes = new Map<string, Take>();
  private upper = new Set<string>();
  private rest;
  private walkSpeed: number;
  private runSpeed: number;
  private fidget = "";
  private interrupted = 0;
  talking?: Conversation;
  private clock = 0;
  private gait = 0;
  expression?: Expression;
  alertness = 0;
  private floats: Inertia[] = [];
  private lean = 0;
  private glance = 0;
  private neck?: Neck;
  readonly awareness?: Awareness;
  private impactSide = 0;
  private impactFore = 0;
  private hurt = false;
  private reach?: Reach;
  private bends?: Bends;
  private continuity?: Continuity;
  private rhythm?: Rhythm;
  private support?: Support;
  private load = 0;
  private legs: Leg[] = [];
  private shuffle = 0;
  private vx = 0;
  private vz = 0;
  private contact = 0;
  private blend = 0;
  private panic = 0;
  private kick = 10;
  private rng = Math.random() * 8;
  x = 0;
  z = 0;
  yaw = 0;
  speed = 0;
  phase = 0;
  focus = false;
  twoHands = false;
  sprinting = false;
  low = 0;
  stance = 0;
  ready = 0;
  reload = 0;
  down = 0;
  flinch = 0;
  side = 1;
  private fall?: Fall;
  private fallX = 0;
  private fallZ = 0;
  private fallDirection = 0;
  private struck = false;
  landed = false;
  constructor(
    public id: string,
    private gl: GLTF,
    private base: GLTF,
    public bystander = false,
  ) {
    const model = (this.model = gl.scene);
    if (gl !== base && !bystander)
      model
        .getObjectByName("hand_r")!
        .add(base.scene.getObjectByName("prop_weapon_r")!.clone());
    this.prop = model.getObjectByName("Law19");
    if (this.prop) this.prop.visible = false;
    this.rest = restPoseOf(model);
    model.traverse((o) => {
      this.bones.set(o.name, o);
      if (o instanceof T.Mesh) {
        if (!bystander) dressSurface(o.material);
        o.frustumCulled = false;

        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    this.bones.get("spine_01")!.traverse((o) => this.upper.add(o.name));
    if (!bystander)
      this.legs = [new Leg(this.bones, 1), new Leg(this.bones, -1)];
    if (!bystander && gl !== base)
      this.talking = new Conversation(this.bones, id === "lil-deuce", model);
    if (!bystander) {
      this.continuity = new Continuity(this.bones);
      this.rhythm = new Rhythm(this.bones, id);
      this.awareness = new Awareness();
      this.support = new Support(this.legs, this.bones.get("pelvis")!);
      this.bends = new Bends(this.bones);
      this.reach = new Reach(this.bones, id);
    }
    if (this.bones.has("cervical1")) this.neck = new Neck(this.bones);
    this.expression = Expression.on(model);
    if (!bystander) this.floats = accessories(this.bones);
    this.root.add(model, this.shadow);
    if (!bystander)
      for (const _ of this.legs) {
        const s = shadow();
        s.renderOrder = 4;
        s.scale.set(0.277, 0.52, 1);
        this.root.add(s);
        this.soles.push(s);
      }
    const female = id.includes("-f-");
    this.walkSpeed =
      gl === base ? 1.6 : bystander ? (female ? 0.71 : 0.79) : 1.52;
    this.runSpeed =
      gl === base
        ? 4.2
        : bystander
          ? female
            ? 3.73
            : 4.12
          : id === "mookie"
            ? 4.07
            : 4.17;
  }
  private take(key: string) {
    let take = this.takes.get(key);
    if (!take) {
      const local = this.gl.animations.find((c) => c.name === key);
      const clip =
        local ??
        retargetClip(
          this.base.animations.find((c) => c.name === key)!,
          this.rest,
          skeleton as unknown as SkeletonSpec,
        );
      take = new Take(clip.duration, clip, this.bones, this.upper);
      this.takes.set(key, take);
    }
    return take;
  }
  place(x: number, z: number, yaw: number) {
    this.x = x;
    this.z = z;
    this.yaw = yaw;
    this.speed =
      this.phase =
      this.ready =
      this.down =
      this.flinch =
      this.reload =
        0;
    this.lean =
      this.glance =
      this.blend =
      this.panic =
      this.gait =
      this.shuffle =
      this.vx =
      this.vz =
      this.contact =
        0;
    this.root.position.set(x, ground(this), z);
    this.load = 0;
    this.awareness?.reset();
    this.continuity?.reset();
    this.reach?.trace(0, this.root.position, 0);
    this.rhythm?.reset();
    this.support?.reset();
    this.hurt = false;
    this.legs.forEach((leg) => leg.reset());
    for (const part of this.floats) part.reset();
    this.kick = 10;
    this.focus = this.sprinting = false;
    this.low = 0;
    this.twoHands = this.id === "mookie";
    this.stance = Number(this.twoHands);
    this.fidget = "";
    this.expression?.say(0);
    this.talking?.speak(0);
    this.talking?.holdPhone(0);
    this.interrupted = 0;
    this.alertness = 0;
    this.fall = undefined;
    this.landed = this.struck = false;
    this.root.visible = true;
    this.shadow.scale.set(1, 1, 1);
    this.shadow.position.set(0, 0.012, 0);
  }
  shoot() {
    this.kick = 0;
  }
  stagger(source?: { x: number; z: number }, hit = false) {
    const angle = source
      ? Math.atan2(this.x - source.x, this.z - source.z) - this.yaw
      : this.rng;
    this.impactSide = Math.sin(angle);
    this.impactFore = Math.cos(angle);
    this.hurt = hit;

    this.flinch = 1;
  }
  collapse() {
    // A moving body's momentum and loaded leg bias the side of the fall.
    const impulse = this.hurt && this.flinch > 0.2;
    const lateral = this.vx * Math.cos(this.yaw) - this.vz * Math.sin(this.yaw);
    const bias = impulse
      ? this.impactSide * 0.78 +
        lateral * 0.26 +
        Math.sin(this.phase * 2 * Math.PI) * 0.19
      : 0;
    this.side = Math.random() + bias > 0.5 ? 1 : -1;
    this.fallX = this.vx;
    this.fallZ = this.vz;
    this.fallDirection = Math.random() < 0.44 ? -1.24 : 0.76;
    if (impulse) {
      this.fallDirection = 0.56 * this.fallDirection + 0.71 * this.impactFore;
      this.fallX +=
        0.39 *
        (this.impactSide * Math.cos(this.yaw) +
          this.impactFore * Math.sin(this.yaw));
      this.fallZ +=
        0.39 *
        (-this.impactSide * Math.sin(this.yaw) +
          this.impactFore * Math.cos(this.yaw));
    }
    this.down = 0.001;
    this.focus = false;
  }
  gesture(name: string) {
    this.fidget = name;
    this.interrupted = 0;
    this.clock = name === "IdlePhone" ? 0.44 : 0;
  }
  point(name = "hand_r") {
    return this.bones.get(name)!.getWorldPosition(new T.Vector3());
  }
  private twist(name: string, angle: number) {
    const bone = this.bones.get(name)!;
    bone.parent!.getWorldQuaternion(parent);
    bone.quaternion.premultiply(
      rot.setFromAxisAngle(
        vec.copy(up).applyQuaternion(parent.invert()),
        angle,
      ),
    );
  }
  update(dt: number, heading: number, look: number, panic = false) {
    const model = this.model;
    const diff = wrap(heading - this.yaw);
    const step = clamp(
      diff * (1 - Math.exp(-dt * (this.focus ? 18 : 12))),
      -dt * 8,
      dt * 8,
    );
    if (!this.down) this.yaw = wrap(this.yaw + step);
    this.lean = damp(
      this.lean,
      clamp((-step / Math.max(0.001, dt)) * this.speed * 0.014, -0.18, 0.18),
      8,
      dt,
    );
    const curious =
      this.awareness &&
      !this.down &&
      !this.focus &&
      !panic &&
      !this.fidget &&
      this.alertness < 0.12
        ? this.awareness.attention
        : 0;
    look +=
      wrap(this.yaw + (this.awareness?.glance ?? 0) - look) * curious * 0.86;
    this.glance = damp(
      this.glance,
      clamp(wrap(look - this.yaw), -1.1, 1.1),
      10,
      dt,
    );
    this.panic = damp(this.panic, panic ? 1 : 0, 7, dt);
    this.kick += dt;
    this.flinch = Math.max(0, this.flinch - dt * 2.65);
    this.reload = Math.max(0, this.reload - dt);
    this.ready = clamp(
      this.ready +
        (this.focus || (this.kick < 0.26 && !this.down) ? 1.9 : -2.2) * dt,
    );
    this.low = clamp(
      this.low +
        (this.sprinting && this.focus && !this.down ? 3.6 : -4.25) * dt,
    );
    this.stance = clamp(this.stance + (this.twoHands ? 3.6 : -3.6) * dt);
    if (this.down) this.down += dt;
    this.rng += dt;
    this.clock += dt;
    const y = ground(this);
    const ox = this.vx,
      oz = this.vz;
    this.vx = damp(this.vx, (this.x - this.root.position.x) / dt, 15, dt);
    this.vz = damp(this.vz, (this.z - this.root.position.z) / dt, 15, dt);
    const thrust =
      ((this.vx - ox) * Math.sin(this.yaw) +
        (this.vz - oz) * Math.cos(this.yaw)) /
      Math.max(0.001, dt);
    this.load = damp(
      this.load,
      clamp(thrust * 0.012, -0.115, 0.14) * (1 - this.ready * 0.68),
      12,
      dt,
    );
    this.root.position.set(this.x, y, this.z);
    this.root.rotation.y = this.yaw;
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    const moving = smooth(
        this.speed / (this.walkSpeed * (this.rhythm ? 0.42 : 0.65)),
      ),
      running = smooth(
        (this.speed - this.walkSpeed) / (this.runSpeed - this.walkSpeed),
      );
    this.blend = damp(this.blend, moving, 18, dt);
    this.gait = damp(this.gait, running, 12, dt);
    const idle = this.take("Idle"),
      walk = this.take("Walk"),
      run = this.take("Run");
    const span =
      this.rhythm?.length(this.speed, this.walkSpeed, this.gait) ?? 1;
    const stride =
      span *
      T.MathUtils.lerp(
        this.walkSpeed * walk.duration,
        this.runSpeed * run.duration,
        this.gait,
      );
    const old = Math.floor(this.phase * 2);
    this.phase = (this.phase + (dt * this.speed) / stride) % 1;
    idle.apply(this.rng % idle.duration);
    let stow = 0,
      phone = 0,
      reading = 0,
      occupied = 0;
    if (this.fidget) {
      const action = this.take(this.fidget);
      if (
        this.interrupted ||
        this.alertness > 0.1 ||
        this.focus ||
        this.speed > 0.12 ||
        panic ||
        this.down
      )
        this.interrupted += dt;
      const usingPhone = this.fidget === "IdlePhone" && !!this.talking;
      const release = usingPhone ? 0.59 : 0.32;
      const remaining = Math.min(
        action.duration - this.clock,
        release - this.interrupted,
      );
      const f =
        smooth(this.clock * 3) *
        smooth((action.duration - this.clock) * 3) *
        smooth(1 - this.interrupted / 0.32) *
        (1 - this.blend);
      action.apply(this.clock, f);
      occupied = f;
      if (usingPhone) {
        // Look up first. Let the free hand go, then put the phone away
        // against the moving hip even if the legs have started walking.
        stow = smooth((release - remaining - 0.048) / 0.371);
        phone =
          smooth((this.clock - this.interrupted) * 3) *
          smooth(remaining / 0.174) *
          (1 - smooth(this.ready * 2.5)) *
          (1 - smooth(this.down / 0.21));
        reading = phone * smooth((remaining - 0.332) / 0.23);
      }
      if (remaining <= 0) this.fidget = "";
    }
    walk.apply(this.phase * walk.duration, this.blend);
    run.apply(this.phase * run.duration, this.gait * this.blend);
    const prior = Math.floor(this.shuffle * 2);
    const swingSpeed = Math.max(this.speed, (Math.abs(step) / dt) * 0.29);
    this.contact = damp(
      this.contact,
      this.focus && !this.sprinting && !this.down
        ? smooth(swingSpeed / 0.56)
        : 0,
      13,
      dt,
    );
    this.shuffle =
      (this.shuffle + dt * clamp(swingSpeed / 1.05, 0.8, 1.85) * this.contact) %
      1;
    const lower = smooth(this.low);
    const plantWeight =
      this.contact * smooth((this.ready - 0.68) / 0.32) * (1 - lower);
    if (this.ready > 0) {
      // One continuous take through a change of stance. Recoil is a short
      // additive impulse so the other arm never snaps back to the idle pose.
      const both = smooth(this.stance),
        weight = smooth(this.ready * 3.1);
      const legs = 1 - this.blend * (1 - smooth((this.ready - 0.62) / 0.38));
      const hold = smooth((this.ready - 0.43) / 0.51);
      const breath = 0.92 + 0.28 * Math.sin(this.rng * 1.86);
      if (hold < 1) {
        const draw = this.take(this.twoHands ? "DrawTwoHand" : "DrawOneHand");
        draw.apply(this.ready * draw.duration, weight, weight * legs);
      }
      if (hold > 0) {
        // Normalise when cross-fading three sources (draw + two poses).
        const one = (hold * (1 - both)) / Math.max(0.0001, 1 - hold * both);
        if (one > 0) this.take("AimOneHand").apply(breath, one, one * legs);
        if (both > 0)
          this.take("AimRaised").apply(breath, both * hold, both * hold * legs);
      }
      if (this.reload > 0) {
        const load = smooth((1.63 - this.reload) * 6) * smooth(this.reload * 5);
        this.take("Reload").apply(1.63 - this.reload, load, 0);
        this.twist("spine_01", -0.93 * load * hold * (1 - both));
      }
      if (lower > 0) {
        const carried = this.take("RunWeaponLow");
        carried.apply(
          this.phase * carried.duration,
          lower * weight,
          lower * weight * this.gait,
        );
      }
      if (this.kick < 0.39) {
        const impulse = Math.sin(22 * this.kick) * Math.exp(-10 * this.kick);
        const pitch = (name: string, radians: number) => {
          const bone = this.bones.get(name)!;
          bone.parent!.getWorldQuaternion(parent);
          vec
            .set(Math.cos(this.yaw), 0, -Math.sin(this.yaw))
            .applyQuaternion(parent.invert());
          bone.quaternion.premultiply(
            rot.setFromAxisAngle(vec, radians * impulse),
          );
        };
        pitch("spine_03", -0.078);
        pitch("upperarm_r", -0.103);
        pitch("hand_r", -0.13);
        pitch("upperarm_l", -0.099 * both);
        pitch("hand_l", -0.11 * both);
        pitch("neck_02", 0.046);
      }
    }
    if (!this.down)
      this.rhythm?.pose(
        dt,
        this.yaw,
        step,
        this.phase,
        this.blend,
        this.gait,
        1 - smooth(this.ready) * (1 - lower),
      );
    if (this.talking) {
      const free =
        smooth(1 - this.ready * 2) *
        smooth(1 - this.down * 4) *
        (1 - this.panic) *
        (1 - occupied);
      const turn = this.talking.prepare(dt, this.alertness, free, this.blend);
      this.twist("spine_02", turn);
      this.twist("neck_01", -turn * 0.58);
    }
    const reaction = Math.sin(this.flinch * Math.PI);
    const fold = reaction * (this.hurt ? 1 : 0.48);
    const squeeze =
      (this.awareness?.yieldSide ?? 0) *
      (1 - this.ready) *
      (1 - occupied) *
      (this.down ? 0 : 1);
    if (Math.abs(squeeze) > 0.001) {
      this.twist("spine_01", squeeze * 0.165);
      this.twist("spine_03", squeeze * 0.226);
      this.twist("neck_01", -squeeze * 0.26);
    }
    if (this.support && !this.down) {
      // Load the hips when braking; the chest carries through the stop.
      const pelvis = this.bones.get("pelvis")!;
      pelvis.position.z -= 0.17 * Math.abs(this.load) + fold * 0.068;
      pelvis.position.x += this.impactSide * fold * 0.048 - 0.023 * squeeze;
      this.bones.get("spine_01")!.rotateX(this.load * 0.71);
      this.bones.get("spine_03")!.rotateX(this.load * 0.34);
      this.bones.get("neck_02")!.rotateX(-this.load * 0.47);
    }
    if (plantWeight > 0) {
      const beat = this.shuffle * 2 * Math.PI;
      // The rig's root changes Blender Z-up into scene Y-up.
      const pelvis = this.bones.get("pelvis")!;
      pelvis.position.z -= plantWeight * (0.058 + 0.021 * Math.cos(2 * beat));
      pelvis.position.x += plantWeight * 0.024 * Math.sin(beat);
    }
    for (const leg of this.legs)
      leg.step(
        this.x,
        this.z,
        this.yaw,
        this.vx,
        this.vz,
        this.shuffle,
        plantWeight,
        this.stance < 0.5,
      );
    if (!this.down)
      for (const leg of this.legs)
        leg.stride(
          this.phase,
          this.gait,
          this.blend,
          1 - smooth(this.ready) * (1 - lower),
          span,
          this.root.position,
          this.yaw,
        );
    if (!this.down)
      this.support?.update(
        dt,
        this.speed,
        this.yaw,
        plantWeight,
        y,
        Math.abs(this.load) > 0.016,
      );
    if (this.prop)
      this.prop.visible =
        this.ready > (this.twoHands ? 0.32 : 0.44) && !this.down;
    const spine = this.bones.get("spine_02")!;
    const drive = this.gait * this.blend * (1 - this.ready * (1 - lower));
    const pulse = Math.sin(this.phase * 2 * Math.PI);
    this.bones
      .get("spine_01")!
      .rotateX(drive * (0.193 - 0.028 * Math.cos(this.phase * 4 * Math.PI)));
    if (fold > 0.001) {
      this.twist("spine_03", this.impactSide * fold * 0.24);
      this.bones
        .get("clavicle_l")!
        .rotateX(-fold * (0.13 - 0.09 * this.impactSide));
      this.bones
        .get("clavicle_r")!
        .rotateX(-fold * (0.13 + 0.09 * this.impactSide));
    }
    spine.rotateX(
      fold * (0.21 + 0.12 * this.impactFore) +
        0.102 * this.panic +
        drive * 0.062,
    );
    if (drive > 0.005) {
      this.twist("spine_03", 0.075 * drive * pulse);
      this.bones.get("neck_02")!.rotateX(-0.135 * drive);
      if (lower > 0)
        this.bones.get("upperarm_r")!.rotateX(-0.08 * lower * pulse);
    }
    spine.rotateZ(this.lean + 0.06 * squeeze - fold * this.impactSide * 0.215);
    this.twist("neck_01", this.glance * 0.44);
    this.twist("head", this.glance * 0.43);
    this.bones.get("head")!.rotateX(0.17 * reaction + 0.12 * this.panic);
    const live = smooth(1 - this.down / 0.24);
    const carry = smooth((this.ready - 0.42) / 0.5) * live * (1 - 0.46 * fold);
    const holding =
      carry *
      (1 - lower) *
      (1 - smooth((1.63 - this.reload) * 6) * smooth(this.reload * 5));
    const resting =
      (1 - occupied) * (1 - this.blend) * (1 - smooth(this.ready * 3)) * live;
    this.reach?.pose(
      this.yaw,
      holding,
      smooth(this.stance),
      reading * live,
      lower * carry,
      resting,
      pulse,
      this.rng,
      this.alertness,
      this.kick,
      squeeze,
      phone,
      stow,
    );
    this.talking?.pose(this.yaw);
    const constrained = Math.max(holding, phone, lower * carry);
    this.continuity?.apply(
      dt,
      Math.max(constrained, smooth(this.ready * 1.53)),
      this.down,
    );
    if (!this.down) this.reach?.trace(dt, this.root.position, constrained);
    this.talking?.holdPhone(phone, stow);
    const pitch = (this.awareness?.pitch ?? 0) * (1 - holding) * (1 - reading);
    const tracking = Math.max(
      smooth(pitch / 0.17) * 0.82,
      curious * 0.84,
      this.alertness * 0.79,
      holding * 0.932,
      drive * 0.49,
    );
    this.reach?.look(
      this.yaw + this.glance * 0.88 - 0.056 * reading,
      pitch + 0.047 + 0.032 * holding + 0.51 * reading + 0.041 * drive,
      Math.max(tracking, reading * 0.93) * live * (1 - reaction * 0.9),
    );
    this.landed = false;
    if (this.down) {
      const t = this.down,
        release = 0.257;
      if (!this.fall) {
        const buckle = smooth(t / release);
        this.take("Squat").apply(0.693 * buckle, 0.64 * buckle, 0.74 * buckle);
        spine.rotateX(buckle * (0.081 + this.fallDirection * 0.085));
        spine.rotateZ(this.side * buckle * 0.245);
        this.bones.get("head")!.rotateX(0.236 * buckle);
        if (t >= release)
          this.fall = new Fall(
            this.bones,
            this.yaw,
            this.side,
            this.fallX,
            this.fallZ,
            this.fallDirection,
          );
      }
      if (this.fall) {
        this.fall.update(Math.min(dt, t - release));
        if (!this.struck && this.fall.impulse > 1.3) {
          this.landed = true;
          this.struck = true;
        }
        const center = this.fall.center;
        this.shadow.position.copy(this.root.worldToLocal(vec.copy(center)));
        this.shadow.position.y = ground(center) - ground(this) + 0.013;
        this.shadow.scale.set(1.36, 1.35, 1);
      }
    }
    this.neck?.solve();
    this.bends?.solve();
    this.expression?.update(
      dt,
      wrap(look - this.yaw) - this.glance * 0.87,
      Math.max(this.ready * 0.87, this.alertness),
      reaction,
      this.down,
    );
    for (const part of this.floats) part.update(dt, this.yaw, this.down);
    let touched = false;
    for (let i = 0; i < this.soles.length; i++) {
      const s = this.soles[i],
        leg = this.legs[i];
      leg.foot.getWorldPosition(vec);
      const foot = leg.ball.getWorldPosition(sole);
      if (leg.touchdown(vec, foot)) touched = true;
      const angle = Math.atan2(foot.x - vec.x, foot.z - vec.z) - this.yaw;
      const floor = ground(foot);
      const clearance = Math.max(
        0,
        Math.min(foot.y - 0.008, vec.y - 0.075) - floor,
      );
      s.material.opacity = 0.98 * smooth(1 - clearance / 0.235);
      s.visible = s.material.opacity > 0.02;
      if (s.visible) {
        vec.lerp(foot, 0.51);
        vec.y = floor + 0.009;
        s.position.copy(this.root.worldToLocal(vec));
        s.rotation.set(-Math.PI / 2, angle, 0, "YXZ");
      }
    }
    const contact = this.legs.length
      ? touched
      : plantWeight > 0.5
        ? prior !== Math.floor(this.shuffle * 2)
        : old !== Math.floor(this.phase * 2);
    return contact && this.speed > 0.4 && !this.down;
  }
}
