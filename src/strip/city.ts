// The walkable city: BHWE's live host. The real engine and Codex's location and street-conversation
// APIs on the player's Lab campaign (previewSession.ts), Gemini's NPC simulation on the campaign
// clock (living.ts), and Claude's streets, characters and controls.
//
// Nothing happens on import. The app shell (app.ts) calls `startCity` after the player picks New
// Game or Continue; it initializes in stages and reports each one, and only then starts the frame
// loop, the clock and input. `dispose` releases everything it made (renderer and GPU memory, the
// simulation, listeners, timers and panels), so returning to the menu and playing again starts
// clean. ?sandbox, ?select and neighborhood previews run a throwaway campaign that is never saved.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STREETS, START, STREET_LAMPS, BOUNDS, type Placed, type Street } from "./layout";
import { runEnvAudit } from "./envAudit";
import { releaseModelPictures } from "./pictureMemory";
import { applyPlacement } from "./placement";
import { layerSurface } from "./surfaceLayers";
import { cityEdge } from "./cityEdge";
import { startPhoneTest } from "./phoneTest";
import { createSharpness } from "./sharpness";
import { drawShadowShapes, mergeShadows } from "./streetShadows";
import { createSurfaces } from "./surfaces";
import { createTrees, uproot } from "./trees";
import { emptyWindows, fillWindows, glowByWindow, useWindowSheet } from "./windows";
import { createSharedTextures } from "./sharedTextures";
import { startElTrain } from "./elTrain";
import { WALLS, FENCES, DOORS, STOREFRONTS, HOUSES, PLAYER_START, GATHERING_SPOTS } from "./cityMap";
import { anchorById } from "./anchors";
import { arrest, referArrest } from "../systems/Incarceration";
import { hospitalize } from "../systems/Danger";
import { finalizeEnding } from "../systems/EndConditions";
import { record } from "../core/EventLog";
import { startPreview } from "./preview";
import { mountStreet } from "./story/street";
import { ON_STORY } from "./story/unfinished";
import { mountTrapping, TRAP_START } from "./story/trapping";
import { mountExchangeFeed } from "./exchangeFeed";
import { heldKeys } from "./heldKeys";
import { startWalk } from "./walk";
import { bystander, startLiving } from "./living";
import { startLineup, startReviewFixture, type ReviewFixture } from "./reviewFixture";
import { SHOW_START, startMovesShow } from "./movesShow";
import { mountNewsPanel } from "./newsPanel";
import { centralDetails } from "./interiors/centralDetails";
import { motorPool, inCentral, cells } from "./interiors/central";
import { createPrecinctRide } from "./precinctRide";
import { caseReview } from "./caseReview";
import { mountPolicePanel } from "./policePanel";
import { mountConditionPanel } from "./conditionPanel";
import { playerCondition } from "./playerCondition";
import { LABEL_LAYER } from "./pins";
import { mountOpening } from "./story/opening";
import type { CitySound } from "./sound/mixer";
import { createStreetSound } from "./sound/street";
import { MOVE_START } from "./story/moving";
import { STOCK_START } from "./story/stock";
import { CUTS_START } from "./story/cuts";
import { CRUISE_START } from "./story/cruise";
import { WALL_START } from "./story/wall";
import { mountSimControls } from "./simControls";
import { mountWorkshop, WORKSHOP_DOOR, APPROACH } from "./workshop";
import { mountInteriors } from "./interiors";
import { mountBag } from "./inventoryPanel";
import { PreviewSession, type PresenceSource } from "./previewSession";
import { loadNeighborhood } from "./neighborhoodPreview";
import { streetDetail } from "./streetDetail";
import { mountNoclip } from "./noclip";
import { mountFlyCamera, parsePose, districtPose } from "./flyCamera";
import { blocked } from "./player/collision";
import { districtAt, filesOf, planStreets, streetsInReach, streetsLeftBehind, STREAM_RADIUS, type District } from "./districts";
import { MOVES_SOLIDS, MOVES_START, addReviewCar } from "./movesReview";
import { LoadError, type CityHandle, type Reporter, type StartChoice } from "./loading";

type Mode = "dusk" | "night";
const base = import.meta.env.BASE_URL.replace(/\/$/, "");
const url = (p: string) => `${base}/${p.replace(/^\//, "")}`;

/** How many cities are alive right now (the lifecycle tests check it never exceeds one). */
export const cityStats = { started: 0, disposed: 0, get live() { return this.started - this.disposed; } };

// The Lab playtest-notes tool is mounted once per page; each city points it at itself.
let feedbackMounted = false;

export interface CityOptions {
  choice: StartChoice;
  sound: CitySound;
  /** The HUD's Menu button. */
  onMenu: () => void;
}

