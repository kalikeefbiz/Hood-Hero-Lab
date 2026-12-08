// Lightweight procedural handgun mesh, pooled combat VFX (muzzle flashes, tracers, impact sparks),
// and short-lived fallen-participant visuals. Zero dynamic lights (preserves mobile shader cache);
// all geometries, materials and textures are shared and pooled.
import * as THREE from "three";

// ---------------------------------------------------------------- shared handgun mesh (Law-19)
let sharedSlideGeo: THREE.BoxGeometry | null = null;
let sharedGripGeo: THREE.BoxGeometry | null = null;
let sharedBarrelGeo: THREE.CylinderGeometry | null = null;
let sharedGuardGeo: THREE.BoxGeometry | null = null;
let sharedMetalMat: THREE.MeshStandardMaterial | null = null;
let sharedGripMat: THREE.MeshStandardMaterial | null = null;

function ensureHandgunAssets() {
  if (!sharedSlideGeo) {
    sharedSlideGeo = new THREE.BoxGeometry(0.032, 0.038, 0.19);
    sharedGripGeo = new THREE.BoxGeometry(0.028, 0.11, 0.052);
    sharedBarrelGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.04, 6);
    sharedGuardGeo = new THREE.BoxGeometry(0.014, 0.028, 0.05);
    sharedMetalMat = new THREE.MeshStandardMaterial({
      color: 0x22262e,
      roughness: 0.35,
      metalness: 0.78,
    });
    sharedGripMat = new THREE.MeshStandardMaterial({
      color: 0x16171b,
      roughness: 0.85,
      metalness: 0.08,
    });
  }
}

/**
 * Creates a lightweight Law-19 handgun mesh (~80 triangles) using shared geometry/materials.
 * Local orientation: +Z is the muzzle direction, +Y is up, origin is at the grip center.
 */
export function createHandgunMesh(): THREE.Group {
  ensureHandgunAssets();
  const group = new THREE.Group();
  group.name = "weapon-law-19";

  const slide = new THREE.Mesh(sharedSlideGeo!, sharedMetalMat!);
  slide.position.set(0, 0.055, 0.045);
  slide.castShadow = true;

  const barrel = new THREE.Mesh(sharedBarrelGeo!, sharedMetalMat!);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.055, 0.15);

  const grip = new THREE.Mesh(sharedGripGeo!, sharedGripMat!);
  grip.position.set(0, -0.005, -0.015);
  grip.rotation.x = -0.22;
  grip.castShadow = true;

  const guard = new THREE.Mesh(sharedGuardGeo!, sharedGripMat!);
  guard.position.set(0, 0.022, 0.035);

  group.add(slide, barrel, grip, guard);
  return group;
}

// ---------------------------------------------------------------- pooled VFX (no dynamic lights)
function makeGlowTexture(inner: string, mid: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 2, 32, 32, 30);
  grad.addColorStop(0, inner);
  grad.addColorStop(0.45, mid);
  grad.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeStatusLabel(text: string, bg: string): THREE.Sprite {
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const font = "700 22px system-ui, sans-serif";
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 26;
  c.height = 38;
  g.font = font;
  g.fillStyle = bg;
  g.beginPath();
  g.roundRect(0, 0, c.width, c.height, 16);
  g.fill();
  g.fillStyle = "#fff8f0";
  g.textBaseline = "middle";
  g.textAlign = "center";
  g.fillText(text, c.width / 2, c.height / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }),
  );
  sprite.scale.set((c.width / c.height) * 0.42, 0.42, 1);
  sprite.renderOrder = 998;
  return sprite;
}

interface FlashItem {
  sprite: THREE.Sprite;
  life: number;
  maxLife: number;
  baseScale: number;
}

interface TracerItem {
  line: THREE.Line;
  pos: THREE.BufferAttribute;
  mat: THREE.LineBasicMaterial;
  life: number;
  maxLife: number;
}

interface FallenVisual {
  root: THREE.Group;
  label: THREE.Sprite;
  life: number;
  fallProgress: number;
}

const FLASH_POOL_SIZE = 10;
const TRACER_POOL_SIZE = 10;

export class CombatVfxPool {
  private readonly group = new THREE.Group();
  private readonly flashTex: THREE.CanvasTexture;
  private readonly impactTex: THREE.CanvasTexture;
  private readonly flashes: FlashItem[] = [];
  private readonly tracers: TracerItem[] = [];
  private readonly fallen: FallenVisual[] = [];
  private flashCursor = 0;
  private tracerCursor = 0;

  private readonly fallenBodyGeo = new THREE.CapsuleGeometry(0.21, 0.96, 4, 8);
  private readonly fallenHeadGeo = new THREE.SphereGeometry(0.14, 10, 8);
  private readonly fallenMat = new THREE.MeshStandardMaterial({
    color: 0x5c5358,
    roughness: 0.85,
  });

  constructor(private readonly scene: THREE.Scene) {
    this.group.name = "combat-vfx";
    this.flashTex = makeGlowTexture("rgba(255,250,210,1)", "rgba(255,168,54,0.85)");
    this.impactTex = makeGlowTexture("rgba(255,220,160,1)", "rgba(235,88,62,0.85)");

    for (let i = 0; i < FLASH_POOL_SIZE; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.flashTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.flashes.push({ sprite, life: 0, maxLife: 0.08, baseScale: 0.5 });
    }

    for (let i = 0; i < TRACER_POOL_SIZE; i++) {
      const geo = new THREE.BufferGeometry();
      const pos = new THREE.BufferAttribute(new Float32Array(6), 3);
      geo.setAttribute("position", pos);
      const mat = new THREE.LineBasicMaterial({
        color: 0xffdc88,
        transparent: true,
        opacity: 0.9,
      });
      const line = new THREE.Line(geo, mat);
      line.visible = false;
      line.frustumCulled = false;
      this.group.add(line);
      this.tracers.push({ line, pos, mat, life: 0, maxLife: 0.12 });
    }

    this.scene.add(this.group);
  }

