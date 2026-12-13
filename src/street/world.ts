import * as T from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { Body } from "./body";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { sky, plantElms, roadWear } from "./scenery";
import { createSharedTextures } from "../strip/sharedTextures";
import { STREETS } from "../strip/layout";
import { parked } from "./space";

export class World {
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(52, 1, 0.045, 190);
  renderer: T.WebGLRenderer;
  loader: GLTFLoader;
  sun = new T.DirectionalLight(0xffbf88, 3.45);
  people: Body[] = [];
  private frustum = new T.Frustum();
  private projection = new T.Matrix4();
  private volume = new T.Sphere(new T.Vector3(), 1.45);
  private attach;
  private dome = sky();
  private ktx = new KTX2Loader();
  constructor(canvas: HTMLCanvasElement) {
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    }));
    r.toneMapping = T.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.02;
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    const scene = this.scene;
    const environment = new RoomEnvironment(),
      gen = new T.PMREMGenerator(r);
    scene.environment = gen.fromScene(environment, 0.035).texture;
    scene.environmentIntensity = 0.29;
    environment.dispose();
    gen.dispose();
    scene.fog = new T.FogExp2(0xce9281, 0.018);
    const light = this.sun;
    light.castShadow = true;
    light.shadow.mapSize.set(1536, 1536);
    Object.assign(light.shadow.camera, {
      left: -21,
      right: 21,
      bottom: -21,
      top: 21,
      near: 1,
      far: 88,
    });
    light.shadow.normalBias = 0.018;
    light.shadow.bias = -0.00023;
    scene.add(
      new T.HemisphereLight(0xd5e0ff, 0xf3bdaf, 1.48),
      light,
      light.target,
      this.dome,
    );
    this.ktx.setTranscoderPath("./basis/").setWorkerLimit(2).detectSupport(r);
    this.loader = new GLTFLoader()
      .setKTX2Loader(this.ktx)
      .setMeshoptDecoder(MeshoptDecoder);
    this.attach = createSharedTextures(this.ktx, "./assets/tex/", 4);
    this.resize();
  }
  resize(scale = 1) {
    const w = innerWidth,
      h = innerHeight;
    this.renderer.setPixelRatio(
      Math.min(devicePixelRatio, 2, Math.sqrt(1420000 / (w * h))) * scale,
    );
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }
  async model(path: string) {
    const { scene } = await this.loader.loadAsync("./" + path);
    await this.attach(scene);
    scene.traverse((o) => {
      if (o instanceof T.Mesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        if (o.material.emissiveMap) o.material.emissiveIntensity = 0.55;
      }
    });
    return scene;
  }
  async populate() {
    const place = (g: T.Object3D, x: number, z: number, yaw = 0, y = 0) => {
      g.rotation.y = yaw;
      g.position.set(x, y, z);
      this.scene.add(g);
      return g;
    };
    const avenue = STREETS.find((s) => s.name === "Blocc Boy Boulevard")!;
    const jobs = avenue.assets.map(async (a) =>
      place(await this.model(a.file), a.x, a.z, a.rotY),
    );
    const floor = new T.Mesh(
      new T.PlaneGeometry(230, 230),
      new T.MeshStandardMaterial({ color: 0x575049 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    place(floor, 0, 50, 0, -0.18);
    roadWear(this.scene);
    await Promise.all([
      ...jobs,
      plantElms(this.scene),
      this.model("assets/reservoir/westside-warehouse.glb").then((g) =>
        place(g, -48.9, 52.55, Math.PI / 2),
      ),

      ...["house-dark", "house-tan"].map(async (name, i) => {
        const house = await this.model("assets/strip/" + name + ".glb");
        // Submit the row as a single draw per house material.
        const copies = new T.Group();
        const houseAt = (x: number, z: number, yaw = 0) => {
          const h = house.clone();
          h.position.set(x, 0, z);
          h.rotation.y = yaw;
          copies.add(h);
        };
        for (let j = 0; j < 4; j++) {
          houseAt(-44 + j * 19 + i * 9.5, 65 + (j % 2) * 1.5, Math.PI);
          houseAt(-48 + j * 17 + i * 9, 36, 0);
        }
        for (let j = 0; j < 3; j++)
          houseAt(21 + i * 3, 32 + j * 18 + i * 9, -Math.PI / 2);
        houseAt(-52, 41 + i * 22, Math.PI / 2);
        houseAt(-1 + i * 16, 76, Math.PI);
        houseAt(2 + i * 16, 23);
        copies.updateMatrixWorld(true);
        const batches = new Map<T.BufferGeometry, T.Mesh[]>();
        copies.traverse((obj) => {
          if (!(obj instanceof T.Mesh)) return;
          if (!batches.has(obj.geometry)) batches.set(obj.geometry, []);
          batches.get(obj.geometry)!.push(obj);
        });
        for (const [geo, parts] of batches) {
          const batch = new T.InstancedMesh(
            geo,
            parts[0].material,
            parts.length,
          );
          parts.forEach((part, k) => batch.setMatrixAt(k, part.matrixWorld));
          this.scene.add(batch);
        }
      }),
      this.model("assets/reservoir/reservoir-water-tower.glb").then((g) =>
        place(g, -44, 36, 0.85),
      ),
      this.model("assets/models/lowrider.glb").then((car) => {
        const box = new T.Box3().setFromObject(car);
        const size = box.getSize(new T.Vector3()),
          center = box.getCenter(new T.Vector3());
        const scale = 4.85 / Math.max(size.x, size.z);
        car.position.set(-center.x, -box.min.y, -center.z);
        const group = new T.Group();
        group.add(car);
        group.scale.setScalar(scale);
        parked.forEach(([x, z], i) => {
          const c = group.clone();
          c.traverse((o) => {
            if (o instanceof T.Mesh) {
              o.material = o.material.clone();
              o.material.metalness = 0.12;
              o.material.roughness = 0.42;
              o.material.color.set([0x8c7874, 0x676154, 0x6d7782, 0x484658][i]);
            }
          });
          place(
            c,
            x,
            z,
            (size.x > size.z ? 0 : Math.PI / 2) + (i % 2) * Math.PI,
            -0.15,
          );
        });
      }),
    ]);
  }
  draw(x: number, z: number) {
    this.dome.position.copy(this.camera.position);
    const sx = Math.round(x * 4) / 4,
      sz = Math.round(z * 4) / 4;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx - 32, 13, sz + 16);
    this.frustum.setFromProjectionMatrix(
      this.projection.multiplyMatrices(
        this.camera.projectionMatrix,
        this.camera.matrixWorldInverse,
      ),
    );
    for (const b of this.people) {
      this.volume.center.set(b.x, 0.85, b.z);
      // Keep nearby offscreen shadows, without animating distant skin on the GPU.
      b.root.visible =
        Math.hypot(x - b.x, z - b.z) < 5 ||
        this.frustum.intersectsSphere(this.volume);
    }
    this.renderer.render(this.scene, this.camera);
  }
}
