// The wall in the walkable city: the memorial as it stands now, Imani keeping watch, two of the Blips walking by,
// and Zaire. The painting is story/wallView.ts; what it pays and who minds is systems/MemorialWall.ts, through the
// session. What the player painted hangs here for the rest of the game.
import * as THREE from "three";
import { FIXED, IMANI, WALL_PAY, ZAIRE, ZAIRES_BROTHER, wallHours, wallOf, wallOffered, wallOn, wallPay } from "../../systems/MemorialWall";
import { el } from "../placePanel";
import { uiRoot } from "../uiRoot";
import type { Objective } from "./chains";
import { TAG_AGAIN } from "./mural";
import { MuralArt } from "./muralArt";
import { away, dist, turned, type Point } from "./route";
import { choices, speech, type SceneHost } from "./scene";
import { openWall } from "./wallView";

/** ?sandbox&wall starts across the sidewalk from him. */
export const WALL_START = { x: 14.2, z: -190, heading: Math.PI * 0.75 };
/** The painted wall (art/streets/walkups.py memorial): its face, its two ends, its foot and its top. */
const FACE = { x: 19.342, z0: -200.955, z1: -192.545, y0: 0.15, y1: 5.85 };
const MIDDLE: Point = { x: 17.6, z: (FACE.z0 + FACE.z1) / 2 }, LOOKOUT = { x: 16.3, z: -188.6, heading: -Math.PI / 2 }, ZAIRE_AT = { x: 15.7, z: -204, heading: 0.9 };
/** Where Imani goes meanwhile: the far corner, and round it. */
const AROUND: Point[] = [{ x: 16.3, z: -168.6 }, { x: 30, z: -168.6 }];
const SCENE = 70, GONE = 90;
/** Round the corner, down the sidewalk past the wall, and on. */
const WAY: Point[] = [{ x: 36, z: -203.4 }, { x: 16.6, z: -203.4 }, { x: 16.4, z: -160 }];
const WALKERS = [{ id: "blips-keel", name: "Keel", back: 0, side: 0 }, { id: "blips-dice", name: "Dice", back: 1.3, side: 0.8 }] as const;
const PACE = 1.7;
/** Seconds of looking wrong in front of them before they are sure. */
const SURE = 1.4;
/** Seconds it takes them to put it back. */
const TAGGING = 4;

const TALK = {
  offer: "“You see what they wrote on him? His mother’s coming Sunday. If one of mine touches this wall, it’s a war. If one of theirs does, it’s a funeral. You’re from nowhere up here. You can stand there with a brush. The family put some money together.”",
  pass: "“Two of theirs, coming round the corner. Walk. Don’t run, don’t stand there. Just walk.”",
  zaire: "“I seen you. Relax. I ain’t the one who wrote that, and I ain’t saying nothing. ...My brother went the same summer he did. Reem. He was nineteen. Nobody painted him nowhere. One name. Down low, small. That’s all I’m asking.”",
  clean: "“...That’s him. That’s his face. His mother’s gonna stand right here and it’s gonna be like nobody ever touched it. Here. Don’t argue with me, take it.”",
  name: "“That’s him. You really... Wait. Who is Reem? ...You put one of THEIRS on HIS wall? Take your money. Take it and go, before I say something.”",
};
const SAY = {
  wait: ["“I’m watching the corner. You watch the wall.”", "“Go on. Nobody’s coming.”"],
  clear: ["“They’re gone. Go finish him.”"],
  seen: ["“Aye! What you doing at that wall? Nah. We putting it right back.”", "“You again? Gimme the can. Matter fact, move.”"],
  after: ["“They put it right back on him. Come on. Start over.”"],
};

/** Paint cans and a bucket at the foot of the wall while the work is on. */
function supplies() {
  const root = new THREE.Group(), owned: { dispose(): void }[] = [];
  const add = (geo: THREE.BufferGeometry, color: string, x: number, y: number, z: number) => {
    const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.2 }), m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
    owned.push(geo, mat); root.add(m);
  };
  ["#d9c4b2", "#8f8a88", "#7c4a24"].forEach((c, i) => { add(new THREE.CylinderGeometry(0.09, 0.09, 0.2, 14), "#b9bec4", 0, 0.1, i * 0.27); add(new THREE.CylinderGeometry(0.083, 0.083, 0.012, 14), c, 0, 0.205, i * 0.27); });
  add(new THREE.CylinderGeometry(0.17, 0.13, 0.28, 18), "#3f6f9c", 0.05, 0.14, 1.0);
  add(new THREE.CylinderGeometry(0.155, 0.155, 0.01, 18), "#8a86a8", 0.05, 0.272, 1.0);
  return { root, dispose: () => owned.forEach((o) => o.dispose()) };
}

