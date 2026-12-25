import type { Mesh, Object3D, Vector3 } from "three";

// Keep the exact glass, trees and lamps through the fog transition. The compressor groups the
// distant opaque shell into one extra primitive, so the switch needs no network or geometry work.
export function streetDetail() {
  const groups: { root: Object3D; shell: Mesh; near: Mesh[]; signs: Mesh[] }[] =
    [];
  return {
    register(root: Object3D) {
      let shell: Mesh | undefined;
      const near: Mesh[] = [],
        signs: Mesh[] = [];
      root.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        const name = mesh.material.name;
        if (name === "SC_Far") shell = mesh;
        else if (/^SC_(North|Lettering|Mural|Bulb|Neon)$/.test(name))
          signs.push(mesh);
        else if (!/^SC_(Glass|Leaves)$/.test(name)) near.push(mesh);
      });
      if (!shell) return;
      shell.visible = false;
      groups.push({ root, shell, near, signs });
    },
    unregister(root: Object3D) {
      const i = groups.findIndex((g) => g.root === root);
      if (i >= 0) groups.splice(i, 1);
    },
    /** `everything`: full detail at any distance (the fly camera, which has no fog to hide the switch). */
    update(eye: Vector3, everything = false) {
      for (const { root, shell, near, signs } of groups) {
        const dx = root.position.x - eye.x,
          dz = root.position.z - eye.z;
        const d2 = dx * dx + dz * dz;
        // Beyond opaque fog plus the widest half-block. Use horizontal distance so looking
        // down from the inspection camera doesn't remove the roofs beneath it.
        root.visible = everything || d2 < 218 ** 2;
        if (!root.visible) continue;
        const far = !everything && d2 > (shell.visible ? 90 : 96) ** 2;
        if (shell.visible !== far) {
          shell.visible = far;
          for (const mesh of near) mesh.visible = !far;
        }
        for (const mesh of signs) mesh.visible = everything || d2 < 131 ** 2;
      }
    },
  };
}
