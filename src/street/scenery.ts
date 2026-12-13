import * as T from "three";
import horizon from "./art/reservoir-sky.webp";
import elm from "./art/elm.webp";
import { parked } from "./space";

export function sky() {
  const panorama = new T.TextureLoader().load(horizon);
  panorama.wrapS = T.MirroredRepeatWrapping;
  // Mirrored west/east joins. The skyline stays just above the real geometry.
  const dome = new T.Mesh(
    new T.SphereGeometry(165, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: { panorama: { value: panorama } },
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 v;
    uniform sampler2D panorama;
    void main(){
      vec3 d=normalize(v);
      float angle=atan(d.x,d.z)/3.14159265+.35;
      float y=.032+asin(clamp(d.y,-1.,1.))*1.06;
      vec3 c=texture2D(panorama,vec2(angle,y)).rgb;
      c=mix(c,vec3(.24,.31,.43),smoothstep(.78,1.48,y));
      c=mix(vec3(.4,.295,.29),c,smoothstep(-.01,.04,y));
      float sun=max(0.,dot(d,normalize(vec3(-.875,.165,.46))));
      c+=vec3(1.,.68,.27)*(.24*pow(sun,10.)+.5*pow(sun,270.)+smoothstep(.99964,.99971,sun));
      gl_FragColor=vec4(c,1.);
    }`,
    }),
  );
  dome.renderOrder = -100;
  return dome;
}

function random(seed: number) {
  return () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
}
export async function plantElms(scene: T.Scene) {
  const texture = await new T.TextureLoader().loadAsync(elm);
  texture.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshBasicMaterial({
    map: texture,
    alphaTest: 0.38,
    side: T.DoubleSide,
    toneMapped: false,
  });
  const plane = new T.PlaneGeometry(1, 1);
  plane.translate(0.025, 0.5, 0);
  const rnd = random(421);
  const points = [
    [-46, 43],
    [-34, 39],
    [-27, 40],
    [-21, 31],
    [-15, 30],
    [-4, 31],
    [5, 39],
    [17.6, 43],
    [19, 60],
    [4, 62],
    [-8, 62],
    [-17, 62],
    [-27, 62],
    [-38, 61.7],
    [-47, 62],
    [-51, 57],
    [-53, 48],
    [19, 34],
    [20, 69],
  ];
  const trees = new T.InstancedMesh(plane, mat, points.length * 2);
  const dummy = new T.Object3D();
  points.forEach(([x, z], i) => {
    const h = 8.5 + rnd() * 7,
      rot = rnd() * Math.PI;
    dummy.position.set(x, -0.13, z);
    for (let j = 0; j < 2; j++) {
      dummy.rotation.y = rot + j * Math.PI * 0.5;
      dummy.scale.set(h * (0.81 + rnd() * 0.24), h * (1 - 0.09 * j), 1);
      dummy.updateMatrix();
      trees.setMatrixAt(i * 2 + j, dummy.matrix);
      trees.setColorAt(
        i * 2 + j,
        new T.Color().setRGB(
          0.62 + rnd() * 0.28,
          0.51 + rnd() * 0.21,
          0.42 + rnd() * 0.25,
        ),
      );
    }
  });
  trees.castShadow = true;
  scene.add(trees);
}
function canvasMap(
  w: number,
  h: number,
  paint: (ctx: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  paint(canvas.getContext("2d")!);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}
export function roadWear(scene: T.Scene) {
  const rnd = random(614);
  const wear = canvasMap(2048, 1024, (g) => {
    // Tar repair seams, curb grime, scuffs and broken spots in the aggregate.
    for (let i = 0; i < 45000; i++) {
      g.fillStyle = i % 2 ? "rgba(35,27,28,.24)" : "rgba(238,204,174,.15)";
      g.fillRect(rnd() * 2048, rnd() * 1024, rnd() * 4 + 0.3, rnd() * 2 + 0.5);
    }
    for (let i = 0; i < 27; i++) {
      const start = rnd() * 2000;
      let x = start,
        y = rnd() * 1024;
      g.beginPath();
      g.moveTo(x, y);
      const slope = rnd() * 9 - 4.5;
      for (let j = 0; j < 85; j++) {
        x += rnd() * 8 - 1;
        y += slope + rnd() * 12 - 6;
        g.lineTo(x, y);
        if (rnd() < 0.1) {
          g.lineTo(x - 6, y + 8);
          g.lineTo(x - 10, y + 14);
          g.moveTo(x, y);
        }
      }
      g.lineWidth = rnd() * 3 + 0.6;
      g.strokeStyle = "rgba(21,15,18,.38)";
      g.stroke();
    }
    for (const y of [0, 1024]) {
      const grad = g.createLinearGradient(0, y, 0, y === 0 ? 125 : 899);
      grad.addColorStop(0, "#180f15ac");
      grad.addColorStop(0.18, "#21141b50");
      grad.addColorStop(1, "#21141b00");
      g.fillStyle = grad;
      g.fillRect(0, y === 0 ? 0 : 899, 2048, 125);
    }
    for (const y of [315, 476, 548, 716]) {
      g.fillStyle = "#18111c0a";
      for (let k = 0; k < 70; k++)
        g.fillRect(rnd() * 2048, y + rnd() * 22, rnd() * 285 + 30, rnd() * 12);
    }
  });
  wear.wrapS = T.RepeatWrapping;
  wear.repeat.x = 2.8;
  const road = new T.Mesh(
    new T.PlaneGeometry(54.6, 9.37),
    new T.MeshBasicMaterial({
      map: wear,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(-20.7, -0.147, 52.7);
  scene.add(road);
  const occlusion = canvasMap(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "#150f15f5");
    grad.addColorStop(0.55, "#181017c4");
    grad.addColorStop(1, "#18101700");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
  const geo = new T.PlaneGeometry(1, 1),
    material = new T.MeshBasicMaterial({
      map: occlusion,
      transparent: true,
      depthWrite: false,
    });
  const patch = (x: number, z: number, w: number, h: number, y: number) => {
    const s = new T.Mesh(geo, material);
    s.rotation.x = -Math.PI / 2;
    s.position.set(x, y, z);
    s.scale.set(w, h, 1);
    scene.add(s);
  };
  for (const [x, z] of parked) patch(x, z, 6.5, 2.6, -0.14);
  for (const x of [-22, -6.5, -8.8, -40]) patch(x, 47.5, 0.95, 0.86, 0.009);
  for (const x of [-24.5, -16, 1.8, -5.5]) patch(x, 45.44, 1.65, 1.26, 0.008);
  // Loose leaves at the curb.
  const leaves = new T.InstancedMesh(
    new T.CircleGeometry(1, 5),
    new T.MeshBasicMaterial(),
    220,
  );
  const obj = new T.Object3D();
  for (let i = 0; i < 220; i++) {
    obj.position.set(
      -44 + 49 * rnd(),
      -0.14,
      (i % 2 === 0 ? 48.02 : 57.37) + (i % 2 ? -1 : 1) * rnd() ** 4 * 1.4,
    );
    obj.rotation.set(-Math.PI / 2, 0, rnd() * Math.PI);
    obj.scale.set(0.02 + rnd() * 0.046, 0.019 + rnd() * 0.012, 1);
    obj.updateMatrix();
    leaves.setMatrixAt(i, obj.matrix);
    leaves.setColorAt(
      i,
      new T.Color([0x934726, 0x694333, 0xa8793d, 0x887343][i % 4]),
    );
  }
  scene.add(leaves);
}
