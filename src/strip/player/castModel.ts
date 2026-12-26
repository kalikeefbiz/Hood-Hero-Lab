// How a one-piece person (scripts/bake-cast.mjs) is drawn: body, face and clothes are one mesh with one
// picture, at three levels of detail. Everyone made from the same file shares its geometry and textures;
// only the pose, the colours of a passerby's clothes and the level shown belong to one person.
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

/** Colours for the dye zones bake-cast.mjs marks: tops, outer layers, trousers, skin and hair, shoes. */
export interface Tints { top?: string; outer?: string; legs?: string; feet?: string }
const ZONES = ["", "top", "outer", "legs", "", "feet"] as const;

interface Level { lod: number; piece: string | null; geometry: THREE.BufferGeometry }

/**
 * The sizes of a person's picture worth keeping. A scanned face is painted in small islands, and the smaller copies
 * of the picture blend neighbouring islands, so hair colour smears over the eyes a few steps away. People far off
 * don't use the picture at all.
 */
export const sharpest = <T>(sizes: T[] | undefined): T[] => (sizes ?? []).slice(0, 2);

interface Source { levels: Level[]; map: THREE.Texture; normalMap: THREE.Texture; raise: number }

// The same dual-quaternion skinning and corrective shapes as src/astra/deform.js, plus what the baked file
// carries per point: aux = (how much nearer the camera this layer is drawn, metal, roughness, dye zone).
const HEAD = `
attribute vec4 skinWeight, skinIndex, _correct0, _correct1, _correct2, _correct3, _aux;
uniform vec4 weights[4];
uniform vec3 tints[6];
uniform highp sampler2D palette;
varying vec3 vTone;
varying vec2 vMetal;
#ifdef FAR_PERSON
attribute vec4 _tone;
#endif
vec4 bone(int k){return texelFetch(palette,ivec2(k,0),0);}
vec3 rotateQ(vec4 r,vec3 v){return v+2.*cross(r.xyz,cross(r.xyz,v)+r.w*v);}
`;
const POSE = `
ivec4 idx=ivec4(skinIndex)*2;
vec4 a=bone(idx.x),b=bone(idx.y),c=bone(idx.z),d=bone(idx.w);
vec4 w=skinWeight*vec4(1.,dot(a,b)<0.?-1.:1.,dot(a,c)<0.?-1.:1.,dot(a,d)<0.?-1.:1.);
vec4 qr=a*w.x+b*w.y+c*w.z+d*w.w;
vec4 qd=bone(idx.x+1)*w.x+bone(idx.y+1)*w.y+bone(idx.z+1)*w.z+bone(idx.w+1)*w.w;
float normQ=inversesqrt(max(.000001,dot(qr,qr)));
qr*=normQ;qd*=normQ;
vMetal=_aux.yz*.01;
vTone=tints[int(_aux.w+.5)];
#ifdef FAR_PERSON
vec3 tone=_tone.rgb/255.; // 0 to 255 as stored, square root of the colour
vTone*=tone*tone;
#endif
`;

function patch(material: THREE.Material, uniforms: Record<string, THREE.IUniform>, far: boolean, shade: boolean) {
  material.defines = { ...material.defines, ...(far ? { FAR_PERSON: "" } : {}) };
  material.customProgramCacheKey = () => `cast-${far}-${shade}`;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", `#include <common>\n${HEAD}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${shade ? "" : POSE}
#ifndef FAR_PERSON
transformed+=normal*0.000001*(dot(_correct0,weights[0])+dot(_correct1,weights[1])+dot(_correct2,weights[2])+dot(_correct3,weights[3]));
#endif
transformed=rotateQ(qr,transformed)+2.*(qr.w*qd.xyz-qd.w*qr.xyz+cross(qr.xyz,qd.xyz));`)
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n${POSE}objectNormal=rotateQ(qr,objectNormal);`)
      .replace("#include <project_vertex>", `#include <project_vertex>
${shade ? "{ vec4 near=projectionMatrix*vec4(mvPosition.xy,mvPosition.z+_aux.x*.0002,1.); gl_Position.z=near.z/near.w*gl_Position.w; }" : ""}`);
    if (!shade) return;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vTone; varying vec2 vMetal;")
      .replace("#include <color_fragment>", "diffuseColor.rgb*=vTone;")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor=vMetal.y;")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor=vMetal.x;");
  };
}

/** Files in use, per loader (one city), with how many people are drawn from each. */
const sources = new WeakMap<GLTFLoader, Map<string, { users: number; source: Promise<Source> }>>();

