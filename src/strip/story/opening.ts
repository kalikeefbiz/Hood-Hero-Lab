// Season 1, Week 1 in the walkable city: the arrival shot, Cuzzo's message, what to do next, the
// way there on the ground, and how it ended. Presentation only. Every fact, price and line comes
// from the campaign through chains.ts; nothing here changes the story or decides an outcome.
import * as THREE from "three";
import { worldTime } from "../../core/TimeSystem";
import { BALANCE } from "../../content/balance";
import { absenceWarning } from "../../systems/Employment";
import { ANGELS_TRIO, artURL, CHAIN_EVIDENCE, characterArt, type Illustration } from "../../ui/characterArt";
import { anchorById } from "../anchors";
import { streetHeight } from "../centralMap";
import { LABEL_LAYER } from "../pins";
import { el } from "../placePanel";
import type { SceneHost } from "./scene";
import { WALLS } from "../cityMap";
import { firstWallHit } from "../player/collision";
import { uiRoot } from "../uiRoot";
import { chainsEnding, chainsOpen, openingMessage, openingObjective, storyWord, type ChainsEnding, type Objective } from "./chains";
import { mountWall } from "./wall";
import { mountNeighbors } from "./neighbors";
import { mountMoving } from "./moving";
import { mountStock } from "./stock";
import { mountCruise } from "./cruise";
import { mountCuts } from "./cuts";
import { routeBetween, stepsAlong, type Route } from "./route";

export interface OpeningHost extends SceneHost {
  camera: THREE.PerspectiveCamera;
  /** Play the arrival shot and the message first (a new life, not a continued one). */
  intro: boolean;
}

/** The arrival shot, seconds: a crane down from the rooftops to the follow camera. */
const SHOT = 7.5;
const STEPS = 16, STEP_GAP = 2.1;
/** Closer than this you can see who you're after, so the trail stops. */
const ARRIVED = 6;
const smooth = (t: number) => t * t * t * (t * (6 * t - 15) + 10);

function picture(art: Illustration, cls: string) {
  const img = el("img", cls);
  img.src = artURL(art.path);
  img.alt = art.alt;
  img.decoding = "async";
  return img;
}
function button(text: string, cls: string, onClick: () => void) {
  const b = el("button", cls, text);
  b.type = "button";
  b.onclick = onClick;
  return b;
}
/** A card over the city. Returns its element; the caller fills it and removes it. */
function overlay(cls: string, label: string) {
  const root = el("div", `story ${cls}`);
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", label);
  uiRoot().append(root);
  return root;
}

