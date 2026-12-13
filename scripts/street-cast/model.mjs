// Bind new geometry against the joint centres, not the quantized mesh-local
// frames of the supplied actors. Only likeness meshes, action takes and the
// original hand prop survive the transplant.
import { NodeIO } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS,
  EXTMeshoptCompression,
} from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import { Matrix4 } from "three";
import { Surface, color, v, sat } from "./surface.mjs";

export const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });
const sources = {
  player: "protagonist-mc/protagonist-mc",
  "lil-deuce": "npc/lil-deuce",
  mookie: "npc/mookie",
};
export const cast = Object.keys(sources);
export async function readActor(id) {
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  return new Actor(
    id,
    await io.read("public/assets/models/characters/" + sources[id] + ".glb"),
  );
}

export class Actor {
  parts = [];
  constructor(id, doc) {
    this.id = id;
    this.player = id === "player";
    this.deuce = id === "lil-deuce";
    this.mookie = id === "mookie";
    this.doc = doc;
    const root = (this.root = doc.getRoot());
    const nodes = root.listNodes();
    this.nodes = new Map(nodes.map((n) => [n.getName(), n]));
    this.rig = this.nodes.get("GameRig");
    this.head = nodes.find((n) => n.getName().endsWith("_Head"));
    this.joints = this.head.getSkin().listJoints();
    this.p = (name) =>
      v().fromArray(this.nodes.get(name).getWorldTranslation());
    this.height = this.p("clavicle_l").y;
    this.waist = this.p("thigh_l").y;
    this.build = this.player ? 1 : this.deuce ? 0.984 : 1.092;
    this.skinColor = color(
      this.player ? 0xb27c64 : this.deuce ? 0x905b43 : 0x87583e,
    );
    this.outer = color(
      this.player ? 0x302f32 : this.deuce ? 0xa5a1a0 : 0x211f22,
    );
    this.rib = color(this.player ? 0x272629 : this.deuce ? 0x918e8c : 0x18171a);
    this.denim = color(
      this.player ? 0x35343a : this.deuce ? 0x4a5d78 : 0x262529,
    );
    this.tee = color(this.player ? 0xedece6 : 0xe3dfd8);
    this.fleece = this.part("BrushedCotton", 0.9);
    this.trousers = this.part("Twill", 0.82);
    this.skin = this.part("Dermis", 0.61);
    this.silver = this.part("Hardware", 0.24, 0.8);
    this.leather = this.part("Leather", 0.61);
    this.hair = this.part("Curls", 0.87);
  }
  part(...args) {
    const s = new Surface(...args);
    this.parts.push(s);
    return s;
  }
  bone(name, parent, position) {
    const node = this.nodes.get(parent);
    const local = position
      .clone()
      .applyMatrix4(new Matrix4().fromArray(node.getWorldMatrix()).invert());
    const child = this.doc.createNode(name).setTranslation(local.toArray());
    node.addChild(child);
    this.nodes.set(name, child);
    this.joints.push(child);
    return child;
  }
  accessor(type, array, normalized = false) {
    return this.doc
      .createAccessor()
      .setType(type)
      .setBuffer(this.root.listBuffers()[0])
      .setArray(array)
      .setNormalized(normalized);
  }
  removeGarments() {
    const root = this.root;
    for (const node of root.listNodes()) {
      const mesh = node.getMesh();
      if (!mesh || node === this.head || node.getName() === "Law19") continue;
      node.dispose();
      for (const p of mesh.listPrimitives()) p.dispose();
      mesh.dispose();
    }
    const unused = (p) => p.listParents().every((t) => t === root);
    for (const p of [
      ...root.listSkins(),
      ...root.listMaterials(),
      ...root.listTextures(),
      ...root.listAccessors(),
    ])
      if (unused(p)) p.dispose();
  }
  bind() {
    const skin = this.doc
      .createSkin("Street")
      .setSkeleton(this.nodes.get("root"));
    const jointMap = new Map();
    const bind = this.joints.flatMap((node, i) => {
      skin.addJoint(node);
      jointMap.set(node.getName(), i);
      return new Matrix4().fromArray(node.getWorldMatrix()).invert().toArray();
    });
    skin.setInverseBindMatrices(this.accessor("MAT4", new Float32Array(bind)));
    this.weight = (weights, joints, values) => {
      const ordered =
        typeof weights === "string"
          ? [[weights, 1]]
          : Object.entries(weights)
              .filter(([, f]) => f > 0.0001)
              .sort((a, b) => b[1] - a[1])
              .slice(0, 4);
      if (!ordered.length) throw Error("Unweighted vertex");
      const sum = ordered.reduce((n, [, w]) => n + w, 0);
      let left = 255;
      for (let i = 0; i < 4; i++) {
        const influence = ordered[i];
        if (!influence) {
          joints.push(0);
          values.push(0);
          continue;
        }
        const [joint, weight] = influence;
        if (!jointMap.has(joint)) throw Error("Unknown joint " + joint);
        const units =
          i === ordered.length - 1
            ? left
            : Math.min(left, Math.round((weight / sum) * 255));
        left -= units;
        joints.push(jointMap.get(joint));
        values.push(units);
      }
    };
    return skin;
  }
  mesh(s, skin) {
    const { doc } = this;
    const positions = [],
      normals = [],
      uv = [],
      colors = [],
      indices = [],
      weights = [];
    for (const point of s.points) {
      positions.push(
        ...point.p.toArray().map((k) => Math.round(k * 10000) / 10000),
      );
      normals.push(...point.normal.toArray().map((k) => Math.round(k * 127)));
      colors.push(...point.c.toArray().map((k) => Math.round(sat(k) * 65535)));
      uv.push(...(point.uv ?? [0, 0]).map((k) => Math.round(k * 4096) / 4096));
      this.weight(point.w, indices, weights);
    }
    const material =
      s.material ??
      doc
        .createMaterial(s.name)
        .setDoubleSided(true)
        .setMetallicFactor(s.metal)
        .setRoughnessFactor(s.rough);
    const prim = doc
      .createPrimitive()
      .setIndices(
        this.accessor(
          "SCALAR",
          new (s.points.length > 65535 ? Uint32Array : Uint16Array)(s.indices),
        ),
      )
      .setAttribute(
        "POSITION",
        this.accessor("VEC3", new Float32Array(positions)),
      )
      .setAttribute(
        "NORMAL",
        this.accessor("VEC3", new Int8Array(normals), true),
      )
      .setAttribute(
        "COLOR_0",
        this.accessor("VEC3", new Uint16Array(colors), true),
      )
      .setAttribute("TEXCOORD_0", this.accessor("VEC2", new Float32Array(uv)))
      .setAttribute("JOINTS_0", this.accessor("VEC4", new Uint8Array(indices)))
      .setAttribute(
        "WEIGHTS_0",
        this.accessor("VEC4", new Uint8Array(weights), true),
      )
      .setMaterial(material);
    const mesh = doc.createMesh(s.name).addPrimitive(prim);
    if (s.points.some((p) => p.flex)) {
      for (const side of [1, -1]) {
        const delta = new Float32Array(3 * s.points.length);
        s.points.forEach(({ flex }, i) => {
          if (flex?.side === side) flex.delta.toArray(delta, 3 * i);
        });
        prim.addTarget(
          doc
            .createPrimitiveTarget()
            .setAttribute("POSITION", this.accessor("VEC3", delta)),
        );
      }
      mesh
        .setWeights([0, 0])
        .setExtras({ targetNames: ["FlexLeft", "FlexRight"] });
    }
    this.rig.addChild(doc.createNode(s.name).setSkin(skin).setMesh(mesh));
  }
  finish() {
    const skin = this.bind();
    for (const s of this.parts) if (s.points.length) this.mesh(s, skin);
  }
  async write(path) {
    this.doc
      .createExtension(EXTMeshoptCompression)
      .setRequired(true)
      .setEncoderOptions({
        method: EXTMeshoptCompression.EncoderMethod.QUANTIZE,
      });
    await io.write(path, this.doc);
    const triangles = this.root
      .listMeshes()
      .reduce(
        (t, m) =>
          t +
          m
            .listPrimitives()
            .reduce((n, p) => n + p.getIndices().getCount() / 3, 0),
        0,
      );
    console.log(
      this.id,
      triangles.toLocaleString("en") + " tris",
      this.joints.length + " joints",
      this.parts
        .filter((s) => s.points.length)
        .map(
          (s) => s.name + " " + Math.round(s.indices.length / 300) / 10 + "k",
        )
        .join(", "),
    );
  }
}