export async function startCity(opts: CityOptions, report: Reporter): Promise<CityHandle> {
  const life = new AbortController();
  const signal = life.signal;
  const cleanups: (() => void)[] = [];
  let disposed = false;
  let raf = 0;
  const root = document.querySelector<HTMLElement>("#game")!;
  const params = new URLSearchParams(location.search);
  // Hosts that only pass a #name (the hosted preview) can use #select / #dev / #night instead.
  for (const flag of ["select", "dev", "night", "sandbox"]) if (location.hash === `#${flag}`) params.set(flag, "");
  if (params.has("night")) params.set("mode", "night");
  let mode: Mode = params.get("mode") === "night" ? "night" : "dusk";
  // Neighborhood preview (neighborhoodPreview.ts): a builder's placement manifest on a throwaway sandbox.
  const hood = params.get("hood") ?? (import.meta.env.VITE_NEIGHBORHOOD_PREVIEW as string | undefined) ?? null;
  let start0: { eye: number[]; target: number[] } = START;
  // ?select&eye=x,y,z&look=x,y,z: open the developer camera at a given view (review screenshots).
  const vec = (k: string) => params.get(k)?.split(",").map(Number).filter((n) => Number.isFinite(n));
  const eyeParam = vec("eye")?.length === 3 && vec("look")?.length === 3;
  if (eyeParam) start0 = { eye: vec("eye")!, target: vec("look")! };
  let bounds = BOUNDS;
  cityStats.started++;

  // Objects to release on dispose that the scene traversal doesn't reach.
  let renderer: THREE.WebGLRenderer | null = null;
  let ktx2: KTX2Loader | null = null;
  let pmrem: THREE.PMREMGenerator | null = null;
  let envTex: THREE.Texture | null = null;
  let controls: OrbitControls | undefined;
  const scene = new THREE.Scene();
  let api: unknown = null;

  function dispose() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    life.abort();
    for (const c of cleanups.splice(0)) { try { c(); } catch (e) { console.error("city cleanup", e); } }
    controls?.dispose();
    const textures = new Set<THREE.Texture>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as THREE.Material[]) {
        for (const v of Object.values(mat)) if (v instanceof THREE.Texture) textures.add(v);
        mat.dispose();
      }
    });
    for (const t of textures) t.dispose();
    scene.clear();
    ktx2?.dispose();
    envTex?.dispose();
    pmrem?.dispose();
    if (renderer) { renderer.dispose(); renderer.forceContextLoss(); }
    root.replaceChildren();
    delete document.body.dataset.view;
    delete document.body.dataset.mode;
    document.body.classList.remove("place-open");
    const w = window as unknown as { __strip?: unknown };
    if (w.__strip === api) delete w.__strip;
    cityStats.disposed++;
  }
  const alive = () => { if (disposed) throw new LoadError("Loading was cancelled."); };

  try {
    // ------------------------------------------------------------ stage: renderer
    report({ stage: "renderer" });
    const tpl = document.querySelector<HTMLTemplateElement>("#game-ui")!;
    root.replaceChildren(tpl.content.cloneNode(true));
    const canvas = root.querySelector<HTMLCanvasElement>("#strip")!;
    const r = (renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" }));
    // ?hq draws at the screen's own sharpness, ?sharp=1.5 at a fixed one; otherwise it follows what the phone manages.
    const fullSharpness = Math.min(window.devicePixelRatio || 1, Number(params.get("sharp")) || (params.has("hq") ? 3 : 2));
    r.setPixelRatio(fullSharpness);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.AgXToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    drawShadowShapes(r);
    // Fog is opaque from 160 m, so nothing past it can be seen: the far plane sits just beyond, and
    // the other neighborhoods' streets are culled instead of drawn as fog.
    const FAR = 180;
    const camera = new THREE.PerspectiveCamera(55, 1, 0.1, FAR);
    camera.layers.enable(LABEL_LAYER);
    pmrem = new THREE.PMREMGenerator(r);
    envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    // sky dome (gradient)
    const skyUniforms = {
      top: { value: new THREE.Color() },
      horizon: { value: new THREE.Color() },
      glow: { value: new THREE.Color() },
      sunDir: { value: new THREE.Vector3() },
    };
    const sky = new THREE.Mesh(
      new THREE.SphereGeometry(FAR - 8, 32, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: skyUniforms,
        vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
        fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 glow; uniform vec3 sunDir; varying vec3 vDir;
          void main(){ float h = clamp(vDir.y*1.6,0.,1.); vec3 c = mix(horizon, top, pow(h,0.6));
            float s = max(dot(normalize(vDir), normalize(sunDir)),0.); c += glow*pow(s,8.)*0.8 + glow*pow(s,90.)*2.;
            gl_FragColor = vec4(c,1.); }`,
      }),
    );
    sky.frustumCulled = false;
    scene.add(sky);

    const hemi = new THREE.HemisphereLight();
    const sun = new THREE.DirectionalLight();
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    const sc = sun.shadow.camera as THREE.OrthographicCamera;
    sc.left = -45; sc.right = 45; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 160;
    scene.add(hemi, sun, sun.target);

    // The shadow box follows the player around the block, snapped to a 4 m grid so shadows don't
    // shimmer while walking.
    let fly: ReturnType<typeof mountFlyCamera> | null = null;
    let noclip: ReturnType<typeof mountNoclip> | null = null;
    /** Nobody is on the street to deal with: the fly camera is up, or the player is (noclip.ts). */
    const aloft = () => Boolean(fly?.on || noclip?.on);
    const sunOffset = new THREE.Vector3(-55, 14, -38);
    let sunFollows = new THREE.Vector3(0, 0, 4);   // becomes the camera target once controls exist
    let sunSpread = 1;
    const followSun = (force = false) => {
      const t = fly?.on ? fly.focus : sunFollows;
      // From the air (flyCamera.ts) the box grows with the height, light and all.
      const spread = fly?.on ? fly.spread : 1;
      if (spread !== sunSpread) {
        sunSpread = spread;
        sc.left = -45 * spread; sc.right = 45 * spread; sc.top = 30 * spread; sc.bottom = -30 * spread; sc.far = 160 * spread;
        sc.updateProjectionMatrix();
        force = true;
      }
      const x = Math.round(t.x / 4) * 4, z = Math.round(t.z / 4) * 4;
      if (!force && x === sun.target.position.x && z === sun.target.position.z) return;
      sun.target.position.set(x, 0, z);
      sun.position.set(x, 0, z).addScaledVector(sunOffset, sunSpread);
    };
    /** No fog and a sky beyond the whole city while the fly camera is up. */
    const clearAir = (on: boolean) => {
      const fog = scene.fog as THREE.Fog;
      fog.near = on ? 1e5 : 35; fog.far = on ? 2e5 : 160;
      sky.scale.setScalar(on ? 14 : 1);
    };
    const nightLights: THREE.PointLight[] = [];
    const emissiveMats: { m: THREE.MeshStandardMaterial; night: number; dusk: number }[] = [];
    const applyMode = () => {
      const night = mode === "night";
      skyUniforms.top.value.set(night ? 0x03050c : 0x2a3f6e);
      skyUniforms.horizon.value.set(night ? 0x1b1f33 : 0xf0a46a);
      skyUniforms.glow.value.set(night ? 0x223355 : 0xffb070);
      const sunPos = night ? new THREE.Vector3(-30, 45, -40) : new THREE.Vector3(-55, 14, -38);
      skyUniforms.sunDir.value.copy(sunPos).normalize();
      sunOffset.copy(sunPos);
      followSun(true);
      sun.color.set(night ? 0x8fa6ff : 0xffb27a);
      sun.intensity = night ? 0.22 : 2.6;
      hemi.color.set(night ? 0x2a3555 : 0x9fb6e0);
      hemi.groundColor.set(night ? 0x0c0b10 : 0x4a3428);
      hemi.intensity = night ? 0.12 : 0.9;
      r.toneMappingExposure = night ? 1.35 : 1.0;
      scene.fog = new THREE.Fog(night ? 0x0b0d16 : 0xc98f6c, 35, 160);
      if (fly?.on) clearAir(true);
      scene.environmentIntensity = night ? 0.07 : 0.7;
      for (const l of nightLights) l.visible = night;
      for (const e of emissiveMats) e.m.emissiveIntensity = night ? e.night : e.dusk;
      document.body.dataset.mode = mode;
    };

    ktx2 = new KTX2Loader().setTranscoderPath(url("basis/")).detectSupport(r);
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx2);
    releaseModelPictures(loader);
    // strip.html?map draws the gameplay map (cityMap.ts) over the city for checking.
    if (params.has("map")) {
      const g = new THREE.Group();
      const line = (pts: number[][], color: number) => {
        const geo = new THREE.BufferGeometry().setFromPoints(pts.map(([x, z]) => new THREE.Vector3(x, 0.15, z)));
        g.add(new THREE.Line(geo, new THREE.LineBasicMaterial({ color, depthTest: false })));
      };
      for (const w of WALLS) line([[w.x0, w.z0], [w.x1, w.z0], [w.x1, w.z1], [w.x0, w.z1], [w.x0, w.z0]], 0xff3030);
      for (const f of FENCES) line([[f.ax, f.az], [f.bx, f.bz]], 0xff9a20);
      const ring = (x: number, z: number, rad: number, color: number) =>
        line(Array.from({ length: 25 }, (_, i) => [x + rad * Math.cos((i / 24) * Math.PI * 2), z + rad * Math.sin((i / 24) * Math.PI * 2)]), color);
      for (const d of DOORS) ring(d.x, d.z, d.radius, 0x30ff60);
      for (const d of [...STOREFRONTS, ...HOUSES]) ring(d.x, d.z, d.radius, 0x30c0ff);
      for (const s of GATHERING_SPOTS) ring(s.x, s.z, s.radius, 0xffe040);
      ring(PLAYER_START.x, PLAYER_START.z, 0.5, 0xffffff);
      g.renderOrder = 999;
      scene.add(g);
    }
    const sharedTextures = createSharedTextures(ktx2, url("assets/tex/"), Math.min(8, r.capabilities.getMaxAnisotropy()));
    // ?surfaces=off draws the city as it was before the shared surfaces, to compare the two.
    const trees = createTrees(loader, ktx2, url("assets/"));
    const surfaces = params.get("surfaces") === "off" ? null : createSurfaces(ktx2, url("assets/tex/"), Math.min(8, r.capabilities.getMaxAnisotropy()));
    const progress = root.querySelector<HTMLElement>("#progress")!;

    const tune = (obj: THREE.Object3D, file = "") => {
      // Southside and Eastside exports leave the emissive colour black (Blender strength 0); their
      // glass and lit signs glow through the emissive map, so it is switched on here.
      const lift = file.includes("/eastside/");
      // Each street's road model (its first) brings open ground that overlaps its neighbour's. Not in the Southside,
      // where the same earth also fills tree pits level with the sidewalk.
      const ground = file.includes("/southside/") ? 0 : Math.max(0, STREETS.findIndex((s) => s.assets[0].file === file));
      obj.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const raw of mats) {
          const m = raw as THREE.MeshStandardMaterial;
          const n = m.name || "";
          m.side = THREE.FrontSide;
          layerSurface(m, ground);
          if (/Decal|Fence|Leaves|Grass|Wire/.test(n)) {
            m.transparent = /Decal/.test(n);
            m.alphaTest = /Decal/.test(n) ? 0.02 : 0.5;
            m.depthWrite = !/Decal/.test(n);
            m.side = THREE.DoubleSide;
            if (/Decal/.test(n)) {
              m.polygonOffset = true;
              m.polygonOffsetFactor = -2;
              mesh.castShadow = false;
            }
            if (/Wire|Leaves/.test(n)) mesh.castShadow = /Leaves/.test(n);
          }
          if (/Window|Glass/.test(n)) m.envMapIntensity = 1.6;
          if (mesh.userData.windows || (n === "SC_Glass" && mesh.geometry.hasAttribute("color"))) glowByWindow(m);
          if (m.aoMap) m.aoMapIntensity = 1.0;
          if (m.emissiveMap && (n.startsWith("SS_") || lift)) m.emissive.set(0xffffff);
          if (/Bulb|Neon|Lamp_Lens/.test(n)) emissiveMats.push({ m, night: 6, dusk: 2.5 });
          else if (m.emissiveMap) emissiveMats.push({ m, night: 1.7, dusk: 0.35 });
          if (m.map && !m.userData.shared?.map) m.map.anisotropy = Math.min(8, r.capabilities.getMaxAnisotropy());
        }
      });
    };

    // A file used several times (the houses) downloads once and is cloned; clones share geometry,
    // materials and textures. Byte counts come from the downloads themselves.
    const sceneCache = new Map<string, Promise<THREE.Object3D>>();
    const bytesOf = new Map<string, number>();
    let onFileDone: ((file: string, ok: boolean) => void) | null = null;
    // Parts some placement of a file leaves out need a shadow shape of their own.
    const omitted = new Map<string, Set<string>>();
    for (const s of STREETS) for (const a of s.assets) for (const part of a.omit ?? []) omitted.set(a.file, (omitted.get(a.file) ?? new Set()).add(part));
    const loadScene = (file: string): Promise<THREE.Object3D> => {
      let p = sceneCache.get(file);
      if (!p) {
        p = loader.loadAsync(url(file), (e) => { bytesOf.set(file, e.loaded); onBytes?.(); }).then(async (g) => {
          useWindowSheet(g.scene, file);
          const stood = uproot(g.scene);
          if (stood.length) g.scene.userData.trees = stood;
          await surfaces?.dress(g.scene);
          await sharedTextures.attach(g.scene);
          tune(g.scene, file);
          mergeShadows(g.scene, omitted.get(file));
          onFileDone?.(file, true);
          return g.scene;
        }, (e) => { sceneCache.delete(file); onFileDone?.(file, false); throw e; });
        sceneCache.set(file, p);
      }
      return p.then((s) => s.clone());
    };
    let onBytes: (() => void) | null = null;
    // Not loadScene: the weathering it paints on is fixed to the ground, and would slide along a moving train.
    const elTrain = startElTrain(scene, async () => {
      const { scene: car } = await loader.loadAsync(url("assets/trains/el-car.glb"));
      await sharedTextures.attach(car);
      tune(car, "assets/trains/el-car.glb");
      car.traverse((o) => { o.castShadow = false; });
      applyMode();
      return car;
    });
    const detail = streetDetail();
    // Past the edge of the Westside: background streets, so the city doesn't stop at bare sky.
    const edge = cityEdge();
    emissiveMats.push({ m: edge.lit, night: 0.9, dusk: 0.12 });
    void sharedTextures.attach(edge.group).catch((e) => console.error("The city's edge has no ground pictures", e));
    scene.add(edge.group);
    const failed: string[] = [];
    /** What stands in the city now, and how many times each file does. */
    const standing = new Map<Placed, THREE.Object3D>(), copies = new Map<string, number>();
    /** Take a street down again. A file nothing else stands on gives its memory back. */
    const takeDown = (street: Street) => {
      for (const a of street.assets) {
        const obj = standing.get(a);
        if (!obj) continue;
        standing.delete(a);
        scene.remove(obj);
        detail.unregister(obj);
        emptyWindows(obj);
        trees.fell(obj);
        const left = copies.get(a.file)! - 1;
        copies.set(a.file, left);
        if (left) continue;
        const gone = sceneCache.get(a.file);
        sceneCache.delete(a.file);
        void gone?.then(freeModel);
      }
    };
    const freeModel = (model: THREE.Object3D) => {
      const materials = new Set<THREE.Material>();
      model.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        for (const m of [mesh.material].flat()) materials.add(m);
      });
      for (const m of materials) {
        const shared = (m.userData.shared ?? {}) as Record<string, unknown>;
        for (const [slot, t] of Object.entries(m)) if (t instanceof THREE.Texture && !shared[slot]) t.dispose();
        m.dispose();
      }
      for (let i = emissiveMats.length - 1; i >= 0; i--) if (materials.has(emissiveMats[i].m)) emissiveMats.splice(i, 1);
      sharedTextures.release(model);
    };
    const place = async (a: Placed): Promise<boolean> => {
      try {
        const obj = await loadScene(a.file);
        await trees.plant(obj).catch((e) => console.error("no trees on", a.file, e));
        if (disposed) return true;
        standing.set(a, obj);
        copies.set(a.file, (copies.get(a.file) ?? 0) + 1);
        obj.userData.file = a.file;
        applyPlacement(obj, a);
        fillWindows(obj);
        // Everything art/streets makes carries a plain copy of itself for far away, open lots in other hoods too.
        const twoRanges = detail.register(obj);
        scene.add(obj);
        if (!twoRanges) detail.registerBuilding(obj);
        return true;
      } catch (e) {
        if (!failed.includes(a.file)) failed.push(a.file);
        console.error("strip asset failed", a.file, e);
        return false;
      }
    };
    const runQueue = async (items: Placed[], width: number): Promise<Placed[]> => {
      let i = 0;
      const missing: Placed[] = [];
      await Promise.all(Array.from({ length: width }, async () => {
        while (i < items.length && !disposed) { const a = items[i++]; if (!(await place(a))) missing.push(a); }
      }));
      return missing;
    };

    // Street lamps at night: a fixed pool of lamp lights moves to the lamps nearest the player, so
    // the city can have many more lamps than lights (the light count, and so the shaders, never change).
    // Eight reach every lamp within about 45 m; a light only carries 24 m.
    const LAMP_POOL = Math.min(8, STREET_LAMPS.length);
    const lampLights: THREE.PointLight[] = [];
    for (let i = 0; i < LAMP_POOL; i++) {
      const l = new THREE.PointLight(0xffb36a, 70, 24, 2);
      const p = STREET_LAMPS[i];
      l.position.set(p[0], p[1], p[2]);
      scene.add(l); nightLights.push(l); lampLights.push(l);
    }
    let lampTimer = 1;
    let sceneLamps: (() => readonly { x: number; y: number; z: number }[]) | null = null;
    const placeLampLights = (at: THREE.Vector3, dt: number) => {
      lampTimer += dt;
      if (lampTimer < 0.5 || STREET_LAMPS.length <= LAMP_POOL) return;
      lampTimer = 0;
      const near = [...STREET_LAMPS].sort((a, b) => Math.hypot(a[0] - at.x, a[2] - at.z) - Math.hypot(b[0] - at.x, b[2] - at.z));
      for (let i = 0; i < LAMP_POOL; i++) lampLights[i].position.set(near[i][0], near[i][1], near[i][2]);
      // A scene out on the street borrows the farthest of them.
      sceneLamps?.().forEach((l, i) => lampLights[LAMP_POOL - 1 - i]?.position.set(l.x, l.y, l.z));
    };
    for (const p of [[0.0, 4.35, 0.9], [4.75, 3.75, -4.6]]) {
      const l = new THREE.PointLight(0xffd9a0, 16, 9, 2);
      l.position.set(p[0], p[1], p[2]); scene.add(l); nightLights.push(l);
    }
    const windowGlow = new THREE.PointLight(0xdfe8ff, 14, 8, 2);
    windowGlow.position.set(0, 1.6, 1.4); scene.add(windowGlow); nightLights.push(windowGlow);

    // Default: walk the protagonist (player controller). ?select / previews: the developer
    // location selector with a free orbit camera.
    const view: "walk" | "select" = params.has("select") || hood ? "select" : "walk";
    document.body.dataset.view = view;
    root.querySelector("#mode")!.addEventListener("click", () => { mode = mode === "dusk" ? "night" : "dusk"; applyMode(); });
    root.querySelector("#menu-btn")!.addEventListener("click", () => opts.onMenu());

    let streets = STREETS;
    let hoodName = "the city";
    if (hood) {
      const n = await loadNeighborhood(hood, url);
      alive();
      if (n) {
        streets = n.streets; bounds = n.bounds; hoodName = n.name;
        if (!eyeParam) start0 = n.start;
        const title = root.querySelector<HTMLElement>("h1");
        if (title) title.textContent = n.name;
      }
    }
    // ------------------------------------------------------------ stage: campaign
    report({ stage: "campaign" });
    let livingRef: ReturnType<typeof startLiving> | null = null;
    let review: ReviewFixture | null = null;
    let lineup: ReturnType<typeof startLineup> | null = null;
    const presence: PresenceSource = { peopleAt: (id) => livingRef?.presence.peopleAt(id) ?? [] };
    const choice = opts.choice;
    const openCity = params.get("playtest") === "open-city";
    const session = choice.kind === "sandbox"
      ? new PreviewSession(presence, { mode: "sandbox", openCity })
      : new PreviewSession(presence, { mode: "campaign", start: choice.kind, openCity, name: choice.kind === "new" ? choice.name : undefined });
    report({ stage: "campaign", detail: `${session.origin === "autosave" ? "Autosave" : session.origin === "manual" ? "Saved game" : session.origin === "sandbox" ? "Test campaign" : "New campaign"} · day ${session.state.day}` });
    await Promise.resolve();
    alive();

    // ------------------------------------------------------------ stage: simulation
    report({ stage: "simulation" });
    const living = (livingRef = startLiving({
      lotWitness: session.mode === "sandbox" && params.has("trap") ? params.get("witness") : null,
      patrolProof: openCity && params.get("scenario")==="patrol",
      scene, loader, url,
      state: () => session.state,
      revision: () => session.revision,
      // The simulation's NPC intentions and rumors, handed to the engine to settle.
      settle: (proposals, info) => { session.settleWorld(proposals, info); },
      // ?crowd=<n> fixes how many passersby there are (0 for none).
      crowd: hood || view !== "walk" ? undefined : params.has("crowd") ? Number(params.get("crowd")) || 0 : params.has("phonetest") ? 20 : null,
    }));
    report({ stage: "simulation", detail: `${living.sim.getNpcs().length} people in the neighborhood` });
    await Promise.resolve();
    alive();

    // Where the player stands when the city opens: the door of the place the engine has them at.
    const at = anchorById(session.placeId);
    // Review arrival only. Use the normal player, streamed city and camera, never a campaign save.
    const districtStart = session.mode === "sandbox" ? params.get("district") : null;
    const portrait = window.innerHeight > window.innerWidth;
    const arrivals: Record<string, { x: number; z: number; heading: number; pitch: number }> = {
      downtown: { x: 103, z: 24, heading: Math.PI + (portrait ? .53 : .45), pitch: -.075 },
      nawf: portrait ? { x: 9, z: -207, heading: .60, pitch: -.04 }
        : { x: 13.65, z: -201.5, heading: .53, pitch: -.075 },
      station: { x: 63.8, z: -303.2, heading: 1.88, pitch: -.085 },
    };
    const movesReview = session.mode === "sandbox" && params.has("moves");
    // ?sandbox&workshop: a throwaway campaign that already rents the workshop, at its door.
    const workshopReview = session.mode === "sandbox" && params.has("workshop") && session.setupWorkshop();
    // ?sandbox&move: straight to Flacco's uncle's truck (story/moving.ts).
    const moveReview = session.mode === "sandbox" && params.has("move");
    if (moveReview) session.setupMove();
    // ?sandbox&store: on the sidewalk outside Lil Jay's, an hour or two into the day.
    const storeReview = session.mode === "sandbox" && params.has("store");
    const precinctReview = session.mode === "sandbox" && params.has("precinct");
    if (storeReview || precinctReview) session.skip(150);
    // ?sandbox&stock: outside Ms. Tonya's beauty supply (story/stock.ts).
    const stockReview = session.mode === "sandbox" && params.has("stock");
    if (stockReview) session.setupStock();
    // ?sandbox&trap: at the Lot with a pack to sell (story/trapping.ts).
    const trapReview = session.mode === "sandbox" && params.has("trap");
    if (trapReview) { session.setupTrap(); if (params.has("robbed")) session.rigged = params.get("robbed") === "money" ? "money" : "goods"; }
    // ?sandbox&cuts: outside Unc Ray's barber shop (story/cuts.ts).
    const cutsReview = session.mode === "sandbox" && params.has("cuts");
    if (cutsReview) session.setupCuts();
    // ?sandbox&cruise: outside No Refund Auto (story/cruise.ts).
    const cruiseReview = session.mode === "sandbox" && params.has("cruise");
    if (cruiseReview) session.setupCruise();
    // ?sandbox&block[&at=south|rio|nawf|downtown]: Lil Bit Lane, or that hood, once people are up, with nothing to do but walk up on them (story/street.ts).
    const blockReview = session.mode === "sandbox" && params.has("block");
    if (blockReview) {
      session.skip(150);
      const gun = (["law-19", "law-19-switch", "arp"] as const).find((g) => g === params.get("gun"));
      if (gun) session.setupGun(gun);
      if (params.has("set")) session.setupSet();
    }
    const blockAt = blockReview ? ({ south: { x: 87.7, z: 257, heading: -Math.PI / 2 }, rio: { x: 246.2, z: 2, heading: Math.PI / 2 }, nawf: { x: 79.1, z: -219.1, heading: -Math.PI / 2 }, downtown: { x: 100, z: 20.6, heading: Math.PI } } as Record<string, { x: number; z: number; heading: number }>)[params.get("at") ?? ""] : undefined;
    // ?sandbox&wall: by the memorial in the Nawf (story/wall.ts).
    const wallReview = session.mode === "sandbox" && params.has("wall");
    if (wallReview) session.setupWall();
    const start = precinctReview ? { x: 129, z: 10.4, heading: 0, pitch: 0.12 } : blockAt ? blockAt : openCity && params.get("scenario")==="patrol" ? {x:6,z:3.1,heading:-Math.PI/2} : workshopReview ? APPROACH : storeReview ? { x: 1.2, z: 5.2, heading: Math.PI + 0.25 } : moveReview ? MOVE_START : stockReview ? STOCK_START : trapReview ? TRAP_START : cutsReview ? CUTS_START : cruiseReview ? CRUISE_START : wallReview ? WALL_START : movesReview ? (params.has("review") ? SHOW_START : MOVES_START)
      : districtStart && Object.hasOwn(arrivals, districtStart)
      ? arrivals[districtStart]
      : at && session.mode === "campaign"
        ? { x: at.x + Math.sin(at.facing) * 1.6, z: at.z + Math.cos(at.facing) * 1.6, heading: at.facing + Math.PI }
        : undefined;
    const startPoint = view === "walk"
      ? { x: start?.x ?? PLAYER_START.x, z: start?.z ?? PLAYER_START.z }
      : { x: start0.target[0], z: start0.target[2] };

    // ------------------------------------------------------------ stage: environment
    // The district you start in loads before play; the rest of the city follows in the background.
    const plan = planStreets(streets, view === "walk" && playerCondition(session.state)?.kind === "custody" ? cells[0] : startPoint);
    const requiredFiles = new Set(filesOf(plan.required));
    let filesDone = 0;
    const envDetail = plan.district?.title ?? hoodName;
    const sumBytes = () => [...requiredFiles].reduce((n, f) => n + (bytesOf.get(f) ?? 0), 0);
    const envReport = () => report({ stage: "environment", done: filesDone, total: requiredFiles.size, bytes: sumBytes(), detail: envDetail });
    onFileDone = (file) => { if (requiredFiles.has(file)) { filesDone++; envReport(); } };
    onBytes = envReport;
    envReport();
    await runQueue(plan.required.flatMap((s) => s.assets), 4);
    onFileDone = null; onBytes = null;
    alive();
    if (failed.length) throw new LoadError(`${failed.length} of ${requiredFiles.size} city files didn't load.`, [...failed]);
    applyMode();

    // ------------------------------------------------------------ gameplay modules (no clock yet)
    let walk: ReturnType<typeof startWalk> | null = null;
    let move: THREE.Vector2 | null = null;
    const keys = view === "select" ? heldKeys(signal) : null;
    if (view === "select") {
      const orbit = new OrbitControls(camera, canvas);
      controls = orbit;
      sunFollows = orbit.target;
      orbit.enableDamping = true;
      orbit.dampingFactor = 0.08;
      orbit.maxPolarAngle = Math.PI * 0.495;
      orbit.minDistance = 1.2;
      orbit.maxDistance = hood || eyeParam ? 160 : 38;
      orbit.target.set(start0.target[0], start0.target[1], start0.target[2]);
      camera.position.set(start0.eye[0], start0.eye[1], start0.eye[2]);

      // joystick: slides the look-target along the ground, camera follows
      const pad = root.querySelector<HTMLElement>("#pad")!;
      const knob = pad.querySelector<HTMLElement>(".knob")!;
      const m = (move = new THREE.Vector2());
      let padId: number | null = null;
      const padMove = (e: PointerEvent) => {
        const rect = pad.getBoundingClientRect();
        const dx = e.clientX - (rect.left + rect.width / 2), dy = e.clientY - (rect.top + rect.height / 2);
        const max = rect.width / 2;
        const len = Math.min(max, Math.hypot(dx, dy));
        const a = Math.atan2(dy, dx);
        knob.style.transform = `translate(${Math.cos(a) * len}px, ${Math.sin(a) * len}px)`;
        m.set((Math.cos(a) * len) / max, (Math.sin(a) * len) / max);
      };
      pad.addEventListener("pointerdown", (e) => { padId = e.pointerId; pad.setPointerCapture(e.pointerId); padMove(e); e.stopPropagation(); });
      pad.addEventListener("pointermove", (e) => { if (e.pointerId === padId) padMove(e); });
      const padEnd = (e: PointerEvent) => { if (e.pointerId !== padId) return; padId = null; m.set(0, 0); knob.style.transform = ""; };
      pad.addEventListener("pointerup", padEnd);
      pad.addEventListener("pointercancel", padEnd);

      root.querySelector("#street")!.addEventListener("click", () => {
        const dir = new THREE.Vector3().subVectors(camera.position, orbit.target).setY(0).normalize();
        orbit.target.y = 1.6;
        camera.position.copy(orbit.target).addScaledVector(dir, 2.2).setY(1.7);
      });
      root.querySelector("#overview")!.addEventListener("click", () => {
        orbit.target.set(start0.target[0], start0.target[1], start0.target[2]);
        camera.position.set(start0.eye[0], start0.eye[1], start0.eye[2]);
      });
    }

    const speed = { value: 1 };
    const dev = params.has("dev");
    // Saving: autosave after every committed change, at dawn, every 30 s of play and when the tab is
    // hidden. The simulation checkpoint is captured at the same campaign minute as the game state.
    const save = (key: "auto" | "manual" = "auto") => session.save(living.withCheckpoint, key);
    let saveDue = false;
    // Background settling ("world") and reading the news ("read") wait for the 30 s / leave-page save.
    // Background settling ("world"), reading the news ("read") and single mid-fight shots ("combat")
    // wait for the encounter to close ("combat-end") or the 30 s / leave-page save.
    cleanups.push(session.onChange((reason) => { if (reason !== "world" && reason !== "read" && reason !== "combat") saveDue = true; }) as () => void);
    let saveTimer = 0;
    // iPhone Safari can start a reload while the old page still holds its WebGL memory, and the new
    // page's context then fails or is lost under memory pressure, leaving a city you can't walk in.
    // Leaving for good: save, then hand the GPU memory back. Coming back from the back-forward cache
    // with a dead context: reload. A context lost mid-play: save and offer a one-tap reload.
    let leaving = false;
    addEventListener("pagehide", (e) => {
      save();
      if (e.persisted) return;
      leaving = true;
      r.dispose();
      r.forceContextLoss();
    }, { signal });
    addEventListener("pageshow", (e) => { if (e.persisted && r.getContext().isContextLost()) location.reload(); }, { signal });
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      if (leaving || disposed) return;
      save();
      const b = document.createElement("button");
      b.id = "glreset";
      b.type = "button";
      b.textContent = "The phone dropped the 3D view. Tap to reload (your game is saved).";
      b.onclick = () => location.reload();
      root.append(b);
    });
    canvas.addEventListener("webglcontextrestored", () => { if (!leaving && !disposed) location.reload(); });
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") save(); }, { signal });

    // The header says which campaign this is, and which neighborhood you are standing in.
    const saveState = root.querySelector<HTMLElement>("#savestate");
    const campaignNote = session.mode === "sandbox" ? "test state, not saved" : "Lab campaign, autosaves";
    if (saveState) saveState.textContent = hood ? "Neighborhood preview · test state, not saved" : `Westside · ${campaignNote}`;
    let district: District | null = null, districtTimer = 1;
    const updateDistrict = (p: THREE.Vector3, dt: number) => {
      if (hood || workshop?.inside || (districtTimer += dt) < 0.5) return;
      districtTimer = 0;
      const d = districtAt(p.x, p.z);
      if (d === district) return;
      district = d;
      const title = root.querySelector<HTMLElement>("h1");
      if (title) title.textContent = d.title;
      if (saveState) saveState.textContent = `${d.side} · ${campaignNote}`;
    };
    mountNewsPanel(session);
    const preview = startPreview({ scene, camera, canvas, mode: view, controls, session, presence });
    // The bag and the five quick slots (inventoryPanel.ts).
    const gear = mountBag({
      session, signal, toast: preview.api.toast,
      onOpen: () => {
        if (preview.api.panel.open) preview.api.panel.hide();
        walk?.api.people.hide();
      },
      busy: () => !walk || (opening?.paused() ?? false) || walk.api.people.open || preview.api.panel.open || walk.api.combat.outcomeOpen()
        || Boolean(workshop?.holding() || aloft() || condition?.shown() || session.state.end || policePanel?.blocking() || street?.holding()
        || root.querySelector(".news:not([hidden]), .simsheet:not([hidden])")),
      pullInFight: () => street?.pull() ?? false,
      onUsed: (did) => walk?.api.consume(did),
    });
    preview.api.onPanelOpen(() => gear.hide());
    const streetSound = createStreetSound(opts.sound, living.bodiesNear);
    if (view === "walk") {
      walk = startWalk({ scene, camera, canvas, loader, url, preview: preview.api, living, start, signal,
        sound: streetSound, solids: movesReview ? MOVES_SOLIDS : undefined });
      if (movesReview) void addReviewCar(scene, loader, url).catch((e) => console.error("review car", e));
      sunFollows = walk.focus();
    }
    cleanups.push(() => document.body.classList.remove("in-combat", "talking"));
    // Custody, a hospital stay or a death: the condition card over the city (C4).
    const condition = walk ? mountConditionPanel({
      session,
      combatOutcomeOpen: () => walk!.api.combat.outcomeOpen(),
      onMenu: () => opts.onMenu(),
    }) : null;
    if (condition) cleanups.push(() => condition.dispose());
    const ride = walk ? createPrecinctRide(scene, camera, loader, url, signal,
      walk.api.player, present => walk.api.setObstacles("motor-pool", present ? [{
        id: "parked-cruiser", x0: motorPool.x - 2.38, x1: motorPool.x + 2.38,
        z0: motorPool.z - .97, z1: motorPool.z + .97, top: 1.85,
      }] : [])) : null;
    const policePanel = walk ? mountPolicePanel(session) : null;
    if (policePanel) cleanups.push(policePanel.dispose);
    // Season 1's opening (story/opening.ts): in the player's campaign, or ?sandbox&opening to look at it
    // without touching a save. The arrival shot only plays for a new life.
    const opening = walk && (session.mode === "campaign" || params.has("opening") || moveReview || stockReview || cutsReview || cruiseReview || wallReview) ? mountOpening({
      session, scene, camera, living, walk, loader, url, sound: opts.sound,
      streetReady: (name) => [...loadedStreets].some((x) => x.name === name) && ![...waiting.keys()].some((x) => x.name === name),
      intro: (session.mode === "sandbox" && !moveReview && !stockReview && !cutsReview && !cruiseReview && !wallReview) || session.origin === "fresh",
    }) : null;
    if (opening) { sceneLamps = () => opening.lamps; cleanups.push(() => opening.dispose()); }
    // The city with no mission: strangers you can walk up on, and hands (story/street.ts).
    const street = walk && !hood && (session.mode === "campaign" || blockReview || trapReview) ? mountStreet({
      session, living, walk, camera, sound: streetSound,
      // ?sandbox&block&came=check|take|fight: what whoever stops you came to do.
      onStory: () => opening?.near(ON_STORY) ?? false,
      came: blockReview ? (["check", "take", "fight"] as const).find((c) => c === params.get("came")) : null,
      busy: (inIt = false) => (opening?.paused() ?? false) || walk!.api.working() || walk!.combat.active || walk!.api.combat.outcomeOpen() || walk!.api.people.open || preview.api.panel.open || gear.open
        || Boolean(workshop?.inside || aloft() || interiors?.inside || condition?.shown() || session.state.end || policePanel?.visible()
        || session.state.police?.calls.some((c) => c.contact && !(inIt && c.contact.phase === "pending"))),
    }) : null;
    if (street) cleanups.push(() => street.dispose());
    // Trapping at a spot: buyers walk up, and you serve them (story/trapping.ts).
    const trapping = walk && !hood ? mountTrapping({
      session, living, walk, panel: preview.api.panel, street,
      // Police still on their way (a pending contact) stop nobody: buyers keep coming until somebody is on you.
      reading: () => gear.open,
      busy: () => (opening?.paused() ?? false) || walk!.combat.active || walk!.api.combat.outcomeOpen() || walk!.api.people.open || living.sim.gunsOut
        || Boolean(workshop?.inside || aloft() || interiors?.inside || condition?.shown() || session.state.end || policePanel?.visible()
        || session.state.police?.calls.some((c) => c.contact && c.contact.phase !== "pending")),
    }) : null;
    if (trapping) cleanups.push(() => trapping.dispose());
    // What left your hands and what landed in them, for every exchange the engine records.
    if (walk && !hood) cleanups.push(mountExchangeFeed(session));
    const workshop = walk ? mountWorkshop({
      session, scene, camera, walk: walk.api, environment: envTex, attach: sharedTextures.attach,
      onInside: (inside) => {
        district = null;
        const title = root.querySelector<HTMLElement>("h1");
        if (inside && title) title.textContent = "Your workshop";
        if (inside && saveState) saveState.textContent = `Westside · ${campaignNote}`;
      },
      occupied: () => (opening?.paused() ?? false) || walk!.combat.active || walk!.api.people.open || preview.api.panel.open,
    }) : null;
    if (workshop) cleanups.push(() => workshop.dispose());
    // The shops you walk into off the street (interiors/registry.ts).
    const station = centralDetails(scene, url);
    cleanups.push(station.dispose);
    const interiors = walk ? mountInteriors({
      scene, loader, url,
      compile: (o) => r.compileAsync(o, camera, scene),
      player: () => walk!.api.player(),
      people: () => living.sim.getNpcs(),
      daytime: () => session.time.isDaytime,
      setObstacles: walk.api.setObstacles,
    }) : null;
    if (interiors) cleanups.push(() => interiors.dispose());
    // ?fly: the developer fly camera, on the throwaway sandbox only.
    if (walk && session.mode === "sandbox" && params.has("fly")) {
      const w = walk;
      fly = mountFlyCamera({
        camera, canvas, signal,
        busy: () => w.combat.active || Boolean(workshop?.inside) || (opening?.paused() ?? false),
        land: ({ x, z, heading }) => {
          // The nearest spot with room to stand, ringing outwards.
          for (let d = 0; d <= 40; d += 0.5) for (let a = 0; a < (d ? 16 : 1); a++) {
            const at = { x: x + Math.sin(a * Math.PI / 8) * d, z: z + Math.cos(a * Math.PI / 8) * d, heading };
            if (blocked(at.x, at.z, 0.35)) continue;
            w.api.stepTo(at);
            w.api.turnTo(heading);
            return;
          }
        },
        loaded: () => ({ standing: loadedStreets.size, total: loadedStreets.size + [...waiting.keys()].filter((s) => !loadedStreets.has(s)).length }),
        onChange: (on) => { clearAir(on); followSun(true); void stream(); },
      });
      cleanups.push(() => fly?.dispose());
    }
    // Noclip for playtests, in the player's own game. The Lab has it wherever it has the note button.
    if (walk && !hood && !fly && (import.meta.env.VITE_DEV_FEEDBACK === "1" || params.has("noclip"))) {
      const w = walk;
      noclip = mountNoclip({
        signal, toast: preview.api.toast, ghost: w.api.ghost, climb: w.api.climb,
        refusal: () =>
          session.state.end || playerCondition(session.state) ? "No noclip until you’re back on the street"
          : policePanel?.visible() || session.state.police?.calls.some((c) => c.contact && c.contact.phase !== "pending") ? "No noclip while the police have you"
          : w.combat.active || w.api.combat.outcomeOpen() || (street && !street.idle()) || document.body.classList.contains("on-switches") ? "No noclip in the middle of something with somebody"
          : workshop?.inside || workshop?.holding() ? "Step outside first, then noclip"
          : opening?.paused() || opening?.covering ? "Finish this part first, then noclip"
          : null,
        onChange: (on) => {
          if (on) { preview.api.panel.hide(); gear.hide(); }
          void stream();
        },
      });
      cleanups.push(() => noclip?.dispose());
    }
    const simUi = mountSimControls({
      sim: living.sim, session, speed, dev, save: () => save("manual"), signal,
      where: () => (walk ? walk.focus() : controls!.target),
      endDay: opening ? () => opening.askEndDay() : undefined,
      launchScenario: walk ? (kind, opts) => { walk!.combat.launchScenario(kind, opts); } : undefined,
    });
    // Reproducible sandbox combat scenarios (?sandbox&scenario=offensive|defensive[&unarmed=1][&gun=law-19-switch|arp]).
    const scenarioParam = params.get("scenario");
    if (walk && session.mode === "sandbox" && (scenarioParam === "offensive" || scenarioParam === "defensive")) {
      const gun = params.get("gun");
      walk.combat.launchScenario(scenarioParam, { unarmed: params.has("unarmed"), ...(gun === "law-19-switch" || gun === "arp" || gun === "law-19" ? { gun } : {}) });
    }

    // ------------------------------------------------------------ stage: characters
    // The protagonist and the people within sight of the start, so nobody pops in on the first frame.
    const resize = () => {
      const w = innerWidth, h = innerHeight;
      r.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = w < h ? 62 : 50;
      camera.updateProjectionMatrix();
    };
    addEventListener("resize", resize, { signal });
    resize();
    const here0 = walk ? walk.focus() : controls!.target;
    if (walk) walk.update(0);
    living.update(0, here0, camera);
    const people = living.firstPeople(here0.x, here0.z);
    const waits = [...(walk ? [walk.api.avatarReady()] : []), ...people];
    let charsDone = 0;
    report({ stage: "characters", done: 0, total: waits.length });
    const settled = await Promise.allSettled(waits.map((p) => p.finally(() => report({ stage: "characters", done: ++charsDone, total: waits.length }))));
    alive();
    if (walk && settled[0].status === "rejected") throw new LoadError("Your character didn't load.", []);
    const missingPeople = settled.slice(walk ? 1 : 0).filter((s) => s.status === "rejected").length;
    if (missingPeople) console.error(`${missingPeople} people's models didn't load; they show as stand-ins`);

    // ------------------------------------------------------------ stage: shaders
    report({ stage: "shaders" });
    followSun(true);
    detail.update(camera);
    // Night has lamps the day doesn't, so every surface needs a second program. Building them all at nightfall froze
    // the game for a moment; both sets are ready before play instead.
    const opensAt = mode;
    for (const m of [opensAt === "night" ? "dusk" : "night", opensAt] as const) {
      mode = m;
      applyMode();
      await r.compileAsync(scene, camera);
    }
    alive();
    r.render(scene, camera);

    // ------------------------------------------------------------ gameplay
    const clock = new THREE.Clock();
    let wasDaytime = params.has("mode") ? session.time.isDaytime : !session.time.isDaytime;
    const fpsEl = root.querySelector<HTMLElement>("#fps")!;
    let frames = 0, acc = 0;
    // Lab playtest notes (src/devtools/feedback): the same tool as the main game, fed from this page.
    let notePaused = false;
    addEventListener("hh:pause", () => { notePaused = true; }, { signal });
    addEventListener("hh:resume", () => { notePaused = false; clock.getDelta(); }, { signal });
    if (import.meta.env.VITE_DEV_FEEDBACK === "1" || params.has("feedback")) {
      const source = {
        capture: () => {
          try {
            r.render(scene, camera);
            const src = r.domElement;
            const scale = Math.min(1, 960 / Math.max(1, src.width));
            const out = document.createElement("canvas");
            out.width = Math.round(src.width * scale);
            out.height = Math.round(src.height * scale);
            out.getContext("2d")!.drawImage(src, 0, 0, out.width, out.height);
            return out.toDataURL("image/jpeg", 0.72);
          } catch { return null; }
        },
        game: () => session.state,
        screen: () => {
          const p = walk?.api.player();
          const t = session.time.minuteOfDay;
          return `City (${view}) · ${String(Math.floor(t / 60)).padStart(2, "0")}:${String(Math.floor(t % 60)).padStart(2, "0")}` +
            (fly?.on ? ` · fly camera: ${fly.text()}` : p ? ` · player ${p.x.toFixed(1)},${p.z.toFixed(1)}` : "");
        },
        visibleText: () =>
          [document.querySelector(".place:not([hidden])"), document.querySelector("#prompt:not([hidden])"), document.querySelector("#waiting:not([hidden])")]
            .map((e) => (e?.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean).join(" | "),
      };
      if (feedbackMounted) void import("../devtools/feedback/context").then((m) => { if (!disposed) m.setFeedbackSource(source); });
      else { feedbackMounted = true; void import("../devtools/feedback").then((m) => m.mountFeedback(source)); }
      cleanups.push(() => void import("../devtools/feedback/context").then((m) => m.setFeedbackSource({})));
    }

    const workshopDoor = new THREE.Vector3(WORKSHOP_DOOR.x, 0, WORKSHOP_DOOR.z);
    const gl = r.getContext(), named = gl.getExtension("WEBGL_debug_renderer_info");
    const phoneTest = params.has("phonetest") ? startPhoneTest({
      setSharpness: (n) => r.setPixelRatio(n),
      setShadows: (on) => { r.shadowMap.autoUpdate = on; },
      setNight: (on) => { mode = on ? "night" : "dusk"; applyMode(); },
      gpu: String(gl.getParameter(named ? named.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
      ready: () => !progress.isConnected,
      signal,
    }) : null;
    const sharpness = phoneTest || params.has("sharp") || params.has("hq") ? null : createSharpness(fullSharpness, (n) => r.setPixelRatio(n));
    let frameAt = performance.now(), nextSound = 0;
    const frame = () => {
      if (disposed) return;
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, clock.getDelta());
      trees.blow(dt);
      const now = performance.now(), took = (now - frameAt) / 1000;
      frameAt = now;
      if (notePaused) return;
      if (walk) {
        noclip?.update();
        walk.api.hold(!!policePanel?.blocking() || (opening?.paused() ?? false) || (workshop?.holding() ?? false) || (street?.holding() ?? false) || aloft());
        walk.update(dt);
        workshop?.frameCamera(dt);
        opening?.craneCamera();
        fly?.update(dt);
        walk.focus();
      } else if (controls && move && keys) {
        const kx = (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
        const ky = (keys.has("s") || keys.has("arrowdown") ? 1 : 0) - (keys.has("w") || keys.has("arrowup") ? 1 : 0);
        const mx = move.x + kx, my = move.y + ky;
        if (mx || my) {
          const fwd = new THREE.Vector3().subVectors(controls.target, camera.position).setY(0).normalize();
          const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0));
          const step = new THREE.Vector3().addScaledVector(right, mx).addScaledVector(fwd, -my).multiplyScalar(3.2 * dt);
          controls.target.add(step);
          controls.target.x = THREE.MathUtils.clamp(controls.target.x, bounds.x0, bounds.x1);
          controls.target.z = THREE.MathUtils.clamp(controls.target.z, bounds.z0, bounds.z1);
          camera.position.add(step);
        }
      }
      // Foreground play time moves the campaign clock (World Clock V3); the simulation follows it.
      // It waits while the player is in the air, so crossing the map costs no game time.
      if (!noclip?.on && !opening?.paused() && (!policePanel?.blocking() || policePanel.riding())) session.advance(dt * 1000 * (session.mode === "sandbox" ? speed.value : 1));
      if (walk && ride) walk.api.passenger(ride(session.state, dt));
      // A skipped ride can cross the whole map in one frame. Fetch Central
      // during the stop, even if a large residential street is still loading.
      if (centralBlock && waiting.has(centralBlock) && needsCentral()) void loadStreet(centralBlock);
      // Lighting follows the clock at dawn and dusk (the Dusk / Night button still overrides between).
      const daytime = session.time.isDaytime;
      if (daytime !== wasDaytime) { wasDaytime = daytime; mode = daytime ? "dusk" : "night"; applyMode(); }
      // In the workshop the player is far from the map; the city carries on around its door.
      const here = fly?.on ? fly.focus : workshop?.inside ? workshopDoor : walk ? walk.focus() : controls!.target;
      placeLampLights(here, dt);
      station.update(here.x, here.z, dt);
      interiors?.update(dt);
      // After dark in a shop, one of the street's lamps comes in to light whoever is there.
      const shop = interiors?.inside, bulb = lampLights[lampLights.length - 1];
      if (bulb) bulb.intensity = shop ? 9 : 70;
      if (bulb && shop) bulb.position.set((shop.room.x0 + shop.room.x1) / 2, shop.room.ceiling - 0.4, (shop.room.z0 + shop.room.z1) / 2);
      if (bulb && inCentral(here.x, here.z)) {
        bulb.intensity = 12;
        bulb.position.set(here.x, 3.3, here.z);
      }
      updateDistrict(here, dt);
      detail.update(camera, fly?.on);
      sky.position.copy(camera.position);   // keep the dome inside the far plane anywhere in the city
      // Missions, strangers and buyers wait for a player in the air, so flying past one sets nothing off and loses nobody.
      if (!noclip?.on) {
        opening?.stage(dt);
        street?.update(dt);
        trapping?.update(dt);
      }
      living.update(dt, here, camera);
      review?.update(dt);
      lineup?.update(dt);
      walk?.updateCombat(dt);
      condition?.update();
      if (policePanel && (policePanel.visible() || session.state.police?.calls.some(c => c.contact)))
        policePanel.update(Boolean(opening?.paused() || workshop?.inside || aloft() || walk?.combat.active ||
        walk?.api.combat.outcomeOpen() || walk?.api.people.open || preview.api.panel.open || condition?.shown() ||
        gear.open || root.querySelector(".story-say, .news:not([hidden]), .simsheet:not([hidden])")));
      policePanel?.overhear(here.x, here.z, !!(shop || workshop?.inside || aloft() || opening?.paused()
        || walk?.combat.active || living.sim.gunsOut || condition?.shown() || gear.open));
      if (noclip?.on) opening?.point(dt); else opening?.update(dt);
      workshop?.update(dt);
      saveTimer += dt;
      if (saveDue || saveTimer > 30) { saveDue = false; saveTimer = 0; save(); }
      elTrain.update(dt, here);
      simUi.update(dt);
      preview.update(dt);
      controls?.update();
      if (now >= nextSound) {
        nextSound = now + 100;
        const matrix = camera.matrixWorld.elements;
        const reading = opening?.paused() || walk?.api.people.open || preview.api.panel.open || condition?.shown()
          || gear.open || root.querySelector(".story-say, .news:not([hidden]), .simsheet:not([hidden])");
        living.hush(Boolean(reading || walk?.combat.active || workshop?.inside || shop || aloft() || root.querySelector(".street-card:not([hidden])")));
        const crowd = living.sim.getStreetCrowd();
        const train = crowd.getTrainStats();
        streetSound.update({
          x: here.x, z: here.z, rightX: matrix[0], rightZ: matrix[2], night: mode === "night",
          room: shop ? "store" : workshop?.inside ? "workshop" : null,
          scene: opening?.arriving ? "arrival" : walk?.combat.active ? "combat" : reading ? "reading" : "street",
        }, {
          minute: session.time.minuteOfDay, riders: train.arrived + train.departed + elTrain.passes, balls: crowd.getBalls(),
        });
      }
      followSun();
      if (camera.position.y < 0.4) camera.position.y = 0.4;
      const indoors = workshop?.scene;
      // Before drawing, never after: a new sharpness resizes the canvas, which empties it, and the screen showed that
      // empty canvas as one black frame.
      if (!opening?.covering) sharpness?.frame(took);
      if (opening?.covering) { /* a close-up fills the screen */ }
      else if (indoors) {
        // The room has its own light, whatever the hour outside.
        const exposure = r.toneMappingExposure;
        r.toneMappingExposure = 1.05;
        r.render(indoors, camera);
        r.toneMappingExposure = exposure;
      } else r.render(scene, camera);
      if (phoneTest) phoneTest.frame(took, (performance.now() - now) / 1000);
      frames++; acc += took;
      if (acc > 1) { fpsEl.textContent = `${Math.round(frames / acc)} fps`; frames = 0; acc = 0; }
    };

    // The rest of the city arrives as you come near it, nearest first (the small line above the stick
    // counts the first batch, around where you start), and leaves again well behind you.
    progress.classList.add("background");
    const waiting = new Map(plan.background.map((street) => [street, { assets: street.assets, tries: 0, at: 0 }]));
    // ?full fetches every street at once (the environment audit and its ratchet test measure all of it).
    const reach = params.has("full") ? Infinity : STREAM_RADIUS;
    const mayLeave = !hood && !params.has("full");
    const loadedStreets = new Set(plan.required);
    const centralBlock = streets.find(s => s.assets.some(a => a.file === "assets/downtown/downtown-3-1.glb"));
    const needsCentral = () => !!walk && (playerCondition(session.state)?.kind === "custody" ||
      session.state.police?.calls.some(c => c.contact != null));
    // The usual street queue and the one priority request share lifetime,
    // retry and eviction bookkeeping. An in-flight block can't be placed twice.
    const loadStreet = async (street: Street) => {
      const job = waiting.get(street);
      if (!job || job.at > performance.now()) return;
      job.at = Infinity;
      const missing = await runQueue(job.assets, 4);
      if (disposed) return;
      loadedStreets.add(street);
      applyMode();
      if (missing.length && job.tries < 4) waiting.set(street, { assets: missing, tries: job.tries + 1, at: performance.now() + 4000 * 2 ** job.tries });
      else waiting.delete(street);
    };
    let streaming = false;
    const stream = async () => {
      if (streaming || disposed) return;
      // In the workshop the player is off the map; the city around its door stays.
      const at = fly?.on ? fly.focus : workshop?.inside ? workshopDoor : walk ? walk.focus() : controls!.target;
      const [street] = streetsInReach([...waiting.keys()].filter((s) => waiting.get(s)!.at <= performance.now()), at, fly?.on ? Infinity : reach);
      if (!street) {
        progress.remove();
        const behind = mayLeave && !fly?.on ? streetsLeftBehind(loadedStreets, workshop?.inside ? [at] : [at, camera.position])
          .find(s => s !== centralBlock || !needsCentral()) : undefined;
        if (behind) { takeDown(behind); loadedStreets.delete(behind); waiting.set(behind, { assets: behind.assets, tries: 0, at: 0 }); }
        return;
      }
      streaming = true;
      progress.textContent = `Loading ${street.name}…`;
      await loadStreet(street);
      streaming = false;
      void stream();
    };
    const streamTimer = setInterval(() => void stream(), 700);
    cleanups.push(() => clearInterval(streamTimer));
    if (fly) fly.start(parsePose(params.get("fly")) ?? districtPose("reservoir"));
    clock.getDelta();
    frame();
    void stream();

    // Developer levers for checking the world reacts to real engine outcomes (?dev only). The
    // throwaway-sandbox ones refuse a real campaign.
    const levers = {
      arrest: (id: string) => session.devApply((s) => arrest(s, id, "Developer check", 1)),
      skip: (minutes: number) => session.skip(minutes),
      /** Throwaway sandbox only: the engine's hospital admission after a developer-check assault (C4). */
      hospitalize: (kind: "assault" | "shooting" = "assault") => session.mode === "sandbox" && (session.devApply((s) => {
        const e = record(s, "risk", "Developer check: you were hurt.", [s.playerId], [s.playerId]);
        hospitalize(s, kind, e.id);
      }), true),
      /** Throwaway sandbox only: the player's death as the engine finalizes it (killPlayer's steps). */
      kill: () => session.mode === "sandbox" && (session.devApply((s) => {
        record(s, "risk", "Developer check: you were killed.", [s.playerId], [s.playerId], { importance: "critical", title: "Killed" });
        s.characters[s.playerId].status = "dead";
        s.ap = 0;
        finalizeEnding(s);
      }), true),
      /** Throwaway sandbox only (never a real save): stand the player at an anchor, by id. */
      standAt: (id: string) => {
        const a = anchorById(id);
        if (session.mode !== "sandbox" || !walk || !a) return false;
        walk.api.standAt(a);
        return true;
      },
    };
    // iPhone previews without a console, throwaway sandbox only:
    // ?sandbox&at=<anchor id> stands the player there; ?sandbox&condition=custody|hospital|dead
    // puts the player through the engine's arrest, admission or death (C4).
    if (session.mode === "sandbox" && walk) {
      const at = params.get("at");
      if (at) levers.standAt(at);
      // ?sandbox&meet=<character id>: stand three metres from wherever the simulation has that person now,
      // so a newly registered character can be reviewed on an iPhone. Only moves the throwaway avatar.
      const reviewId = params.get("review");
      if (reviewId) review = (movesReview && startMovesShow(reviewId, scene, loader, url)) || startReviewFixture(reviewId, walk.api.player(), scene, loader, url);
      const line = params.get("lineup");
      if (line) lineup = startLineup(line, walk.api.player(), scene, loader, url);
      const meet = params.get("meet");
      const npc = meet ? living.sim.getNpc(meet) ?? bystander(meet) ?? living.officer(meet) : undefined;
      if (npc) { walk.api.standNear(npc.x, npc.z, 3, npc.facing); walk.api.face(npc.x, npc.z); }
      if (scenarioParam === "case-seen" || scenarioParam === "case-unseen") {
        const start = caseReview(session, living.sim.navIndex, scenarioParam === "case-seen");
        if (start) {
          walk.api.stepTo(start);
          walk.api.turnTo(start.heading);
          speed.value = 3;
        }
      }
      // Seed the incident. The robbery also supplies the referral a failed job can produce.
      if (scenarioParam === "player-stop" || scenarioParam === "player-warning" || scenarioParam === "robbery-stop") {
        const lead = session.state.police?.officers.find(o => o.unit === "RE-1D");
        if (lead) {
          walk.api.standNear(lead.x, lead.z, 2.5, lead.heading);
          walk.api.face(lead.x, lead.z);
          session.devApply(s => {
            const event = record(s, "risk", "Sandbox street incident", [s.playerId], [s.playerId], {
              world: { kind: scenarioParam === "player-stop" ? "violence" : "crime", zone: "reservoir" },
            });
            if (scenarioParam === "robbery-stop") referArrest(s, s.playerId, "witnessed robbery", 1, event.id);
          });
        }
      }
      const cond = params.get("condition");
      if (cond === "custody") levers.arrest(session.state.playerId);
      else if (cond === "hospital") levers.hospitalize("shooting");
      else if (cond === "dead") levers.kill();
    }

    api = {
      scene, camera, controls, renderer: r, view, preview: preview.api, walk: walk?.api ?? null, workshop, sim: living.sim,
      session, living, elTrain, interiors, fly, get noclip() { return noclip; }, save, sharpness, phoneTest, combat: walk?.combat ?? null, gear, condition, opening, street, trapping, get review() { return review; }, get lineup() { return lineup; }, setMode: (m: Mode) => { mode = m; applyMode(); },
      /** Sandbox clock speed (the campaign always runs at 1×). */
      setSpeed: (n: number) => { if (session.mode === "sandbox") speed.value = n; },
      dev: dev ? levers : null,
      /** Environment audit of the loaded city (envAudit.ts, docs/environment/STANDARD.md). */
      envAudit: () => runEnvAudit(scene, r),
    };
    (window as unknown as { __strip: unknown }).__strip = api;

    return {
      save: () => { if (session.mode === "campaign" && !disposed) save(); },
      dispose,
      get disposed() { return disposed; },
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
