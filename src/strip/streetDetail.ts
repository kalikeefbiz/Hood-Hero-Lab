import { Box3, Sphere, Vector3, type Camera, type Mesh, type Object3D } from "three";

// Keep the exact glass, trees and lamps through the fog transition. The compressor groups the
// distant opaque shell into one extra primitive, so the switch needs no network or geometry work.
//
// Everywhere else a building is a dozen small pieces, one for each material. Those whose nearest side is
// deeper than the fog's end are flat color and are left out; past TRIM_DEPTH, where the fog hides most of
// the difference, a building also goes without its thin and small parts.
const FOG_ENDS = 161, TRIM_DEPTH = 118;
const TRIM = /Door(Red|Cream)|WhiteTrim|Bulb|Lens|Galvanized|DarkMetal|RustMetal|Fence|Graffiti|Decal|Bench|Wire|PaintYellow|PaintWhite|Grass/;

export function streetDetail() {
  const buildings: { root: Object3D; ball: Sphere; trim: Mesh[] }[] = [];
  const ahead = new Vector3(), to = new Vector3();
  const groups: { root: Object3D; shell: Mesh; near: Mesh[]; signs: Mesh[] }[] =
    [];
  return {
    /** A building or street that has no far copy (see register). It must be in its place already. */
    registerBuilding(root: Object3D) {
      root.updateMatrixWorld(true);
      const trim: Mesh[] = [];
      root.traverse((o) => {
        const mesh = o as Mesh;
        if (mesh.isMesh && mesh.visible && !Array.isArray(mesh.material) && TRIM.test(mesh.material.name)) trim.push(mesh);
      });
      buildings.push({ root, ball: new Box3().setFromObject(root).getBoundingSphere(new Sphere()), trim });
    },
    /** A model with a far copy (SC_Far) in it: one or the other is drawn, never both. False if it has none. */
    register(root: Object3D): boolean {
      let shell: Mesh | undefined;
      const near: Mesh[] = [],
        signs: Mesh[] = [];
      root.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh || Array.isArray(mesh.material)) return;
        const name = mesh.material.name;
        if (name === "SC_Far") shell = mesh;
        else if (/^SC_(North|Lettering|Fronts|Places|Mural|Bulb|Neon)$/.test(name))
          signs.push(mesh);
        else if (!/^SC_(Glass|Leaves)$/.test(name)) near.push(mesh);
      });
      if (!shell) return false;
      shell.visible = false;
      groups.push({ root, shell, near, signs });
      return true;
    },
    unregister(root: Object3D) {
      const i = groups.findIndex((g) => g.root === root);
      if (i >= 0) groups.splice(i, 1);
      const j = buildings.findIndex((b) => b.root === root);
      if (j >= 0) buildings.splice(j, 1);
    },
    /** `everything`: full detail at any distance (the fly camera, which has no fog to hide the switch). */
    update(camera: Camera, everything = false) {
      const eye = camera.position;
      camera.getWorldDirection(ahead);
      for (const { root, ball, trim } of buildings) {
        const depth = to.subVectors(ball.center, eye).dot(ahead) - ball.radius;
        root.visible = everything || depth < FOG_ENDS;
        if (!root.visible) continue;
        const near = everything || depth < TRIM_DEPTH;
        for (const mesh of trim) mesh.visible = near;
      }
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
