import * as T from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { createSharedTextures } from "../strip/sharedTextures";
import { STREETS } from "../strip/layout";
import { parked } from "./space";

function sky() {
  const dome = new T.Mesh(
    new T.SphereGeometry(165, 40, 16),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 v; void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 v;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
    void main(){
      vec3 d=normalize(v);
      float y=max(d.y,0.);
      float s=max(dot(d,normalize(vec3(-.88,.25,.45))),0.);
      vec3 c=mix(vec3(.99,.75,.57),vec3(.28,.5,.69),smoothstep(-.08,.52,y));
      vec2 p=d.xz/(y+.05)*vec2(.83,1.32);
      float h=n(p)*.52+n(p*2.6)*.28+n(p*5.2)*.13+n(p*11.)*.07;
      c=mix(c,vec3(1.,.83,.72),smoothstep(.48,.8,h)*smoothstep(.0,.15,y)*.6);
      c+=vec3(1.,.65,.33)*(.28*pow(s,7.)+.6*pow(s,230.)+smoothstep(.99975,.99985,s));
      gl_FragColor=vec4(c,1.);
    }`,
    }),
  );
  dome.renderOrder = -100;
  return dome;
}

export class World {
  scene = new T.Scene();
  camera = new T.PerspectiveCamera(52, 1, 0.045, 190);
  renderer: T.WebGLRenderer;
  loader: GLTFLoader;
  sun = new T.DirectionalLight(0xffcd98, 3.75);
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
    r.toneMappingExposure = 1.08;
    r.shadowMap.enabled = true;
    r.shadowMap.type = T.PCFShadowMap;
    const env = new RoomEnvironment(),
      gen = new T.PMREMGenerator(r);
    const scene = this.scene;
    scene.environment = gen.fromScene(env, 0.035).texture;
    scene.environmentIntensity = 0.35;
    gen.dispose();
    env.dispose();
    scene.fog = new T.FogExp2(0xffc5a2, 0.023);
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
      new T.HemisphereLight(0xc4deff, 0xf1b59a, 1.22),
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
    const city = new T.Group();
    const boxes = new T.InstancedMesh(
      new T.BoxGeometry(),
      new T.MeshStandardMaterial({ roughness: 1 }),
      110,
    );
    const tmp = new T.Object3D();
    for (let i = 0; i < 110; i++) {
      const ang = i * 2.4,
        d = 74 + Math.sin(i * 13) * 11;
      const h = 4 + ((i * 13) % 12) * (i % 3 ? 1 : 0.25);
      tmp.position.set(
        -10 + d * Math.cos(ang),
        h / 2 - 1,
        51 + d * Math.sin(ang),
      );
      tmp.scale.set(4 + (i % 6), h, 5 + (i % 5));
      tmp.updateMatrix();
      boxes.setMatrixAt(i, tmp.matrix);
      boxes.setColorAt(
        i,
        new T.Color([0x63514e, 0x58525a, 0x846b5e, 0x49414b][i % 4]),
      );
    }
    city.add(boxes);
    this.scene.add(city);
    await Promise.all([
      ...jobs,
      ...["house-dark", "house-tan"].map(async (name, i) => {
        const house = await this.model("assets/strip/" + name + ".glb");
        for (let j = 0; j < 4; j++) {
          place(
            house.clone(),
            -44 + j * 19 + i * 9.5,
            65 + (j % 2) * 1.5,
            Math.PI,
          );
          place(house.clone(), -48 + j * 17 + i * 9, 36, 0);
        }
        for (let j = 0; j < 3; j++)
          place(house.clone(), 21 + i * 3, 32 + j * 18 + i * 9, -Math.PI / 2);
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
              o.material.color.set([0xffffff, 0x897269, 0x8397a4, 0x91909c][i]);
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
    this.sun.position.set(sx - 32, 17, sz + 16);
    this.renderer.render(this.scene, this.camera);
  }
}
