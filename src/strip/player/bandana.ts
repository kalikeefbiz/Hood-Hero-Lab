// The white bandana hanging out of the player's right back pocket (story/street.ts, systems/StreetName.ts `flag`).
// Its middle is the top of the cloth, at the right thigh joint's back pocket, hanging down -Y, front of the body +Z.
import * as THREE from "three";

const WIDE = 0.105, LONG = 0.3;

/** White cloth with a black border and a few rosettes: enough to read as a bandana from the game's camera. */
function print() {
  const c = document.createElement("canvas");
  c.width = 64; c.height = 160;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ece9e2"; g.fillRect(0, 0, 64, 160);
  g.strokeStyle = "#1c1c1f"; g.lineWidth = 3; g.strokeRect(6, -8, 52, 158);
  g.fillStyle = "#1c1c1f";
  for (let y = 14; y < 140; y += 26) for (const x of y % 52 === 14 ? [20, 44] : [32]) {
    g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
    for (let k = 0; k < 6; k++) { g.beginPath(); g.arc(x + 9 * Math.cos(k * 1.05), y + 9 * Math.sin(k * 1.05), 1.6, 0, 7); g.fill(); }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function bandana(): THREE.Mesh {
  const cloth = new THREE.PlaneGeometry(WIDE, LONG, 6, 8), at = cloth.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) {
    const down = 0.5 - at.getY(i) / LONG, across = at.getX(i) / WIDE;
    // Bunched where it goes into the pocket, loose and folded below, one corner longer than the other.
    at.setXYZ(i, at.getX(i) * (0.55 + 0.6 * down), -LONG * down * (1 + 0.18 * across), -0.012 * Math.sin(across * 9) * (0.4 + down) - 0.02 * Math.sin(down * Math.PI));
  }
  cloth.computeVertexNormals();
  const mesh = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ map: print(), roughness: 0.95, side: THREE.DoubleSide }));
  mesh.name = "bandana";
  mesh.castShadow = false;
  return mesh;
}