  /** Play muzzle flash + tracer + impact spark for an accepted shot (never for a rejected shot). */
  spawnShot(
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number },
    hit: boolean,
  ): void {
    // Muzzle flash
    const f = this.flashes[this.flashCursor++ % this.flashes.length]!;
    f.sprite.material.map = this.flashTex;
    f.sprite.material.opacity = 1;
    f.sprite.position.set(from.x, from.y, from.z);
    f.baseScale = 0.55;
    f.sprite.scale.set(f.baseScale, f.baseScale, 1);
    f.sprite.visible = true;
    f.life = 0.075;
    f.maxLife = 0.075;

    // Tracer line
    const tr = this.tracers[this.tracerCursor++ % this.tracers.length]!;
    tr.pos.setXYZ(0, from.x, from.y, from.z);
    tr.pos.setXYZ(1, to.x, to.y, to.z);
    tr.pos.needsUpdate = true;
    tr.mat.color.setHex(hit ? 0xff7654 : 0xffdf8a);
    tr.mat.opacity = 0.92;
    tr.line.visible = true;
    tr.life = 0.12;
    tr.maxLife = 0.12;

    // Impact spark
    const imp = this.flashes[this.flashCursor++ % this.flashes.length]!;
    imp.sprite.material.map = this.impactTex;
    imp.sprite.material.opacity = 1;
    imp.sprite.position.set(to.x, to.y, to.z);
    imp.baseScale = hit ? 0.72 : 0.36;
    imp.sprite.scale.set(imp.baseScale, imp.baseScale, 1);
    imp.sprite.visible = true;
    imp.life = hit ? 0.2 : 0.12;
    imp.maxLife = imp.life;
  }

  /**
   * Short-lived fallen visual for an NPC who was hit and immediately removed from LivingBlockSim
   * on the next sync (hospitalized or dead), so the player clearly sees the physical outcome.
   */
  spawnFallen(
    x: number,
    z: number,
    heading: number,
    name: string,
    outcome: "hospital" | "death",
  ): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    root.rotation.y = heading;

    const pivot = new THREE.Group();
    pivot.name = "fall-pivot";
    const body = new THREE.Mesh(this.fallenBodyGeo, this.fallenMat);
    body.position.y = 0.72;
    body.castShadow = true;
    const head = new THREE.Mesh(this.fallenHeadGeo, this.fallenMat);
    head.position.y = 1.54;
    head.castShadow = true;
    pivot.add(body, head);
    root.add(pivot);

    const text = outcome === "death" ? `${name} · DOWN` : `${name} · HOSPITALIZED`;
    const bg = outcome === "death" ? "rgba(150,24,24,0.92)" : "rgba(180,82,24,0.92)";
    const label = makeStatusLabel(text, bg);
    label.position.set(x, 1.35, z);

    this.group.add(root, label);
    this.fallen.push({ root, label, life: 14, fallProgress: 0 });
  }

  update(dt: number): void {
    for (const f of this.flashes) {
      if (f.life <= 0) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.sprite.visible = false;
      } else {
        const k = f.life / f.maxLife;
        f.sprite.material.opacity = k;
        const sc = f.baseScale * (0.65 + 0.35 * k);
        f.sprite.scale.set(sc, sc, 1);
      }
    }

    for (const tr of this.tracers) {
      if (tr.life <= 0) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.line.visible = false;
      } else {
        tr.mat.opacity = (tr.life / tr.maxLife) * 0.9;
      }
    }

    for (let i = this.fallen.length - 1; i >= 0; i--) {
      const f = this.fallen[i]!;
      f.life -= dt;
      if (f.fallProgress < 1) {
        f.fallProgress = Math.min(1, f.fallProgress + dt * 3.2);
        const pivot = f.root.getObjectByName("fall-pivot");
        if (pivot) {
          const ease = 1 - (1 - f.fallProgress) * (1 - f.fallProgress);
          pivot.rotation.x = -ease * (Math.PI * 0.48);
          pivot.position.y = ease * 0.2;
        }
      }
      if (f.life <= 0) {
        this.group.remove(f.root, f.label);
        f.label.material.map?.dispose();
        f.label.material.dispose();
        this.fallen.splice(i, 1);
      }
    }
  }

  clearFallen(): void {
    for (const f of this.fallen) {
      this.group.remove(f.root, f.label);
      f.label.material.map?.dispose();
      f.label.material.dispose();
    }
    this.fallen.length = 0;
  }

  dispose(): void {
    this.clearFallen();
    for (const f of this.flashes) f.sprite.material.dispose();
    for (const tr of this.tracers) {
      tr.line.geometry.dispose();
      tr.mat.dispose();
    }
    this.flashTex.dispose();
    this.impactTex.dispose();
    this.fallenBodyGeo.dispose();
    this.fallenHeadGeo.dispose();
    this.fallenMat.dispose();
    this.scene.remove(this.group);
  }
}