function take(loader: GLTFLoader, url: string) {
  let files = sources.get(loader);
  if (!files) sources.set(loader, (files = new Map()));
  let entry = files.get(url);
  if (!entry) {
    const source = loader.loadAsync(url).then((gltf): Source => {
      const levels: Level[] = [];
      let map!: THREE.Texture, normalMap!: THREE.Texture;
      gltf.scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        // Names lose their punctuation in the loader ("LOD0:mega-chain"); userData.name keeps the file's own.
        const [level, piece] = String(mesh.userData.name ?? mesh.name).split(":");
        levels.push({ lod: Number(level.slice(3)), piece: piece ?? null, geometry: mesh.geometry });
        const m = mesh.material as THREE.MeshStandardMaterial;
        map ??= m.map!; normalMap ??= m.normalMap!;
      });
      map.anisotropy = 4;
      map.mipmaps = sharpest((map as THREE.CompressedTexture).mipmaps);
      return { levels, map, normalMap, raise: Number(gltf.userData.raise ?? 0) };
    });
    source.catch(() => files.delete(url)); // a dropped connection may try again
    files.set(url, (entry = { users: 0, source }));
  }
  const held = entry;
  held.users++;
  return {
    source: held.source,
    release() {
      if (--held.users > 0) return;
      files.delete(url);
      void held.source.then((s) => { for (const l of s.levels) l.geometry.dispose(); s.map.dispose(); s.normalMap.dispose(); }, () => {});
    },
  };
}

export class CastModel {
  readonly group = new THREE.Group();
  readonly ready: Promise<void>;
  raise = 0;
  /** The motion's corrective shape strengths; the owner writes them each time the pose changes. */
  readonly weights = { value: new Float32Array(16) };
  private meshes: { lod: number; piece: string | null; mesh: THREE.Mesh; caster: boolean }[] = [];
  private lod = 0;
  private shadow = true;
  private hidden = new Set<string>();
  private materials: THREE.Material[] = [];
  private release: () => void;
  private gone = false;

  constructor(loader: GLTFLoader, url: string, palette: THREE.Texture, tints: Tints = {}) {
    const held = take(loader, url);
    this.release = held.release;
    this.ready = held.source.then((s) => { if (!this.gone) this.build(s, palette, tints); });
  }

  private build(s: Source, palette: THREE.Texture, tints: Tints) {
    this.raise = s.raise;
    const uniforms = {
      palette: { value: palette }, weights: this.weights,
      tints: { value: ZONES.map((z) => new THREE.Color(z && tints[z] ? tints[z] : "#ffffff")) },
    };
    const make = (far: boolean) => {
      const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...(far ? {} : { map: s.map, normalMap: s.normalMap }) });
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
      patch(m, uniforms, far, true);
      patch(depth, uniforms, far, false);
      this.materials.push(m, depth);
      return { m, depth };
    };
    const near = make(false), far = make(true);
    // Up close, the middle copy throws the shadow: nobody can tell, and it has a fifth of the triangles. It has to be
    // in the scene for that, so it is "drawn" there with a material that leaves no mark.
    const unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide });
    this.materials.push(unseen);
    for (const l of s.levels) {
      if (!l.geometry.index?.count) continue;
      const { m, depth } = l.lod ? far : near;
      const add = (material: THREE.Material, lod: number, caster: boolean) => {
        const mesh = new THREE.Mesh(l.geometry, material);
        mesh.customDepthMaterial = depth;
        mesh.name = caster ? "shadow" : `LOD${lod}`;
        mesh.receiveShadow = !caster;
        mesh.frustumCulled = false; // the pose moves them away from their rest shape; the living city culls whole people
        this.group.add(mesh);
        this.meshes.push({ lod, piece: l.piece, mesh, caster });
      };
      add(m, l.lod, false);
      if (l.lod === 1) add(unseen, 0, true);
    }
    this.apply();
  }

  /** Which copy to draw (0 close, 1 middle, 2 far) and whether it throws a shadow. */
  setLevel(lod: number, shadow: boolean) {
    if (lod === this.lod && shadow === this.shadow) return;
    this.lod = lod; this.shadow = shadow;
    this.apply();
  }
  /** Take a separate piece off (Mega's chain) or put it back. */
  show(piece: string, on: boolean) {
    if (on !== this.hidden.has(piece)) return;
    if (on) this.hidden.delete(piece); else this.hidden.add(piece);
    this.apply();
  }
  private apply() {
    const stand = this.meshes.some((m) => m.caster);
    for (const { lod, piece, mesh, caster } of this.meshes) {
      mesh.visible = lod === this.lod && !(piece && this.hidden.has(piece)) && (!caster || this.shadow);
      mesh.castShadow = this.shadow && (caster || lod > 0 || !stand);
    }
  }
  get level() { return this.lod; }

  dispose() {
    if (this.gone) return;
    this.gone = true;
    this.group.removeFromParent();
    for (const m of this.materials) m.dispose();
    this.release();
  }
}
