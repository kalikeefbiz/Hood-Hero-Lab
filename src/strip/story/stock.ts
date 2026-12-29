// Ms. Tonya's missing stock in the walkable city: she asks you outside the beauty supply, you post up across the
// street, and whoever leaves wrong gets followed up Kirkwood St to Dirty Money Drive. This is where people are
// and what they say; what it pays and who hears about it is systems/MissingStock.ts, through the session.
import * as THREE from "three";
import { OPEN, THIEF, TONYA, HUSH, shopOpen, stockAnswers, stockOf, stockOffered, stockPay, type Angle, type StockOutcome } from "../../systems/MissingStock";
import { WALLS, type Rect } from "../cityMap";
import type { CarriedBox } from "../player/controller";
import { el } from "../placePanel";
import { uiRoot } from "../uiRoot";
import type { Objective } from "./chains";
import { away, dist, routeBetween, turned, type Point } from "./route";
import { choices, speech, type SceneHost } from "./scene";
import { CLOSE, FAR, Tail } from "./tail";

/** ?sandbox&stock starts on the sidewalk by her door. */
export const STOCK_START = { x: -1.6, z: 47.3, heading: -Math.PI / 2 };
const DOOR: Point = { x: -7.75, z: 44.4 }, STEP: Point = { x: -7.75, z: 46.6 };
const TONYA_AT = { x: -5, z: 46.5, heading: 0.2 };
/** Across Blocc Boy Blvd, with the door in view. */
export const POST: Point = { x: -7, z: 58.3 };
/** The bando's yard on Dirty Money Drive, and what he has stacked in it. */
const YARD = { x: -33.4, z: -78.6, heading: Math.PI }, STACK: Point = { x: -34.7, z: -77.9 };
/** The middle of all of it: cars, shop and yard are within SCENE of here. */
const MIDDLE: Point = { x: 0, z: -16 }, SCENE = 105, GONE = 150;
/** Parked along Kirkwood St, each a few steps behind where he checks over his shoulder. */
const CARS = [{ z: 39, paint: "c.bgr" }, { z: 19, paint: "c.rgb" }, { z: -12, paint: "vec3(max(c.r, max(c.g, c.b)))" }, { z: -47, paint: "c.grb * 0.35" }, { z: -63, paint: "c.bgr * vec3(0.5)" }];
const CAR = { x: 8.75, length: 5.1, half: 0.92, top: 1.32 };
/** How far along his way he looks back, in metres. */
const LOOKS = [34, 62, 90, 122, 141, 158];
/** Seconds after it goes wrong before he tries the shop again. */
const BREATHER = 8;
const BAG: CarriedBox = { w: 0.34, h: 0.3, d: 0.2 };

const SAY = {
  out: ["“No bag, and he walking funny.”"],
  shay: ["“You following me? Boy, go home.”"],
  keisha: ["“Why you walking behind me? I paid for this.”"],
  hears: ["“Who’s back there?”", "“...Hold on.”", "“I know I heard something.”"],
  called: ["“You following me, bro? ...Nah. I’m tripping.”"],
  spotted: ["“Why you on my heels, bro? You lost?”", "“You again? Get off my back, bro.”"],
  yard: ["“Yeah, twenty-two inch, still in the plastic. Tell your cousin bring cash.”"],
  back: ["“Granny gon’ kill me. Aight. It’ll be there.”"],
  after: ["“You straight with me. Now go home before somebody see us.”"],
};
const TALK = {
  offer: "“You Flacco’s friend? Good. Hair keeps walking out my store. I count it at night and it’s short in the morning. My customers leave with a bag. Whoever this is don’t. Stand across the street, see who it is, and see where he takes it. Don’t start nothing.”",
  found: "“I been looking at that same corner all day. Tell me you saw something.”",
  thief: "“...How long you been standing there?”",
  refused: "“We already talked. You still here?”",
  angle: "“Say what you came to say.”",
};
const REPLY: Record<StockOutcome, string> = {
  told: "“J-Money. I knew that boy when he was in diapers. I’m calling Riq. Here, you earned this.”",
  returned: "“It’s coming back? All of it? I’m not even gonna ask. Here. You ever need anything out this store, you come see me.”",
  cut: "“Nothing, huh? Well. You stood out here for me, and that’s more than most. Take this for your time.”",
  crossed: "“J-Money. And he paid you to keep quiet? I appreciate you telling me anyway. Here.”",
};

interface Walker { id: string; name: string; x: number; z: number; heading: number; way: Point[]; line: "shay" | "keisha"; near: number; said: boolean }