export function mountWall({ session, scene, living, walk, url }: SceneHost) {
  const { say, dispose: hush } = speech(SAY), talk = choices();
  const me = () => walk.api.player(), job = () => wallOf(session.state);
  const open = () => wallHours(session.state);
  const wanted = () => wallOffered(session.state) || wallOn(session.state);
  let view: { dispose(): void } | null = null, opening = false, gone = false;

  // ------------------------------------------------------------ the wall itself
  let art: MuralArt | null = null, asked = false, plane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> | null = null, drawn = "";
  const state = () => { const w = job(); return w ? `${w.marks.length}:${w.marks.at(-1)?.length ?? 0}:${w.name ?? ""}` : ""; };
  const name = () => (job()?.name ? ZAIRES_BROTHER : null);
  function hang() {
    if (!art) {
      if (asked) return;
      asked = true;
      void MuralArt.open(url).then((a) => { if (gone || !asked) a.dispose(); else art = a; }, (e) => { console.error(e); setTimeout(() => { asked = false; }, 5000); });
      return;
    }
    if (!plane) {
      const map = new THREE.CanvasTexture(art.canvas);
      map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
      plane = new THREE.Mesh(new THREE.PlaneGeometry(FACE.z1 - FACE.z0, FACE.y1 - FACE.y0), new THREE.MeshStandardMaterial({ map, roughness: 0.87 }));
      plane.name = "memorial-wall";
      plane.rotation.y = -Math.PI / 2;
      plane.position.set(FACE.x - 0.015, (FACE.y0 + FACE.y1) / 2, MIDDLE.z);
      plane.receiveShadow = true;
      scene.add(plane);
      drawn = "";
    }
    if (drawn !== state() && !view) {
      drawn = state();
      art.draw(job()!.marks, name()); art.rest();
      plane.material.map!.needsUpdate = true;
    }
  }
  function takeDown() {
    if (plane) { scene.remove(plane); plane.geometry.dispose(); plane.material.map!.dispose(); plane.material.dispose(); plane = null; }
    art?.dispose(); art = null; asked = false;
  }

  // ------------------------------------------------------------ two of them, coming down the street
  const gauge = el("div", "wall-gauge"), word = el("strong"), sure = el("div", "sure"), fill = el("i");
  sure.append(fill); gauge.append(word, sure); gauge.hidden = true;
  uiRoot().append(gauge);
  const total = WAY.slice(1).reduce((n, p, i) => n + dist(WAY[i], p), 0), corner = dist(WAY[0], WAY[1]);
  const along = (d: number): Point & { heading: number } => {
    let i = 0;
    while (i < WAY.length - 2 && d > dist(WAY[i], WAY[i + 1])) d -= dist(WAY[i], WAY[++i]);
    const a = WAY[i], b = WAY[i + 1], t = Math.min(1, Math.max(0, d / dist(a, b)));
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, heading: away(a, b) };
  };
  /** `stop` is where they pull up once they have seen you, and `held` how long they have been at it. */
  let pass: { d: number; sure: number; saw: boolean; settled: boolean; stop: number; held: number } | null = null;
  const toWall = (p: Point) => Math.hypot(p.x - FACE.x, Math.max(FACE.z0 - p.z, 0, p.z - FACE.z1));
  function startPass(caught: boolean) {
    pass = { d: caught ? corner - 1 : 0, sure: caught ? 1 : 0, saw: false, settled: false, stop: Infinity, held: 0 };
    if (!caught) say("Imani", TALK.pass);
  }
  function stepPass(dt: number) {
    const s = pass!;
    const there = s.saw && !s.settled && s.d >= s.stop;
    if (!there) s.d += PACE * dt;
    else if ((s.held += dt) > TAGGING) settle(true);
    const lead = along(s.d), p = me(), looking = s.d > corner - 1.5 && !s.settled && !s.saw;
    WALKERS.forEach((w) => {
      const at = along(Math.max(0, s.d - w.back));
      living.stage(w.id, { x: at.x + w.side * Math.cos(at.heading), z: at.z - w.side * Math.sin(at.heading), heading: there ? Math.PI / 2 : at.heading, speed: there ? 0 : PACE, name: w.name });
    });
    if (looking) {
      const d = dist(lead, p), wrong = d < 24 && (p.speed > 2.6 || (p.speed < 0.4 && toWall(p) < 6.5));
      s.sure = Math.min(1, Math.max(0, s.sure + (wrong ? dt / SURE : -dt / 4)));
      word.textContent = p.speed > 2.6 ? "Don’t run" : toWall(p) < 6.5 && p.speed < 0.4 ? "Don’t stand at the wall" : toWall(p) < 6.5 ? "Keep walking" : "You’re nobody. Let them pass";
      gauge.dataset.tone = wrong ? "bad" : toWall(p) < 6.5 ? "warn" : "good";
      fill.style.transform = `scaleX(${s.sure.toFixed(3)})`;
      if (s.sure >= 1 && !s.saw) {
        s.saw = true;
        s.stop = Math.max(s.d, corner + 6.5);
        say("Keel", "seen");
      } else if (lead.z > FACE.z1 + 11) settle(false);
    } else if (s.saw) {
      word.textContent = "They saw you"; gauge.dataset.tone = "bad"; fill.style.transform = "scaleX(1)";
    } else if (!s.settled) {
      word.textContent = toWall(p) < 6.5 ? "Walk away from the wall" : "Don’t run"; gauge.dataset.tone = "warn"; fill.style.transform = "scaleX(0)";
    }
    gauge.hidden = s.settled;
    if (s.d >= total) endPass();
  }
  function settle(saw: boolean) {
    pass!.settled = true;
    session.wall({ passed: { saw, tag: TAG_AGAIN } });
    if (!saw) say("Imani", "clear");
  }
  function endPass() {
    if (!pass) return;
    if (pass.saw) say("Imani", "after");
    pass = null; gauge.hidden = true;
    for (const w of WALKERS) living.stage(w.id, null);
  }

  // ------------------------------------------------------------ at the wall
  function paint() {
    if (view || opening) return;
    if (!art) return say("Imani", "wait");
    const w = job()!, own = w.status === "own";
    opening = true;
    view = openWall({
      art, marks: w.marks, name: name(), phase: own ? "own" : "fix", enough: FIXED / 100,
      alarm: own || w.passes >= 2 ? null : w.passes === 0 ? { of: "scrubbed", at: 0.5 } : { of: "restored", at: 0.45 },
      keep: (marks, restored) => session.wall({ marks, restored: restored * 100 }),
      close: (why) => {
        view = null; drawn = "";
        if (why === "away" || why === "caught") startPass(why === "caught");
        else if (why === "done" && own) say("Imani", "“Let me see him.”");
      },
    });
    opening = false;
  }
  function talkImani() {
    const who = "Imani", w = job();
    if (wallOffered(session.state)) return talk.ask(who, TALK.offer, [{ text: `Give me the brush ($${WALL_PAY})`, act: () => session.wall("take") }, { text: "I can’t be in that", act: () => {}, quiet: true }]);
    if (w?.status !== "own" || !w.marks.length) return say(who, "wait");
    talk.ask(who, w.name ? TALK.name : TALK.clean, [{ text: w.name ? "He was nineteen" : `Take the money ($${wallPay(w)})`, act: () => session.wall("finish") }, { text: "Let me fix one thing", act: () => {}, quiet: true }]);
  }
  function talkZaire() {
    const who = "Zaire";
    talk.ask(who, TALK.zaire, [
      { text: "Put his name up", act: () => { session.wall({ zaire: true }); say(who, "“...Appreciate you. For real. I was never here.”"); } },
      { text: "I can’t do that here", act: () => { session.wall({ zaire: false }); say(who, "“Yeah. I figured. Had to ask.”"); } },
      { text: "Let me think", act: () => {}, quiet: true },
    ]);
  }

  function build() {
    const kit = supplies();
    kit.root.position.set(17.7, 0.15, -191.9);
    scene.add(kit.root);
    walk.api.setTask("wall", {
      prompt() {
        const p = me(), w = job();
        if (pass) return pass.settled ? null : "nothing";
        if (!wanted() || !open()) return null;
        if (w?.status === "asked" && dist(p, zaire) < 2.2) return { text: "Talk · Zaire", act: talkZaire };
        // A longer reach while she is who you came to see; with a brush in hand, the wall is.
        if (dist(p, imaniAt) < (!w || w.status === "own" ? 3 : 2)) return { text: "Talk · Imani", act: talkImani };
        if (w && w.status !== "asked" && toWall(p) < 3.4) return { text: w.status === "own" ? "Add something" : w.marks.length ? "Keep painting" : "Scrub it off", act: paint };
        return null;
      },
      hands: () => null,
    });
    const imaniAt = { x: LOOKOUT.x, z: LOOKOUT.z, heading: LOOKOUT.heading, speed: 0 }, zaire = { x: 30, z: -203.4, heading: -Math.PI / 2, speed: 0 };
    let shown = false;
    const step = (who: typeof imaniAt, to: Point, pace: number, dt: number) => {
      const d = dist(who, to);
      if (d < 0.1) { who.speed = 0; return true; }
      const go = Math.min(d, pace * dt);
      who.heading = turned(who.heading, away(who, to), dt * 7); who.speed = pace;
      who.x += ((to.x - who.x) / d) * go; who.z += ((to.z - who.z) / d) * go;
      return false;
    };
    return {
      update(dt: number) {
        const p = me(), on = wanted() && open() && !document.body.classList.contains("in-combat");
        kit.root.visible = on && wallOn(session.state);
        if (pass && !on) endPass();
        if (pass) stepPass(dt);
        if (!on) { living.stage(IMANI, null); living.stage(ZAIRE, null); return; }
        // Imani can't be seen here either.
        const hide = pass ? (imaniAt.z < -169 && imaniAt.x < 17 ? AROUND[0] : AROUND[1]) : imaniAt.x > 17 ? AROUND[0] : LOOKOUT;
        if (step(imaniAt, hide, 2.4, dt)) imaniAt.heading = turned(imaniAt.heading, dist(p, imaniAt) < 4 ? away(imaniAt, p) : LOOKOUT.heading, dt * 5);
        living.stage(IMANI, { ...imaniAt, name: "Imani" });
        const status = job()?.status;
        if (status === "asked") {
          shown = true;
          if (step(zaire, zaire.x > 17 ? { x: 16.8, z: -203.4 } : ZAIRE_AT, 1.5, dt)) zaire.heading = turned(zaire.heading, away(zaire, p), dt * 5);
          living.stage(ZAIRE, { ...zaire, name: "Zaire" });
        } else if (shown) {
          if (step(zaire, zaire.z > -203.3 ? { x: 16.8, z: -203.4 } : { x: 34, z: -203.4 }, 1.6, dt) && zaire.x > 30) { shown = false; living.stage(ZAIRE, null); }
          else if (shown) living.stage(ZAIRE, { ...zaire, name: "Zaire" });
        }
      },
      dispose() {
        endPass();
        living.stage(IMANI, null); living.stage(ZAIRE, null);
        walk.api.setTask("wall", null);
        scene.remove(kit.root); kit.dispose();
      },
    };
  }
  let set: ReturnType<typeof build> | null = null;
  return {
    update(dt: number) {
      const d = dist(me(), MIDDLE);
      if (job() && d < SCENE) hang();
      else if (art && d > GONE) takeDown();
      if (!set && wanted() && d < SCENE) set = build();
      if (!set) return;
      set.update(dt);
      if (d > GONE || (!wanted() && !pass && d > 10)) { set.dispose(); set = null; }
    },
    get talking() { return talk.open || view !== null; },
    /** The wall fills the screen. */
    get covering() { return view !== null; },
    /** For tests: the marks as they stand up close, and the pass. */
    get view() { return view as ReturnType<typeof openWall> | null; },
    get pass() { return pass; },
    objective(): Objective | null {
      const s = session.state, w = job();
      if (wallOffered(s)) return { key: "wall:offer", title: "See Imani about the wall", detail: open() ? "The memorial in the Nawf, by the bodega." : "The memorial in the Nawf. Imani is there from 8 AM.", rest: !open() };
      if (!w || !wallOn(s)) return null;
      if (!open()) return { key: "wall:closed", title: "Too dark to paint", detail: "Imani is back at the wall at 8 AM.", rest: true };
      if (pass && !pass.settled) return { key: "wall:walk", title: "Get off the wall", detail: "Walk away like you were never there. Don’t run." };
      if (w.status === "asked") return { key: "wall:zaire", title: "Zaire wants a word", detail: "By the corner. Alone." };
      if (w.status === "own") return { key: "wall:own", title: "Show Imani", detail: "Or add something of your own to the wall first." };
      return w.seen && w.passes === w.seen && w.restored < 40 ? { key: `wall:again:${w.seen}`, title: "They tagged him again", detail: "Scrub it off and put him back." } : { key: "wall:fix", title: "Fix the wall", detail: "Get the tag off, then paint what was under it." };
    },
    first: () => (wallOffered(session.state) ? open() && dist(me(), LOOKOUT) < 30 : wallOn(session.state) && dist(me(), MIDDLE) < 75),
    target(): Point | null {
      const w = job();
      if (pass && !pass.settled) return { x: 16.4, z: -178 };
      return w?.status === "asked" ? ZAIRE_AT : !w || w.status === "own" ? LOOKOUT : { x: 17.2, z: MIDDLE.z };
    },
    dispose() { gone = true; set?.dispose(); set = null; view?.dispose(); view = null; talk.close(); hush(); takeDown(); gauge.remove(); },
  };
}
