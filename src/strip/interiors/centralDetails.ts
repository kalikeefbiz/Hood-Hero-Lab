import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NORTH_DOORS } from "../northDoors";

const doors = NORTH_DOORS.filter((d) => d.locationId === "downtown.precinct");

/** The block owns all architecture and furniture. Add only the two moving
 * doors and a shared lettering atlas while the station is in range. */
export function centralDetails(scene: THREE.Scene, url: (p: string) => string) {
  const root = new THREE.Group();
  root.name = "Central Precinct";
  const leaves: { door: THREE.Group; x: number; sign: number }[] = [];
  let badge: THREE.Texture | undefined;
  const ink = new THREE.MeshBasicMaterial({
    alphaTest: 0.35,
    side: THREE.DoubleSide,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x609499,
    transparent: true,
    opacity: 0.26,
    roughness: 0.13,
    metalness: 0.4,
    depthWrite: false,
  });
  const frame = new THREE.MeshStandardMaterial({
    color: 0x413c26,
    metalness: 0.5,
    roughness: 0.36,
  });
  const labels: THREE.BufferGeometry[] = [];
  function build() {
    const atlas = document.createElement("canvas");
    atlas.width = 1024;
    atlas.height = 1024;
    const g = atlas.getContext("2d")!;
    function panel(
      x: number,
      y: number,
      z: number,
      w: number,
      h: number,
      angle: number,
      u: number,
      v: number,
      a: number,
      b: number,
      onFloor = false,
    ) {
      const geo = new THREE.PlaneGeometry(w, h);
      const uv = geo.attributes.uv;
      for (let i = 0; i < 4; i++)
        uv.setXY(
          i,
          (u + uv.getX(i) * a) / 1024,
          1 - (v + (1 - uv.getY(i)) * b) / 1024,
        );
      if (onFloor) geo.rotateX(-Math.PI / 2);
      labels.push(geo.rotateY(angle).translate(x, y, z));
    }
    g.textAlign = "center";
    g.textBaseline = "middle";
    const gold = g.createLinearGradient(0, 0, 0, 144);
    gold.addColorStop(0, "#f7cf74");
    gold.addColorStop(0.4, "#fff2bf");
    gold.addColorStop(0.56, "#e2a446");
    gold.addColorStop(1, "#ffdc77");
    g.fillStyle = gold;
    g.font = "bold 103px Georgia,serif";
    g.fillText("STIXX CITY POLICE", 512, 62, 990);
    g.font = "bold 47px Georgia,serif";
    g.fillStyle = "#ffdb85";
    g.fillText("C E N T R A L   P R E C I N C T", 512, 147, 870);
    panel(129, 4.59, 17.496, 9.44, 1.23, Math.PI, 0, 0, 1024, 186);
    let n = 0;
    function sign(
      name: string,
      x: number,
      y: number,
      z: number,
      w: number,
      angle = Math.PI,
    ) {
      const u = (n % 2) * 512,
        v = 512 + Math.floor(n / 2) * 80;
      n++;
      g.fillStyle = "#303820";
      g.fillRect(u, v, 512, 80);
      g.strokeStyle = "#dcaf58";
      g.lineWidth = 3;
      g.strokeRect(u + 4, v + 4, 504, 72);
      g.fillStyle = "#ffe29c";
      g.font = "bold 45px Georgia, serif";
      g.fillText(name, u + 256, v + 42, 472);
      panel(x, y, z, w, 0.35, angle, u, v, 512, 80);
    }
    sign("RECORDS", 126, 0.75, 25.486, 1.9);
    sign("DISPATCH", 132, 0.75, 25.486, 1.9);
    sign("BOOKING", 120, 0.72, 31.486, 2);
    sign("CHIEF'S OFFICE", 122.32, 1.83, 24.8, 2.4, Math.PI / 2);
    sign("INTERVIEW  01", 135.86, 2.96, 23.3, 2.35, -Math.PI / 2);
    sign("INTERVIEW  02", 135.86, 2.96, 29.3, 2.35, -Math.PI / 2);
    sign("EVIDENCE", 138.3, 2.65, 32.88, 2.5);
    sign("PROPERTY", 134.88, 2.31, 36.9, 1.92, -Math.PI / 2);
    for (let i = 0; i < 4; i++)
      sign("HOLDING   0" + (i + 1), 118 + i * 4, 2.68, 35.93, 1.96);
    panel(129, 6.82, 20.312, 2.72, 3.11, Math.PI, 0, 188, 288, 321);
    // The reverse side of the lintel and the terrazzo inlay in the lobby.
    panel(129, 3.6, 21.125, 0.54, 0.61, 0, 0, 188, 288, 321);
    panel(129, 0.041, 25.9, 2.28, 2.56, Math.PI, 0, 188, 288, 321, true);
    ink.map = new THREE.CanvasTexture(atlas);
    ink.map.colorSpace = THREE.SRGBColorSpace;
    ink.map.anisotropy = 4;
    badge = new THREE.TextureLoader().load(
      url("assets/models/scpd.png"),
      (tex) => {
        if (!ink.map || badge !== tex) {
          tex.dispose();
          return;
        }
        g.drawImage(tex.image, 1, 189, 285, 319);
        ink.map.needsUpdate = true;
        tex.dispose();
      },
    );
    root.add(new THREE.Mesh(mergeGeometries(labels), ink));
    for (const geo of labels) geo.dispose();
    labels.length = 0;
    const trim = mergeGeometries([
      ...[-0.61, 0.61].map((x) =>
        new THREE.BoxGeometry(0.067, 3.22, 0.09).translate(x, 0, 0),
      ),
      ...[-1.55, 1.55, -0.54].map((y) =>
        new THREE.BoxGeometry(1.22, 0.1, 0.09).translate(0, y, 0),
      ),
    ]);
    const pane = new THREE.BoxGeometry(1.22, 3.14, 0.035);
    for (const {
      x,
      door: [, z],
    } of doors)
      for (const sign of [-1, 1]) {
        const door = new THREE.Group();
        door.add(new THREE.Mesh(trim, frame), new THREE.Mesh(pane, glass));
        door.position.set(x + sign * 0.625, 1.61, z - 0.145 + sign * 0.064);
        root.add(door);
        leaves.push({ door, x, sign });
      }
    scene.add(root);
  }
  function dispose() {
    root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    root.removeFromParent();
    root.clear();
    ink.map?.dispose();
    ink.map = null;
    badge?.dispose();
    badge = undefined;
    ink.dispose();
    glass.dispose();
    frame.dispose();
    leaves.length = 0;
  }
  function update(x: number, z: number, dt: number) {
    const distance = Math.hypot(x - 129, z - 23);
    if (distance > 100) {
      if (root.parent) dispose();
      return;
    }
    if (!root.parent) {
      if (distance > 85) return;
      build();
    }
    for (const { door, x: centre, sign } of leaves) {
      const near = Math.abs(x - centre) < 1.9 && Math.abs(z - 20.22) < 3;
      // The two leaves telescope onto separate tracks in front of the
      // outside pier. Neither leaf can slide into the other doorway.
      const target =
        centre +
        (near ? Math.sign(centre - 129) * 1.98 + sign * 0.042 : sign * 0.625);
      // Always clear the aperture if a save opens right on the sill.
      door.position.x =
        near && Math.abs(z - 20.22) < 0.95
          ? target
          : THREE.MathUtils.damp(door.position.x, target, 10, dt);
    }
  }
  return { update, dispose };
}
