// Sidewalk cuts in the walkable city: Unc Ray's chair out front, who is waiting, who is in it, and what they say.
// The cutting is story/chair.ts; what each cut pays and does is systems/SidewalkCuts.ts, through the session.
import * as THREE from "three";
import { CUSTOMERS, UNC_RAY, chairOpen, cutsAverage, cutsOf, cutsOffered, gradeOf, nextCustomer, wearsHat, type CustomerId, type Grade } from "../../systems/SidewalkCuts";
import type { Objective } from "./chains";
import { openChair, type ChairLine } from "./chair";
import { away, dist, type Point } from "./route";
import { choices, speech, type SceneHost } from "./scene";

/** ?sandbox&cuts starts on the sidewalk by the shop. */
export const CUTS_START = { x: -17.4, z: 47.6, heading: -Math.PI / 2 };
const CHAIR = { x: -20.2, z: 47.2, heading: 0 }, RAY = { x: -22.2, z: 46.7, heading: 0.5 };
/** Where the next ones stand, along the wall. */
const WAITING = [{ x: -18.4, z: 46.4, heading: -0.7 }, { x: -17.2, z: 46.5, heading: -0.9 }];
/** How far down each one sits, and how much of the cape they fill. */
const SEAT: Record<CustomerId, { sunk: number; wide: number }> = { "mr-lewis": { sunk: 0.33, wide: 0.92 }, "big-riq": { sunk: 0.35, wide: 1.14 }, boogie: { sunk: 0.37, wide: 0.92 } };
/** Where they get up to, clear of the chair. */
const UP = { x: -19.1, z: 48.5, heading: 1.2 };
const SCENE = 60, GONE = 90;

const TALK = {
  offer: "“You see any lights on in there? Me neither. Busiest day of the week, and my other barber ain’t show. So we outside today. You got steady hands? They pay you, not me. Just don’t push nobody’s hairline back in front of my shop.”",
  well: "“Three heads and nobody crying. You did that with no lights, too. There’s always a chair in here for you.”",
  badly: "“I’m gonna be hearing about this until I’m dead. But you showed up, and he didn’t. Thank you. Give me my clippers.”",
};
const SIT: Record<CustomerId, string> = {
  "mr-lewis": "“Same thing I been getting for thirty years. Unc Ray knows. Just line up the front. Put that hot towel on me and let me rest my eyes.”",
  "big-riq": "Big Riq sits down. He points at his beard, looks at the clippers, then looks at you.",
  boogie: "“Aye, I got somewhere to be tonight and she got friends. I need this PERFECT. Watch the locs, just crisp the front up.”",
};
const CHAT: Record<CustomerId, ChairLine[]> = {
  "mr-lewis": [
    { at: 0, text: "“Mm. That towel is right. You could be a barber, if you don’t talk too much.”" },
    { at: 0.28, text: "“First cut I got on this block was three dollars. And the man was drunk. Heh. Hah!”", moves: "laugh" },
    { at: 0.62, text: "“You know I had a hairline like yours once. Then I opened a store.”", moves: "laugh" },
  ],
  "big-riq": [
    { at: 0.05, text: "“...”" },
    { at: 0.3, text: "Somebody honks. Riq turns to see who.", moves: "turn" },
    { at: 0.68, text: "“...You breathing hard.”" },
  ],
  boogie: [
    { at: 0, text: "“So boom, she said bring somebody for her cousin. I said Trell. She said not Trell.”" },
    { at: 0.2, text: "“NOT Trell! She knew his name and everything! Haha!”", moves: "laugh" },
    { at: 0.5, text: "“How it’s looking? Don’t tell me. Tell me. Nah, don’t tell me.”" },
    { at: 0.72, text: "“You heard Bam fell off the porch? Off the PORCH, bro! Hahaha!”", moves: "laugh" },
  ],
};
const TITLE: Record<Grade, string> = { crisp: "Crisp", good: "Clean", rough: "A little crooked", pushed: "Pushed back" };
const AFTER: Record<CustomerId, Record<Grade, string>> = {
  "mr-lewis": {
    crisp: "“Now that’s a line. That’s 1994 right there. Keep the change.”", good: "“That’ll do. That’ll do just fine.”",
    rough: "“Hm. My left side always was a little different from my right.”", pushed: "“Son. Where is my forehead supposed to stop?”",
  },
  "big-riq": {
    crisp: "He looks in the mirror for a long time. He nods, once. He tips.", good: "He looks in the mirror. “Aight.”",
    rough: "He looks in the mirror. He looks at you. He counts out half.", pushed: "He looks in the mirror. He gets up. He doesn’t say anything, and nobody else does either.",
  },
  boogie: {
    crisp: "“OH that’s DISRESPECTFUL! Look at this line! I’m telling everybody who did this!”", good: "“Okay, okay! I can work with this. She gon’ like this.”",
    rough: "“It’s... we gon’ keep the lights low tonight.”", pushed: "“BRO. Bro, where it go? WHERE IT GO? Somebody get me a hat!”",
  },
};

