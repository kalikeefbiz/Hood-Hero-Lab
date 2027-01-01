import * as THREE from "three";

/** A small lens flare for the active bank. Depth testing keeps it behind
 * buildings and bodywork. No full-screen bloom or real-time point lights. */
function diffusion() {
  const width = 32;
  const rgba = new Uint8Array(width * width * 4);
  for (let y = 0; y < width; y++)
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width - 0.5,
        v = (y + 0.5) / width - 0.5;
      const i = (y * width + x) * 4;
      rgba[i] = rgba[i + 1] = rgba[i + 2] = 255;
      rgba[i + 3] = Math.round(
        225 * Math.max(0, 1 - Math.hypot(u, v) * 2) ** 2,
      );
    }
  const map = new THREE.DataTexture(rgba, width, width);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

/** Each car owns its lens materials. The opaque body, textures and wheel
 * geometry stay shared when a second unit is parked at Central. */
export function fitCruiser(model: THREE.Group, kit?: THREE.Group) {
  const box = new THREE.Box3().setFromObject(model, true);
  const scale = 4.75 / (box.max.x - box.min.x);
  const centre = box.getCenter(new THREE.Vector3());
  model.scale.multiplyScalar(scale);
  model.position.set(-centre.x, -box.min.y, -centre.z).multiplyScalar(scale);

  const lenses = new Map<string, THREE.MeshStandardMaterial>();
  const axles: THREE.Object3D[] = [];
  const slot = model.getObjectByName("SCPD_RoofSocket");
  let bar: THREE.Group | undefined;
  let number: THREE.Mesh | undefined;
  function finish(o: THREE.Object3D) {
    if (o.userData.tireRadius) axles.push(o);
    if (!(o instanceof THREE.Mesh)) return;
    o.castShadow = !o.material.transparent;
    o.receiveShadow = true;
    const name = o.material.name;
    // Keep thin gold lettering legible as the ride camera pulls away (#311).
    if (o.material.alphaTest > 0 && o.material.map) {
      Object.assign(o.material, { alphaTest: 0.02, transparent: true, depthWrite: false });
      o.material.map.anisotropy = 8;
      o.castShadow = false;
    }
    if (name === "Unit") number = o;
    if (name !== "SCPDRed" && name !== "SCPDBlue") return;
    // The bar and concealed packs share signals within a unit only.
    if (!lenses.has(name)) {
      const m: THREE.MeshStandardMaterial = o.material.clone();
      m.emissive.setHex(name === "SCPDRed" ? 0xff0610 : 0x054aff);
      m.emissiveIntensity = 0;
      lenses.set(name, m);
    }
    o.material = lenses.get(name)!;
    o.castShadow = false;
  }
  model.traverse(finish);
  const halos: {
    mesh: THREE.Mesh;
    material: THREE.SpriteMaterial;
    pair: THREE.Group;
  }[] = [];
  let glow: THREE.DataTexture | undefined;
  function illuminate(parent: THREE.Group) {
    const banks: THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >[] = [];
    parent.traverse((o) => {
      if (o instanceof THREE.Mesh && lenses.has(o.material.name)) banks.push(o);
    });
    for (const mesh of banks) {
      mesh.geometry.computeBoundingBox();
      const bounds = mesh.geometry.boundingBox!;
      const exterior = bounds.max.x - bounds.min.x < 0.5;
      glow ??= diffusion();
      const material = new THREE.SpriteMaterial({
        name: mesh.material.name,
        map: glow,
        transparent: true,
        depthWrite: false,
        opacity: 0.88,
        color: mesh.material.name === "SCPDRed" ? 0xff0c12 : 0x0c50ff,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      });
      const pair = new THREE.Group();
      halos.push({ mesh, material, pair });

      const centre = bounds.getCenter(new THREE.Vector3());
      for (const front of [true, false]) {
        const halo = new THREE.Sprite(material);
        halo.position.copy(centre);
        halo.position.x = front ? bounds.min.x - 0.008 : bounds.max.x + 0.008;
        halo.renderOrder = 1;
        halo.scale.set(exterior ? 1.38 : 0.81, exterior ? 0.48 : 0.42, 1);
        pair.add(halo);
      }
    }
  }
  let previous: { x: number; z: number } | undefined;
  let lastUnit = "214";
  const original = number?.material;
  let plate: THREE.MeshStandardMaterial | undefined;
  function identify(unit: string) {
    if (!number || !original || lastUnit === unit) return;
    lastUnit = unit;
    if (unit === "214") {
      number.material = original;
      return;
    }
    // Retain the authored quarter-panel UVs, swapping only this unit's ink.
    if (!plate) {
      const canvas = document.createElement("canvas");
      canvas.width = 300;
      canvas.height = 155;
      const map = new THREE.CanvasTexture(canvas);
      map.flipY = false;
      map.colorSpace = THREE.SRGBColorSpace;
      map.repeat.set(1024 / 300, 512 / 155);
      map.offset.set(0, -310 / 155);
      plate = (original as THREE.MeshStandardMaterial).clone();
      plate.map = plate.emissiveMap = map;
    }
    const ctx = (plate.map!.image as HTMLCanvasElement).getContext("2d")!;
    ctx.clearRect(0, 0, 300, 155);
    ctx.fillStyle = "#ffdb77";
    ctx.font = "italic bold 128px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText(unit, 150, 128, 284);
    plate.map!.needsUpdate = true;
    number.material = plate;
  }
  return {
    model,
    identify,
    equip(on: boolean) {
      if (!slot || !kit) return;
      if (on && !bar) {
        // Clone the optional scene on demand. Keep bounds and ride height
        // identical with the kit fitted or removed.
        bar = kit.clone();
        bar.name = "Removable light bar";
        bar.traverse(finish);
        if (glow) illuminate(bar);
      }
      if (on && bar && !bar.parent) slot.add(bar);
      if (!on) bar?.removeFromParent();
    },
    roll(pose?: { x: number; z: number }) {
      if (pose && previous) {
        const travel = Math.hypot(pose.x - previous.x, pose.z - previous.z);
        for (const axle of axles) {
          axle.rotation.z += travel / (scale * axle.userData.tireRadius);
        }
      }
      previous = pose;
    },
    flash(seconds: number, responding: boolean) {
      if (responding && !glow) {
        illuminate(model);
        if (bar && !bar.parent) illuminate(bar);
      }
      const step = Math.floor(seconds * 12) % 8;
      for (const lens of lenses.values()) {
        const pulse = lens.name === "SCPDRed" ? step : (step + 4) % 8;
        lens.emissiveIntensity =
          responding && (pulse === 0 || pulse === 2) ? 9 : 0;
      }
      for (const { mesh, material, pair } of halos) {
        material.visible = !!lenses.get(material.name)?.emissiveIntensity;
        if (responding && !pair.parent) mesh.add(pair);
        if (!responding) pair.removeFromParent();
      }
    },
    dispose() {
      model.removeFromParent();
      bar?.removeFromParent();
      for (const m of lenses.values()) m.dispose();
      for (const { material } of halos) material.dispose();
      glow?.dispose();
      plate?.map?.dispose();
      plate?.dispose();
    },
  };
}