export function mountStock({ session, scene, living, walk, loader, url }: SceneHost) {
  const { say, dispose: hush } = speech(SAY), talk = choices();
  const me = () => walk.api.player();
  const job = () => stockOf(session.state);
  const open = () => shopOpen(session.state);
  const wanted = () => stockOffered(session.state) || (job() !== undefined && job()!.status !== "done");

  // ------------------------------------------------------------ how it is going, on screen
  const gauge = el("div", "tail-gauge"), word = el("strong", ""), bar = el("div", "far"), dot = el("i"), sure = el("div", "sure"), fill = el("i");
  gauge.hidden = true;
  gauge.setAttribute("role", "status");
  bar.append(dot); sure.append(fill);
  gauge.append(word, bar, sure);
  uiRoot().append(gauge);
  /** The bar runs from right behind him to out of sight; its middle stretch is where you want to be. */
  const place = (d: number) => d < CLOSE ? (d / CLOSE) * 0.2 : d < FAR ? 0.2 + ((d - CLOSE) / (FAR - CLOSE)) * 0.6 : Math.min(1, 0.8 + (d - FAR) / 60);
  function showGauge(tail: Tail | null) {
    gauge.hidden = !tail || tail.doing === "arrived" || tail.doing === "over";
    if (!tail || gauge.hidden) return;
    const p = me(), d = dist(p, tail);
    const [text, tone] = tail.seen ? p.speed < 0.3 && d > CLOSE ? ["He’s looking. Don’t move", "warn"] : ["He sees you. Stop", "bad"]
      : tail.doing === "looking" ? ["He’s looking. Don’t move", "warn"]
      : tail.doing === "slowing" ? ["Stop. He’s about to look back", "warn"]
      : d < CLOSE ? ["Too close", "bad"] : d > FAR ? ["You’re losing him", "bad"] : ["Good distance", "good"];
    if (word.textContent !== text) word.textContent = text;
    gauge.dataset.tone = tone;
    dot.style.left = `${place(d) * 100}%`;
    fill.style.transform = `scaleX(${tail.suspicion.toFixed(3)})`;
  }

  // ------------------------------------------------------------ the street
  function build() {
    const root = new THREE.Group();
    root.name = "missing-stock";
    scene.add(root);
    const solids: Rect[] = CARS.map((c, i) => ({ id: `kirkwood-car-${i}`, top: CAR.top, x0: CAR.x - CAR.half, x1: CAR.x + CAR.half, z0: c.z - CAR.length / 2, z1: c.z + CAR.length / 2 }));
    walk.api.setObstacles("stock", solids);
    let gone = false;
    const paints: THREE.Material[] = [];
    void loader.loadAsync(url("assets/models/lowrider.glb")).then(({ scene: car }) => {
      if (gone) return;
      const size = new THREE.Box3().setFromObject(car).getSize(new THREE.Vector3());
      car.scale.multiplyScalar(CAR.length / Math.max(size.x, size.z));
      if (size.x > size.z) car.rotation.y = Math.PI / 2;
      car.updateMatrixWorld(true);
      car.position.y -= new THREE.Box3().setFromObject(car).min.y;
      for (const [i, c] of CARS.entries()) {
        const one = new THREE.Group().add(car.clone());
        one.position.set(CAR.x, 0, c.z);
        if (i % 2) one.rotation.y = Math.PI;
        one.traverse((o) => {
          if (!(o instanceof THREE.Mesh)) return;
          o.castShadow = o.receiveShadow = true;
          const m = (o.material as THREE.MeshStandardMaterial).clone();
          // One red car's picture, its colours swapped round for each of the others.
          m.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>\n{ vec3 c = diffuseColor.rgb; diffuseColor.rgb = ${c.paint}; }`); };
          m.customProgramCacheKey = () => c.paint;
          paints.push(m); o.material = m;
        });
        root.add(one);
      }
    }).catch((e) => console.error("Kirkwood’s cars didn’t load", e));

    const pink = new THREE.MeshStandardMaterial({ color: "#d9588f", roughness: 0.6 }), white = new THREE.MeshStandardMaterial({ color: "#f3ece4", roughness: 0.7 });
    const boxGeo = new THREE.BoxGeometry(0.44, 0.26, 0.3), bandGeo = new THREE.BoxGeometry(0.445, 0.07, 0.305), bagGeo = new THREE.BoxGeometry(BAG.w, BAG.h, BAG.d);
    const stack = new THREE.Group();
    for (const [x, y, z, turn] of [[0, 0.13, 0, 0.1], [0.5, 0.13, 0.05, -0.2], [0.22, 0.39, 0.02, 0.25], [0.95, 0.13, 0.2, 0.7]]) {
      const box = new THREE.Group().add(new THREE.Mesh(boxGeo, pink), new THREE.Mesh(bandGeo, white));
      box.position.set(x, y, z); box.rotation.y = turn;
      box.traverse((o) => { o.castShadow = o.receiveShadow = true; });
      stack.add(box);
    }
    stack.position.set(STACK.x, 0, STACK.z);
    root.add(stack);
    const bags = new Map<string, THREE.Mesh>();

    // ------------------------------------------------------------ who is out
    const thief = { ...YARD, speed: 0 };
    let phase: "post" | "watching" | "tailing" | "running" = "post";
    let why: "spotted" | "lost" | null = null;
    let clock = 0, tail: Tail | null = null, walkers: Walker[] = [], fleeing: Point[] = [], heard = 0;
    const settled = () => job()?.status === "done";
    const near = [...WALLS.filter((w) => w.x1 > -60 && w.x0 < 40 && w.z1 > -115 && w.z0 < 70), ...solids];

    function send(id: string, line: Walker["line"], way: Point[]) {
      if (session.state.characters[id]?.status !== "active") return;
      walkers.push({ id, name: session.state.characters[id].name, x: DOOR.x, z: DOOR.z, heading: 0, way: [STEP, ...way], line, near: 0, said: false });
    }
    function watch(dt: number) {
      const before = clock, again = (job()?.blown ?? 0) > 0 || why !== null;
      clock += dt;
      const at = (t: number) => before < t && clock >= t;
      if (at(1)) send("shay-reservoir", "shay", [{ x: -9, z: 47.1 }, { x: -60, z: 47.1 }]);
      if (!again && at(8)) send("keisha-reservoir", "keisha", [{ x: 6, z: 47.1 }, { x: 6, z: 58.6 }, { x: 6, z: 110 }]);
      const his = again ? 8 : 16;
      // He stands in the door and looks both ways first.
      if (clock > his) {
        const t = clock - his, out = Math.min(1, t / 1.4);
        Object.assign(thief, { x: DOOR.x, z: DOOR.z + (STEP.z - DOOR.z) * out, heading: out < 1 ? 0 : Math.sin((t - 1.4) * 2.6) * 1.2, speed: out < 1 ? 1.4 : 0 });
        if (t > 4) {
          const way = routeBetween(STEP, YARD);
          if (!way) return;
          tail = new Tail([...way.points.slice(0, -1), YARD], LOOKS, near);
          phase = "tailing"; heard = 0;
          say("You", "out");
        }
      }
    }
    function follow(dt: number) {
      const t = tail!, p = me(), event = t.update(dt, p);
      Object.assign(thief, { x: t.x, z: t.z, heading: t.heading, speed: t.speed });
      if (event === "warning" && t.suspicion > 0.25) say("J-Money", "hears");
      else if (event === "called") say("J-Money", "called");
      else if (event === "spotted") {
        say("J-Money", "spotted");
        session.stock("blow");
        why = "spotted"; phase = "running"; clock = 0;
        thief.heading = away(thief, p);
        fleeing = (routeBetween(thief, YARD)?.points ?? []).slice(1);
      } else if (event === "lost") { why = "lost"; phase = "post"; tail = null; clock = 0; }
      if (t.doing === "arrived") {
        thief.heading = turned(thief.heading, YARD.heading, dt * 4); thief.speed = 0;
        // Near enough to see what he is standing next to.
        heard += dt;
        if (heard > 1 && dist(p, thief) < 17) { session.stock("find"); tail = null; say("J-Money", "yard"); }
        else if (dist(p, thief) > 60) { why = "lost"; phase = "post"; tail = null; clock = 0; }
      }
    }
    function run(dt: number) {
      clock += dt;
      thief.speed = 0;
      if (clock < 1.4) return;
      const to = fleeing[0];
      if (!to || clock > 9) { phase = "post"; tail = null; clock = 0; return; }
      const d = dist(thief, to), go = Math.min(d, 4 * dt);
      thief.heading = turned(thief.heading, away(thief, to), dt * 9); thief.speed = 4;
      if (d > 1e-4) { thief.x += ((to.x - thief.x) / d) * go; thief.z += ((to.z - thief.z) / d) * go; }
      if (d - go < 0.05) fleeing.shift();
    }
    function moveWalkers(dt: number) {
      const p = me();
      walkers = walkers.filter((w) => {
        const to = w.way[0];
        if (!to || dist(w, p) > 46) { living.stage(w.id, null); return false; }
        const d = dist(w, to), go = Math.min(d, 1.35 * dt);
        w.near = dist(w, p) < 7 && dist(p, POST) > 14 && p.speed > 0.3 ? w.near + dt : 0;
        const turnedRound = w.near > 2.5 && !w.said;
        if (turnedRound) { w.said = true; say(w.name, w.line); }
        w.heading = turned(w.heading, away(w, to), dt * 6);
        if (d > 1e-4) { w.x += ((to.x - w.x) / d) * go; w.z += ((to.z - w.z) / d) * go; }
        if (d - go < 0.05) w.way.shift();
        living.stage(w.id, { x: w.x, z: w.z, heading: w.heading, speed: 1.35, name: w.name, carrying: BAG });
        const hands = living.handsOf(w.id);
        if (hands) {
          let bag = bags.get(w.id);
          if (!bag) bags.set(w.id, (bag = new THREE.Mesh(bagGeo, pink)));
          if (bag.parent !== hands) hands.add(bag);
        }
        return true;
      });
      for (const [id, bag] of bags) if (!walkers.some((w) => w.id === id)) { bag.removeFromParent(); bags.delete(id); }
    }
    function reset() { phase = "post"; tail = null; clock = 0; for (const w of walkers) living.stage(w.id, null); walkers = []; }

    // ------------------------------------------------------------ talking
    const ask = (angle: Angle) => () => { session.stock({ ask: angle }); if (job()?.deal === "returned") say("J-Money", "back"); else say("J-Money", "“Say that again. Louder, so Riq and them can hear it.”"); };
    function talkThief() {
      const deal = job()?.deal, leave = { text: "Walk off", act: () => {}, quiet: true };
      if (deal === "returned" || deal === "cut") return say("J-Money", "after");
      const cut = { text: `Cut me in ($${HUSH})`, act: () => { session.stock("cut"); say("J-Money", "“Smart. You ain’t seen me, I ain’t seen you.”"); } };
      if (deal === "refused") return talk.ask("J-Money", TALK.refused, [cut, leave]);
      talk.ask("J-Money", TALK.thief, [
        { text: "It needs to go back", act: () => talk.ask("J-Money", TALK.angle, [
          { text: "Put it back or I’m putting hands on you.", act: ask("threat") },
          { text: "Your granny get her hair done there.", act: ask("people") },
          { text: "She closes, then who you taking from?", act: ask("business") },
        ]) }, cut, leave]);
    }
    const ANSWER: Record<StockOutcome, string> = { told: "It was J-Money", returned: "It’ll be back by morning", cut: "I couldn’t tell who it was", crossed: "It was J-Money. He paid me not to say" };
    function talkTonya() {
      if (stockOffered(session.state))
        return talk.ask("Ms. Tonya", TALK.offer, [{ text: `I got you ($${stockPay(session.state)})`, act: () => session.stock("take") }, { text: "Not right now", act: () => {}, quiet: true }]);
      if (job()?.status === "asked") return say("Ms. Tonya", why ? "“He’ll be back. They always come back.”" : "“Across the street, baby. He knows my face.”");
      talk.ask("Ms. Tonya", TALK.found, [
        ...stockAnswers(session.state).map((o) => ({ text: ANSWER[o], act: () => { session.stock({ settle: o }); say("Ms. Tonya", REPLY[o]); } })),
        { text: "Give me a minute", act: () => {}, quiet: true },
      ]);
    }
    walk.api.setTask("stock", {
      prompt() {
        const p = me(), status = job()?.status;
        if (settled()) return null;
        if (open() && dist(p, TONYA_AT) < 2.2) return { text: "Talk · Ms. Tonya", act: talkTonya };
        if (status === "found" && dist(p, YARD) < 2.4) return { text: "Talk · J-Money", act: talkThief };
        return tail && dist(p, thief) < 4 ? "nothing" : null;
      },
      hands: () => null,
    });

    let lingering = 0;
    return {
      update(dt: number) {
        const p = me(), status = job()?.status, busy = document.body.classList.contains("in-combat") || document.body.classList.contains("off-street");
        if (busy && phase !== "post") reset();
        // She waits outside while there is something between you, and a little after to say her piece.
        if (settled()) lingering += dt;
        const out = open() && dist(p, TONYA_AT) < 75 && (!settled() || lingering < 6);
        living.stage(TONYA, out ? { ...TONYA_AT, heading: dist(p, TONYA_AT) < 6 ? away(TONYA_AT, p) : TONYA_AT.heading, speed: 0, name: "Ms. Tonya" } : null);
        if (status === "asked") {
          if (phase === "post") { clock += dt; if ((!why || clock > BREATHER) && open() && !busy && dist(p, POST) < 6) { phase = "watching"; clock = 0; } }
          else if (phase === "watching") { if (dist(p, POST) > 45) reset(); else watch(dt); }
          else if (phase === "tailing") follow(dt);
          else run(dt);
        }
        moveWalkers(dt);
        const inYard = status === "found" && dist(p, YARD) < 75;
        if (inYard) Object.assign(thief, YARD, { heading: dist(p, YARD) < 4 ? away(YARD, p) : YARD.heading, speed: 0 });
        const thiefOut = inYard || (status === "asked" && (phase === "tailing" || phase === "running" || (phase === "watching" && thief.z < 60 && clock > (why || job()!.blown ? 8 : 16))));
        living.stage(THIEF, thiefOut ? { ...thief, name: "J-Money" } : null);
        stack.visible = status === "found" || tail?.doing === "arrived";
        showGauge(phase === "tailing" ? tail : null);
      },
      done: () => settled() && lingering > 6 && CARS.every((c) => dist(me(), { x: CAR.x, z: c.z }) > 75),
      get phase() { return phase; }, get why() { return why; }, get tail() { return tail; }, thief: () => ({ ...thief }),
      dispose() {
        gone = true;
        reset();
        moveWalkers(0);
        walk.api.setTask("stock", null);
        walk.api.setObstacles("stock", []);
        living.stage(TONYA, null); living.stage(THIEF, null);
        showGauge(null);
        scene.remove(root);
        for (const g of [boxGeo, bandGeo, bagGeo]) g.dispose();
        for (const m of [pink, white, ...paints]) m.dispose();
      },
    };
  }

  let set: ReturnType<typeof build> | null = null;
  const thiefOrShop = () => (job()?.deal && job()!.deal !== "refused") || dist(me(), YARD) > 45 ? TONYA_AT : YARD;
  return {
    update(dt: number) {
      const d = dist(me(), MIDDLE);
      if (!set && wanted() && d < SCENE) set = build();
      if (!set) return;
      set.update(dt);
      if (d > GONE || set.done()) { set.dispose(); set = null; }
    },
    get talking() { return talk.open; },
    /** What to do next for her, or null when there is nothing. */
    objective(): Objective | null {
      const s = session.state, at = job();
      if (stockOffered(s)) return { key: "stock:offer", title: "See Ms. Tonya", detail: open() ? "The beauty supply on Blocc Boy Blvd. Flacco says it pays." : `The beauty supply on Blocc Boy Blvd opens at ${OPEN} AM.` };
      if (!at || at.status === "done") return null;
      if (at.status === "found")
        return at.deal && at.deal !== "refused" ? { key: "stock:tell", title: "Go see Ms. Tonya", detail: open() ? "She’s outside the beauty supply." : `She opens at ${OPEN} AM.` }
          : { key: "stock:choose", title: "It’s J-Money. Your move", detail: "Talk to him, or go tell Ms. Tonya." };
      const phase = set?.phase ?? "post";
      if (phase === "tailing") return set!.tail?.doing === "arrived"
        ? { key: "stock:peek", title: "See what he’s got", detail: "He’s in the yard. Get close enough to look." }
        : { key: "stock:follow", title: "Follow him", detail: set!.tail?.called ? "He’s on to you. One more and he runs." : set!.tail && set!.tail.along > 14 ? "" : "Keep back. When he slows down, stop. Standing still, you’re just somebody outside." };
      if (phase === "watching") return { key: "stock:watch", title: "Watch the door", detail: "Her customers leave with a bag. Follow whoever doesn’t." };
      if (!open()) return { key: "stock:closed", title: "The shop is closed", detail: `Ms. Tonya opens at ${OPEN} AM.`, rest: true };
      if (set?.why) return { key: `stock:again:${set.why}`, title: set.why === "spotted" ? "He saw you" : "You lost him", detail: "He’ll come back for more. Post up across from the shop again." };
      return { key: "stock:post", title: "Post up across the street", detail: "Watch who comes out of the beauty supply." };
    },
    /** Hers comes before the rest of the story while you are around there. */
    first: () => stockOffered(session.state) ? open() && dist(me(), TONYA_AT) < 30 : job() !== undefined && job()!.status !== "done" && dist(me(), MIDDLE) < SCENE,
    target(): Point | null {
      const at = job();
      if (!at) return TONYA_AT;
      if (at.status === "found") return thiefOrShop();
      return set && set.phase === "tailing" ? set.thief() : set?.phase === "watching" ? null : POST;
    },
    /** No arrows on the ground while you follow him: he is the way. */
    get quiet() { return set?.phase === "tailing"; },
    get set() { return set; },
    dispose() { set?.dispose(); set = null; talk.close(); hush(); gauge.remove(); },
  };
}