export function mountOpening(host: OpeningHost) {
  const { session, scene, camera, living, walk } = host;
  const body = document.body.classList;
  let card: HTMLElement | null = null;

  // ------------------------------------------------------------ the arrival shot and the message
  let shot = -1;
  let words: HTMLElement | null = null;
  const from = new THREE.Vector3(), look = new THREE.Vector3(), aim = new THREE.Vector3();
  const closeCard = () => { card?.remove(); card = null; };

  function startIntro() {
    if (openingMessage(session.state) === null) return;
    shot = 0;
    body.add("story-intro");
    camera.layers.disable(LABEL_LAYER);
    // Start facing the way there.
    const o = openingObjective(session.state), at = o && target(o), p = walk.api.player();
    const way = at && routeBetween(p, at);
    const step = way && stepsAlong(way, 9, 1, 1)[0];
    if (step) walk.api.turnTo(Math.atan2(step.x - p.x, step.z - p.z));
    card = overlay("story-title", "The Chains");
    words = el("div", "words");
    words.append(el("small", "", "Season 1 · Week 1"), el("h2", "", "The Chains"));
    card.append(words, button("Skip", "skip", () => { shot = SHOT; }));
  }

  function showMessage() {
    phoneCard({ name: "Cuzzo", art: characterArt(session.state, "mega", "concerned"), evidence: CHAIN_EVIDENCE,
      text: openingMessage(session.state) ?? "", reply: "Go see Cuzzo", then: () => body.remove("story-intro") });
  }
  function phoneCard(m: { name: string; art: Illustration | null; evidence?: Illustration; text: string; reply: string; then?: () => void }) {
    closeCard();
    card = overlay("story-message", `Message from ${m.name}`);
    const phone = el("div", "phone");
    const head = el("header");
    if (m.art) head.append(picture(m.art, "face"));
    const who = el("div");
    who.append(el("strong", "", m.name), el("small", "", "Message · now"));
    head.append(who);
    phone.append(head, ...(m.evidence ? [picture(m.evidence, "evidence")] : []), el("p", "bubble", m.text),
      button(m.reply, "go", () => { closeCard(); m.then?.(); refresh(true); }));
    card.append(phone);
    phone.querySelector<HTMLButtonElement>(".go")!.focus({ preventScroll: true });
  }

  // Word that reaches the player while they're out: a text gets the phone, a rumor just passes by.
  const heard = new Set(storyWord(session.state).map((w) => w.id));
  let note: HTMLElement | null = null;
  function passOnWord() {
    // Cuzzo waits until Unc has had his say and pulled off.
    const next = storyWord(session.state).filter((w) => !heard.has(w.id) && !(w.from === "mega" && moving.set)).sort((a, b) => Number(b.kind === "text") - Number(a.kind === "text"))[0];
    if (!next) return;
    heard.add(next.id);
    if (next.kind === "text")
      phoneCard({ name: next.from ? "Cuzzo" : "Flacco", art: characterArt(session.state, next.from ?? "flacco", "concerned"), text: next.text, reply: "Bet" });
    else {
      note?.remove();
      const n = (note = el("div", "story-note", next.text));
      n.setAttribute("role", "status");
      n.addEventListener("animationend", () => n.remove());
      n.onclick = () => n.remove();
      uiRoot().append(n);
    }
  }

  /** Called right after the follow camera has taken its place for this frame. */
  let last = 0;
  function craneCamera() {
    cruise.frame(camera);
    if (shot < 0) return;
    // Real time, so a slow phone sees the same shot in fewer frames. One long frame, while the
    // graphics card meets the city, doesn't eat it.
    const now = performance.now();
    shot = Math.min(SHOT, shot + (last ? Math.min((now - last) / 1000, 0.15) : 0));
    last = now;
    const p = walk.api.player();
    const t = smooth(shot / SHOT);
    if (words) words.style.opacity = String(Math.min(1, Math.max(0, (shot - 0.5) / 0.9), Math.max(0, (SHOT - 0.5 - shot) / 0.8)));
    const y = streetHeight(p.x, p.z);
    aim.copy(camera.position).setY(0);
    const yaw = Math.atan2(aim.x - p.x, aim.z - p.z);
    const reach = Math.hypot(aim.x - p.x, aim.z - p.z);
    // High and off to one side, turning in behind the player only once it is over the street.
    const turn = 1.15 * (1 - smooth(Math.min(1, shot / SHOT / 0.8)));
    const away = THREE.MathUtils.lerp(30, reach, t);
    from.set(p.x + Math.sin(yaw + turn) * away, THREE.MathUtils.lerp(19 + y, camera.position.y, t), p.z + Math.cos(yaw + turn) * away);
    look.set(p.x, y + THREE.MathUtils.lerp(3.2, 1.45, t), p.z);
    camera.position.copy(from);
    camera.lookAt(look);
    if (shot >= SHOT) { shot = -1; words = null; camera.layers.enable(LABEL_LAYER); showMessage(); }
  }

  // ------------------------------------------------------------ the objective
  const chip = el("div", "objective");
  chip.hidden = true;
  chip.setAttribute("role", "status");
  const arrow = el("span", "arrow");
  arrow.setAttribute("aria-hidden", "true");
  arrow.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26"><path d="M12 2.5 20 21l-8-4.6L4 21z" fill="currentColor"/></svg>`;
  const text = el("div", "text"), title = el("strong"), detail = el("p"), far = el("small");
  text.append(title, detail);
  const rest = button("End the day", "rest", () => askEndDay());
  rest.hidden = true;
  chip.append(arrow, text, far, rest);
  uiRoot().append(chip);

  const moving = mountMoving(host);
  const stock = mountStock(host);
  const cuts = mountCuts(host);
  const cruise = mountCruise(host);
  const wall = mountWall(host);
  const neighbors = mountNeighbors(host);
  /** What neighbors ask for by hand: each says what is next, and whether you are in the middle of it. */
  const favors = [cruise, wall, cuts, stock];
  const talking = () => favors.some((f) => f.talking);
  /** What there is to do: the story, unless you are in the middle of something for a neighbor or have nothing else on. */
  const nextUp = () => favors.find((f) => f.first())?.objective() ?? openingObjective(session.state) ?? favors.map((f) => f.objective()).find(Boolean) ?? null;
  let objective: Objective | null = null;
  let revision = -1, minute = -1, sinceAsked = 0;
  function refresh(announce = false) {
    revision = session.revision;
    const next = nextUp();
    const changed = next?.key !== objective?.key;
    objective = next;
    title.textContent = next?.title ?? "";
    detail.textContent = next?.detail ?? "";
    // Out of moves and nothing left to settle by talking: offer the night instead of a wait.
    rest.hidden = !next || (!next.rest && (session.state.ap > 0 || ["find", "outcome", "deliver"].includes(next.key)));
    if (next && (changed || announce)) {
      chip.classList.remove("fresh");
      void chip.offsetWidth; // restart the arrival animation
      chip.classList.add("fresh");
    }
  }

  /** Where the objective is: the person when they're at their place, otherwise the place itself. */
  function target(o: Objective) {
    const scenes = { move: moving, stock, cuts, cruise, wall }, own = Object.entries(scenes).find(([name]) => o.key.startsWith(name))?.[1];
    if (own) {
      const task = own.target();
      return task && { ...task, person: false };
    }
    const a = o.anchorId ? anchorById(o.anchorId) : undefined;
    const n = o.characterId ? living.sim.getNpc(o.characterId) : undefined;
    if (n && (!a || Math.hypot(n.x - a.x, n.z - a.z) < 25)) return { x: n.x, z: n.z, person: true };
    return a ? { x: a.x + Math.sin(a.facing) * 1.2, z: a.z + Math.cos(a.facing) * 1.2, person: false } : null;
  }

  // ------------------------------------------------------------ the way there
  const trail = new THREE.Group();
  trail.name = "story-trail";
  trail.visible = false;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.6); shape.lineTo(0.46, -0.1); shape.lineTo(0.46, -0.5);
  shape.lineTo(0, 0.18); shape.lineTo(-0.46, -0.5); shape.lineTo(-0.46, -0.1); shape.closePath();
  const stepGeo = new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
  const gold = new THREE.MeshBasicMaterial({ color: 0xf0c24b, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const steps = new THREE.InstancedMesh(stepGeo, gold, STEPS);
  steps.frustumCulled = false;
  steps.setColorAt(0, new THREE.Color(1, 1, 1));
  const marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.17), new THREE.MeshBasicMaterial({ color: 0xf0c24b, toneMapped: false, fog: false }));
  marker.scale.y = 1.5;
  trail.add(steps, marker);
  scene.add(trail);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const shade = new THREE.Color();
  let route: Route | null = null, routeAge = Infinity, clock = 0;

  /** `aloft`: the player is in the air (noclip.ts), so the way there is the straight line. */
  function guide(dt: number, aloft = false) {
    const o = objective;
    const at = o && target(o);
    const busy = body.contains("place-open") || body.contains("in-combat") || body.contains("off-street") || card !== null || talking();
    chip.hidden = !o || busy;
    arrow.hidden = far.hidden = !at;
    if (!o || !at || busy) { trail.visible = false; return; }
    const p = walk.api.player();
    routeAge += dt;
    const straight = Math.hypot(at.x - p.x, at.z - p.z);
    if (routeAge > 0.5) {
      routeAge = 0;
      // Close by with nothing in between, just walk over; the crossing can be the long way round.
      const clear = aloft || straight < 25 && firstWallHit(p.x, p.z, at.x, at.z, WALLS.filter((w) => Math.abs((w.x0 + w.x1) / 2 - p.x) < 60 && Math.abs((w.z0 + w.z1) / 2 - p.z) < 60)) === 1;
      route = clear ? { points: [{ x: p.x, z: p.z }, { x: at.x, z: at.z }], length: straight } : routeBetween(p, at);
    }
    const metres = route?.length ?? straight;
    far.textContent = metres < ARRIVED ? "Here" : `${Math.round(metres / 5) * 5 || 5} m`;
    clock += dt;
    trail.visible = true;
    marker.visible = straight > 2.5;
    steps.visible = !stock.quiet && !aloft;
    marker.position.set(at.x, streetHeight(at.x, at.z) + 2.75 + Math.sin(clock * 2.4) * 0.08, at.z);
    marker.rotation.y = clock * 1.4;
    const marks = route && metres > ARRIVED ? stepsAlong(route, 2.2, STEP_GAP, STEPS) : [];
    const shown = marks.filter((s) => Math.hypot(at.x - s.x, at.z - s.z) > 1.6);
    shown.forEach((s, i) => {
      steps.setMatrixAt(i, m4.compose(v.set(s.x, streetHeight(s.x, s.z) + 0.19, s.z), q.setFromAxisAngle(up, s.heading), one));
      const wave = 0.5 + 0.5 * Math.sin(clock * 4 - i * 0.7);
      steps.setColorAt(i, shade.setScalar(0.7 + 0.3 * wave));
    });
    steps.count = shown.length;
    steps.instanceMatrix.needsUpdate = true;
    if (steps.instanceColor) steps.instanceColor.needsUpdate = true;
    // The arrow points along the way, a few steps ahead, as seen from the camera.
    const ahead = (stock.quiet ? null : shown[Math.min(3, shown.length - 1)]) ?? at;
    const bearing = Math.atan2(ahead.x - p.x, ahead.z - p.z);
    arrow.style.transform = `rotate(${(walk.api.camera().yaw - bearing).toFixed(3)}rad)`;
  }

  // ------------------------------------------------------------ ending the day
  function askEndDay() {
    if (card || session.dayEndError()) return;
    const s = session.state;
    card = overlay("story-sheet", "End the day");
    const box = el("div", "box");
    const row = el("div", "row");
    row.append(
      button("Not yet", "ghost", closeCard),
      button("End the day", "go", () => { closeCard(); sleep(); }),
    );
    box.append(el("h2", "", "End the day?"),
      el("p", "", `You wake up on Day ${s.day + 1} at 6:00 AM. Living costs $${BALANCE.livingCost} come out, and the city keeps moving while you sleep.`));
    const missed = absenceWarning(s);
    if (missed) box.append(el("p", "warn", missed));
    box.append(row);
    card.append(box);
  }
  function sleep() {
    if (session.endDay()) return;
    const night = el("div", "story-night");
    night.append(el("strong", "", `Day ${session.state.day}`), el("small", "", "6:00 AM"));
    night.addEventListener("animationend", (e) => { if (e.target === night) night.remove(); });
    uiRoot().append(night);
  }

  // ------------------------------------------------------------ how it ended
  let open = chainsOpen(session.state);
  let ending: ChainsEnding | null = null;
  function showEnding(end: ChainsEnding) {
    ending = null;
    card = overlay(`story-ending ${end.tone}`, end.title);
    const box = el("div", "box");
    const art = end.tone === "lost" ? CHAIN_EVIDENCE : characterArt(session.state, "mega", end.tone === "kept" ? "confident" : "strategizing");
    if (art) box.append(picture(art, end.tone === "lost" ? "evidence" : "hero"));
    const copy = el("div", "copy");
    copy.append(el("small", "", "The Chains · Week 1"), el("h2", "", end.title));
    for (const line of end.lines) copy.append(el("p", "", line));
    const facts = el("ul");
    for (const f of end.facts) facts.append(el("li", "", f));
    copy.append(facts, el("p", "next", end.next), button("Back to the city", "go", closeCard));
    box.append(copy);
    card.append(box);
    copy.querySelector<HTMLButtonElement>(".go")!.focus({ preventScroll: true });
  }

  if (host.intro) {
    // Ready for the message and the first conversation before they're needed.
    for (const a of [CHAIN_EVIDENCE, ANGELS_TRIO, characterArt(session.state, "mega", "concerned")]) if (a) new Image().src = artURL(a.path);
    startIntro();
  }
  refresh();

  return {
    /** The city's clock stands still and the player can't walk while a story card is up. */
    paused: () => card !== null || talking(),
    get arriving() { return shot >= 0; },
    craneCamera,
    /** Jump the arrival shot to a moment (review captures and tests). */
    seek: (seconds: number) => { if (shot >= 0) shot = Math.min(SHOT, seconds); },
    askEndDay,
    objective: () => objective,
    /** Within `r` metres of who or what the story has the player going to. */
    near(r: number) {
      const at = objective && !objective.rest && target(objective), p = walk.api.player();
      return Boolean(at) && Math.hypot((at as { x: number }).x - p.x, (at as { z: number }).z - p.z) < r;
    },
    update(dt: number) {
      if (revision !== session.revision) {
        const was = open;
        open = chainsOpen(session.state);
        if (was && !open) ending = chainsEnding(session.state);
        refresh();
      }
      // The clock alone can change what's worth saying (a day running out), never more than once a minute.
      const now = Math.floor(worldTime(session.state).minuteOfDay);
      sinceAsked += dt;
      if (now !== minute || (sinceAsked > 0.25 && nextUp()?.key !== objective?.key)) { minute = now; refresh(); }
      if (sinceAsked > 0.25) sinceAsked = 0;
      if (ending && !card && !body.contains("place-open") && !body.contains("in-combat") && !body.contains("off-street")) showEnding(ending);
      else if (!card && !talking() && !ending && !body.contains("place-open") && !body.contains("in-combat") && !body.contains("off-street")) passOnWord();
      guide(dt);
    },
    /** Only the arrow and the distance to what's next, with the story itself standing still (noclip.ts). */
    point: (dt: number) => guide(dt, true),
    /** Before people are drawn: where the ones in a scene are this frame. */
    stage(dt: number) {
      const on = card || talking() ? 0 : dt;
      moving.update(on);
      for (const f of favors) f.update(on);
      neighbors.update(on);
      cruise.live(dt); // the beat doesn't wait
    },
    /** Something of its own fills the screen, so the city needn't be drawn. */
    get covering() { return cuts.covering || wall.covering; },
    /** Where a scene wants the street lit after dark. */
    get lamps() { return cruise.lamps; },
    moving, stock, cuts, cruise, wall,
    dispose() {
      moving.dispose();
      for (const f of favors) f.dispose();
      neighbors.dispose();
      closeCard();
      chip.remove();
      note?.remove();
      scene.remove(trail);
      stepGeo.dispose(); gold.dispose(); steps.dispose(); marker.geometry.dispose(); marker.material.dispose();
      body.remove("story-intro");
    },
  };
}