/** The chair, and the cape that covers whoever is in it from the neck down. */
function furniture() {
  const chair = new THREE.Group(), owned: { dispose(): void }[] = [];
  const paint = (color: string, roughness: number, metalness = 0) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, side: THREE.DoubleSide }); owned.push(m); return m; };
  const red = paint("#7d1f22", 0.45), chrome = paint("#c9ced3", 0.25, 0.8), dark = paint("#1c1d23", 0.6), cream = paint("#eee9df", 0.8);
  const put = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, into = chair) => { owned.push(geo); const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; into.add(m); return m; };
  put(new THREE.CylinderGeometry(0.33, 0.36, 0.06, 24), chrome, 0, 0.03, 0);
  put(new THREE.CylinderGeometry(0.07, 0.09, 0.42, 16), chrome, 0, 0.26, 0);
  put(new THREE.BoxGeometry(0.58, 0.14, 0.54), red, 0, 0.52, 0);
  put(new THREE.BoxGeometry(0.54, 0.62, 0.12), red, 0, 0.88, -0.29).rotation.x = -0.1;
  put(new THREE.BoxGeometry(0.28, 0.16, 0.09), red, 0, 1.27, -0.33);
  const arms = new THREE.Group(); // under the cape while somebody sits
  for (const x of [-0.33, 0.33]) { put(new THREE.BoxGeometry(0.08, 0.06, 0.46), red, x, 0.78, 0.01, arms); put(new THREE.BoxGeometry(0.04, 0.24, 0.05), chrome, x, 0.64, 0.16, arms); }
  chair.add(arms);
  put(new THREE.BoxGeometry(0.42, 0.03, 0.2), chrome, 0, 0.16, 0.42).rotation.x = 0.35;
  const cloth = new THREE.Group();
  const drape = new THREE.LatheGeometry([[0.088, 1.18], [0.17, 1.15], [0.27, 1.09], [0.34, 0.96], [0.38, 0.72], [0.42, 0.44], [0.45, 0.26]].map(([r, y]) => new THREE.Vector2(r, y)), 28);
  put(drape, dark, 0, 0, 0.03, cloth).scale.set(1.12, 1, 0.98);
  put(new THREE.TorusGeometry(0.093, 0.016, 8, 24), cream, 0, 1.17, 0.03, cloth).rotation.x = Math.PI / 2;
  chair.add(cloth);
  return { chair, cloth, arms, dispose: () => owned.forEach((o) => o.dispose()) };
}
/** Boogie's hat for the week: a bucket hat pulled right down over it. */
function bucketHat() {
  const cloth = new THREE.MeshStandardMaterial({ color: "#c8b48a", roughness: 0.9, side: THREE.DoubleSide });
  const shape = new THREE.LatheGeometry([[0, 0.265], [0.1, 0.262], [0.128, 0.245], [0.146, 0.13], [0.152, 0.115], [0.215, 0.055]].map(([r, y]) => new THREE.Vector2(r, y)), 28);
  const hat = new THREE.Group(), mesh = new THREE.Mesh(shape, cloth);
  mesh.castShadow = true;
  mesh.position.z = 0.012;
  mesh.scale.z = 1.12;
  hat.add(mesh);
  return { hat, dispose: () => { shape.dispose(); cloth.dispose(); } };
}

export function mountCuts({ session, scene, living, walk, url }: SceneHost) {
  const { say, dispose: hush } = speech({ wait: ["“Take your time. Take ALL your time.”", "“I’m next, right? I’m next.”"] }), talk = choices();
  const me = () => walk.api.player();
  const job = () => cutsOf(session.state);
  const wanted = () => chairOpen(session.state) && (cutsOffered(session.state) || job()?.status === "cutting");
  const hat = bucketHat();
  let close: { dispose(): void; line?: import("./clippers").Lineup } | null = null, gone = false;

  function sitDown(id: CustomerId) {
    const name = session.state.characters[id].name;
    // Up close while it loads too: the first tap already answers.
    const opening = (close = { dispose: () => { opening.over = true; } }) as { dispose(): void; over?: boolean };
    const heard = id === "big-riq" ? null : session.chairTalk(id);
    const lines = heard ? [...CHAT[id], { at: 0.85, text: `“You ain’t hear this from me. ${heard}”` }] : CHAT[id];
    void openChair({
      id, name, lines, url,
      finish: (score) => { const grade = gradeOf(score); session.cuts({ cut: id, score }); return { title: TITLE[grade], says: AFTER[id][grade] }; },
      close: () => { close = null; if (!nextCustomer(session.state)) say("Unc Ray", "“That’s everybody. Come here, let me talk to you.”"); else if (nextCustomer(session.state) === "boogie") say("Boogie", "“My turn, my turn. Move.”"); },
    }).then((view) => { if (opening.over || gone) view.dispose(); else if (close === opening) close = view; });
  }
  function talkRay() {
    if (cutsOffered(session.state)) return talk.ask("Unc Ray", TALK.offer, [{ text: "Give me the clippers", act: () => session.cuts("take") }, { text: "Not today, Unc", act: () => {}, quiet: true }]);
    if (nextCustomer(session.state)) return say("Unc Ray", "“They’re waiting on you, not me.”");
    const grade = gradeOf(cutsAverage(job()!)), well = grade === "crisp" || grade === "good";
    talk.ask("Unc Ray", well ? TALK.well : TALK.badly, [{ text: well ? "Anytime, Unc" : "My bad, Unc", act: () => session.cuts("finish") }]);
  }

  function build() {
    const set = furniture(), root = set.chair;
    root.name = "sidewalk-cuts";
    root.position.set(CHAIR.x, 0, CHAIR.z);
    root.rotation.y = CHAIR.heading;
    scene.add(root);
    walk.api.setObstacles("cuts", [{ id: "barber-chair", x0: CHAIR.x - 0.4, x1: CHAIR.x + 0.4, z0: CHAIR.z - 0.4, z1: CHAIR.z + 0.5, top: 1.3 }]);
    walk.api.setTask("cuts", {
      prompt() {
        const p = me(), next = job() && nextCustomer(session.state);
        if (!wanted()) return null;
        if (next && dist(p, CHAIR) < 1.9) return { text: `Cut · ${session.state.characters[next].name}`, act: () => talk.ask(session.state.characters[next].name, SIT[next], [{ text: "Sit back", act: () => sitDown(next) }, { text: "Give me a second", act: () => {}, quiet: true }]) };
        if (dist(p, RAY) < 1.9) return { text: "Talk · Unc Ray", act: talkRay };
        return null;
      },
      hands: () => null,
    });
    const people = () => [...CUSTOMERS, UNC_RAY];
    const letGo = () => { for (const id of people()) living.stage(id, null); };
    let sitting: CustomerId | undefined, up: { id: CustomerId; t: number } | null = null;
    return {
      update(dt: number) {
        const p = me(), on = wanted() && !document.body.classList.contains("in-combat"), started = job()?.status === "cutting";
        root.visible = on;
        if (!on) return letGo();
        const names = session.state.characters, line = CUSTOMERS.filter((id) => started ? job()!.scores[id] === undefined && names[id].status === "active" : true);
        const seated = started ? line[0] : undefined, waiting = started ? line.slice(1) : line.slice(0, 2);
        set.cloth.visible = !!seated; set.arms.visible = !seated;
        if (seated) set.cloth.scale.set(SEAT[seated].wide, 1, SEAT[seated].wide);
        if (sitting && sitting !== seated) { up = { id: sitting, t: 0.6 }; }
        sitting = seated;
        if (up && (up.t -= dt) <= 0) up = null;
        for (const id of CUSTOMERS) {
          const w = waiting.indexOf(id);
          living.stage(id, id === seated ? { ...CHAIR, z: CHAIR.z + 0.03, speed: 0, name: names[id].name, sunk: SEAT[id].sunk }
            : id === up?.id ? { ...UP, speed: 0, name: names[id].name }
            : w >= 0 && w < WAITING.length ? { ...WAITING[w], speed: 0, name: names[id].name } : null);
        }
        living.stage(UNC_RAY, { ...RAY, heading: dist(p, RAY) < 4 ? away(RAY, p) : RAY.heading, speed: 0, name: "Unc Ray" });
      },
      dispose() {
        letGo();
        walk.api.setTask("cuts", null); walk.api.setObstacles("cuts", []);
        scene.remove(root); set.dispose();
      },
    };
  }
  let set: ReturnType<typeof build> | null = null;
  return {
    update(dt: number) {
      living.wear("boogie", wearsHat(session.state) && !(set && job()?.status === "cutting" && nextCustomer(session.state) === "boogie") ? hat.hat : null);
      const d = dist(me(), CHAIR);
      if (!set && wanted() && d < SCENE) set = build();
      if (!set) return;
      set.update(dt);
      if (d > GONE || (!wanted() && d > 8)) { set.dispose(); set = null; }
    },
    get talking() { return talk.open || close !== null; },
    /** The head fills the screen. */
    get covering() { return close?.line !== undefined; },
    get line() { return close?.line ?? null; },
    objective(): Objective | null {
      const s = session.state, open = chairOpen(s);
      if (cutsOffered(s)) return { key: "cuts:offer", title: "Help Unc Ray", detail: open ? "His lights are off and the chair is on the sidewalk." : "The barber shop on Blocc Boy Blvd opens at 8 AM." };
      if (job()?.status !== "cutting") return null;
      if (!open) return { key: "cuts:closed", title: "Too dark to cut", detail: "Unc Ray puts the chair out again at 8 AM.", rest: true };
      const next = nextCustomer(s), left = CUSTOMERS.filter((id) => job()!.scores[id] === undefined && s.characters[id].status === "active").length;
      return next ? { key: `cuts:${next}`, title: `${s.characters[next].name} is in the chair`, detail: left > 1 ? `${left - 1} more waiting.` : "Last one." } : { key: "cuts:end", title: "See Unc Ray", detail: "That was the last head." };
    },
    first: () => (cutsOffered(session.state) ? chairOpen(session.state) && dist(me(), RAY) < 24 : job()?.status === "cutting" && dist(me(), RAY) < SCENE),
    target(): Point | null { return job()?.status === "cutting" && nextCustomer(session.state) ? { x: CHAIR.x, z: CHAIR.z + 1.2 } : RAY; },
    dispose() { gone = true; set?.dispose(); set = null; close?.dispose(); talk.close(); hush(); living.wear("boogie", null); hat.dispose(); },
  };
}
