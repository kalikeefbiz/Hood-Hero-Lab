// The player's workshop in the city: the door on the Westside Warehouse's alley side, the room behind it,
// and the work itself. The player walks up to things, carries crates and trays in both hands, and does
// each step by hand. Rent, goods, quality and money are all the engine's (systems/Workshop.ts); the
// campaign clock keeps running the whole time, so deliveries and the oven are real waits.
import * as THREE from "three";
import { MERCHANDISE, merchandiseIds } from "../../content/street";
import { PROCESS_STATIONS, processStations, RECIPES, WORKSHOP_BALANCE, type ProcessStation } from "../../content/workshop";
import * as shop from "../../systems/Workshop";
import type { CityAnchor } from "../anchors";
import { playerCondition } from "../playerCondition";
import { Pins } from "../pins";
import { el } from "../placePanel";
import type { PreviewSession } from "../previewSession";
import { uiRoot } from "../uiRoot";
import type { startWalk } from "../walk";
import { HandsOn, type Craft } from "./handsOn";
import { Kit, signTexture } from "./kit";
import { local, roomSolids, spotOf, SPOTS, standAt, WorkshopRoom, type Spot, type SpotId } from "./room";

/** On the warehouse's east wall, facing the alley beside the court. */
export const WORKSHOP_DOOR = { x: -31.92, z: 86.2, facing: Math.PI / 2 };
/** Just outside it, facing the street. */
export const OUTSIDE = { x: WORKSHOP_DOOR.x + 1.4, z: WORKSHOP_DOOR.z, heading: 0.15 };
/** Where a review starts: in the alley, looking at the door. */
export const APPROACH = { x: OUTSIDE.x + 0.5, z: OUTSIDE.z + 0.4, heading: Math.atan2(-0.55, -0.85) };
const REACH = 0.75;

export interface WorkshopHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  session: PreviewSession;
  walk: ReturnType<typeof startWalk>["api"];
  environment: THREE.Texture | null;
  /** Fetches the shared surface textures materials ask for (sharedTextures.ts). */
  attach: (root: THREE.Object3D) => Promise<void>;
  /** Something else has the screen (a story card, a fight, a conversation). */
  occupied: () => boolean;
  onInside: (inside: boolean) => void;
}
type Offer = { text: string; disabled?: boolean; run?: () => void };

const seconds = (ms: number) => `${Math.floor(Math.max(0, ms) / 60_000)}:${String(Math.ceil(Math.max(0, ms) / 1000) % 60).padStart(2, "0")}`;
const an = (name: string) => `${/^[aeiou]/i.test(name) ? "an" : "a"} ${name.toLowerCase()}`;
const VERB: Record<Exclude<ProcessStation, "oven">, { prompt: string; craft: Craft }> = {
  table: { prompt: "Mix it", craft: "stir" },
  lab: { prompt: "Work the batch", craft: "stir" },
  press: { prompt: "Print the shirts", craft: "stamp" },
};

export function mountWorkshop(host: WorkshopHost) {
  const { session, walk, camera, scene } = host;
  const state = () => session.state;
  let room: WorkshopRoom | null = null;
  let inside = false;
  let job: { spot: Spot; hands: HandsOn; batch: shop.WorkshopBatch } | null = null;
  let time = 0;

  // ------------------------------------------------------------ the door outside
  const door = new THREE.Group();
  {
    const k = new Kit();
    // Built facing +z, then turned to face the alley.
    k.box(1.24, 2.34, 0.08, 0x2f343b, [0, 1.17, 0.02]).box(1.02, 2.16, 0.06, 0x3f5a6b, [0, 1.1, 0.07], "metal");
    k.box(0.9, 0.025, 0.02, 0x2c424f, [0, 1.35, 0.105]).box(0.9, 0.025, 0.02, 0x2c424f, [0, 0.72, 0.105]);
    k.box(0.05, 0.2, 0.05, 0xc9ced6, [0.4, 1.05, 0.12], "metal").box(0.12, 0.16, 0.05, 0x22262c, [0.4, 1.3, 0.11], "metal");
    k.box(1.5, 0.05, 0.7, 0x767d85, [0, 2.6, 0.36], "metal", [0.16, 0, 0]).box(1.4, 0.06, 0.6, 0x8b8f92, [0, 0.03, 0.34]);
    k.box(0.2, 0.12, 0.2, 0x2b2f37, [0.95, 2.36, 0.12], "metal");
    door.add(k.build());
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.03, 0.14), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }));
    lamp.position.set(0.95, 2.29, 0.13);
    door.add(lamp);
    door.position.set(WORKSHOP_DOOR.x + 0.02, 0, WORKSHOP_DOOR.z);
    door.rotation.y = WORKSHOP_DOOR.facing;
    scene.add(door);
  }
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 0.4), new THREE.MeshStandardMaterial({ roughness: 0.7 }));
  plate.position.set(-1.12, 1.72, 0.04);
  door.add(plate);
  let plateSays = "";
  function dressDoor() {
    const says = state().workshop ? "UNIT 7-C" : "FOR RENT";
    if (says === plateSays) return;
    plateSays = says;
    plate.material.map?.dispose();
    plate.material.map = says === "FOR RENT"
      ? signTexture([{ text: "WORKSHOP", size: 40, color: "#3a1210" }, { text: "FOR RENT", size: 62, color: "#c02a20" }], 256, 132, "#f3ead2")
      : signTexture([{ text: says, size: 66, color: "#f2f1ed" }], 256, 132, "#2c333b");
    plate.material.needsUpdate = true;
  }
  const pinAnchor = { id: "workshop-door", kind: "place", label: "Workshop", locationId: null, x: WORKSHOP_DOOR.x + 0.7, z: WORKSHOP_DOOR.z, radius: 1.8, facing: WORKSHOP_DOOR.facing } as unknown as CityAnchor;
  const pins = new Pins([], { extra: [{ anchor: pinAnchor, style: "place", label: "Workshop", y: 3.3 }] });
  scene.add(pins.group);

  // ------------------------------------------------------------ prompt, goal line, sheet
  const prompt = el("button", "shop-prompt");
  prompt.id = "shop-prompt";
  prompt.type = "button";
  prompt.hidden = true;
  const goal = el("p", "shop-goal");
  goal.hidden = true;
  goal.setAttribute("aria-live", "polite");
  const toast = el("p", "shop-toast");
  toast.hidden = true;
  const sheet = el("section", "place shop");
  sheet.hidden = true;
  uiRoot().append(goal, toast, prompt, sheet);
  let toastFor = 0;
  const say = (text: string) => { toast.textContent = text; toast.hidden = false; toastFor = 3.2; };
  let offer: Offer | null = null;
  prompt.onclick = () => { if (!prompt.disabled) offer?.run?.(); };

  let page: "rent" | "supplies" | "shelf" | null = null;
  function closeSheet() {
    if (!page) return;
    page = null;
    sheet.hidden = true;
    document.body.classList.remove("place-open");
  }
  /** Run an engine command; on refusal say why. */
  function act(command: Parameters<PreviewSession["workshop"]>[0], then?: string | (() => void)) {
    const error = session.workshop(command);
    if (error) say(error);
    else if (typeof then === "string") say(then);
    else then?.();
    if (page) drawSheet();
    return !error;
  }
  function row(label: string, detail: string, cost: string, error: string | null, run: () => void) {
    const b = el("button", "act");
    b.type = "button";
    b.disabled = error !== null;
    const text = el("span");
    text.append(label, ...(detail ? [el("br"), el("em", "", detail)] : []));
    b.append(text, el("span", "cost", cost));
    if (error) b.append(el("span", "why", error));
    b.onclick = run;
    return b;
  }
  function openSheet(which: NonNullable<typeof page>) {
    page = which;
    sheet.hidden = false;
    document.body.classList.add("place-open");
    drawSheet();
    sheet.scrollTop = 0;
  }
  function drawSheet() {
    const s = state(), p = s.characters[s.playerId], money = `$${p.wallet.clean + p.wallet.illicit} on you`;
    const head = (title: string, small: string) => {
      const h = el("header"), titles = el("div", "titles"), close = el("button", "close", "✕");
      close.type = "button";
      close.setAttribute("aria-label", "Close");
      close.onclick = closeSheet;
      titles.append(el("h2", "", title), el("small", "", small));
      h.append(titles, close);
      return h;
    };
    if (page === "rent") {
      sheet.replaceChildren(
        head("Workshop for rent", money),
        el("p", "", `Back room of the warehouse. $${WORKSHOP_BALANCE.rent} up front, then the same every ${WORKSHOP_BALANCE.rentPeriodDays} days.`),
        el("p", "dim", "Comes with a mixing table, a packing bench and a shelf. Miss the rent and you lose what’s inside."),
      );
      const actions = el("div", "actions");
      actions.append(row("Rent it", "First week’s rent", `$${WORKSHOP_BALANCE.rent}`, shop.rentWorkshopError(s), () => { act(shop.rentWorkshop, () => { closeSheet(); enter(); }); }));
      sheet.append(actions);
      return;
    }
    const w = s.workshop;
    if (!w) return closeSheet();
    if (page === "supplies") {
      const due = w.rent.overdueSince !== null ? "Rent is late" : `Rent due day ${w.rent.dueDay}`;
      const order = el("div", "actions"), gear = el("div", "actions");
      for (const id of merchandiseIds) {
        const { units, cost } = shop.crateQuote(s, id), r = RECIPES[id];
        order.append(row(r.raw, `Makes ${units} ${MERCHANDISE[id].name}. ${r.source}.`, `$${cost}`, shop.orderError(s, id), () => act((x) => shop.orderCrate(x, id), "On the way. Watch the roll-up door.")));
      }
      for (const id of processStations) {
        const next = shop.stationOffer(s, id), owned = w.stations[id];
        if (!next) continue;
        gear.append(row(`${owned ? `${next.label} ` : ""}${owned ? PROCESS_STATIONS[id].name.toLowerCase() : PROCESS_STATIONS[id].name}`, owned ? "Faster, with a better finish." : `For ${merchandiseIds.filter((m) => RECIPES[m].steps.includes(id)).map((m) => MERCHANDISE[m].name).join(" and ")}.`, `$${next.price}`, shop.buyStationError(s, id), () => act((x) => shop.buyStation(x, id), `${PROCESS_STATIONS[id].name} is in.`)));
      }
      sheet.replaceChildren(head("Supplies", `${money} · ${due}`), el("span", "lbl", "Order a crate"), order, ...(gear.children.length ? [el("span", "lbl gap", "Equipment"), gear] : []));
      return;
    }
    const take = el("div", "actions");
    for (const x of w.shelf) {
      const fits = Math.min(x.units, shop.takeLimit(s, x.id));
      take.append(row(`${fits > 0 && fits < x.units ? `Take ${fits} of ${x.units}` : `Take ${x.units}`} ${MERCHANDISE[x.product].name}`, `${shop.qualityWord(x.quality)} quality`, "", fits ? null : "Your pockets are full.", () => act((n) => shop.takeFromShelf(n, x.id, fits), `${fits} ${MERCHANDISE[x.product].name} on you. Sell it wherever you trap.`)));
    }
    sheet.replaceChildren(head("Shelf", `${shop.shelfUnits(s)} packed`), take);
    if (!w.shelf.length) closeSheet();
  }

  // ------------------------------------------------------------ in and out
  function enter() {
    if (inside || !state().workshop) return;
    room ??= new WorkshopRoom(host.environment, host.attach);
    inside = true;
    // Whatever was in the player's hands when they last left is still in them.
    const at = standAt(spotOf("door"), 0.6);
    walk.indoors({ scene: room.scene, solids: roomSolids(state().workshop!) }, { ...at, heading: spotOf("door").facing });
    document.body.classList.add("indoors");
    host.onInside(true);
    shown = "";
    sync();
  }
  function leave() {
    if (!inside) return;
    stopWork();
    closeSheet();
    inside = false;
    toast.hidden = true;
    walk.carry(null);
    walk.indoors(null, OUTSIDE);
    goal.hidden = true;
    document.body.classList.remove("indoors");
    host.onInside(false);
  }

  /** Match the room to the engine: stations, goods, and what's in the player's hands. */
  let shown = "";
  function sync() {
    const w = state().workshop;
    if (!room || !w) return;
    room.furnish(w);
    walk.resolid(roomSolids(w));
    const waiting = new Set(w.batches.filter((b) => b.place === "mat" && !shop.arrived(state(), b)).map((b) => b.id));
    const held = room.stockUp(w, waiting), key = held ? `${held.id}:${held.scores.length}` : "";
    if (!job && key !== shown) {
      shown = key;
      walk.carry(held ? room.boxOf(held) : null, held ? room.heldMesh(held) : undefined);
    }
  }

  // ------------------------------------------------------------ hands-on work
  function startWork(spot: Spot) {
    const s = state(), b = shop.batchAt(s, spot.id as shop.BatchPlace);
    if (!b || job) return;
    const packing = spot.id === "bench", at = spot.id as Exclude<ProcessStation, "oven">;
    const craft = packing ? "seal" : VERB[at].craft;
    prompt.hidden = true;
    walk.stepTo(standAt(spot, 0.36));
    const hands = new HandsOn({
      craft,
      title: packing ? `Packing ${MERCHANDISE[b.product].name}` : PROCESS_STATIONS[at].name,
      count: packing ? b.units : Math.min(8, b.units),
      pace: shop.workPace(s, packing ? "bench" : at),
      rank: shop.productionRank(s),
      onLeave: stopWork,
      onDone: (how, spilled) => {
        stopWork();
        if (!packing) { act((x) => shop.workBatch(x, at, how), how > 0.85 ? "That came out clean." : how > 0.55 ? "That’ll do." : "Rough batch."); return; }
        act((x) => shop.packBatch(x, spilled), () => {
          const p = state().workshop!.shelf.at(-1)!;
          say(`${p.units} ${MERCHANDISE[p.product].name} on the shelf. ${shop.qualityWord(p.quality)} quality.${spilled ? " Some got ruined." : ""}`);
        });
      },
    });
    job = { spot, hands, batch: b };
    document.body.classList.add("working");
  }
  function stopWork() {
    if (!job) return;
    rest(job.spot);
    room?.showWork(null);
    job.hands.dispose();
    job = null;
    walk.carry(null);
    shown = "";
    document.body.classList.remove("working");
  }
  const home = new Map<THREE.Object3D, { p: THREE.Vector3; r: THREE.Euler }>();
  const partOf = (s: Spot) => {
    const o = room?.moving.get(s.id);
    if (o && !home.has(o)) home.set(o, { p: o.position.clone(), r: o.rotation.clone() });
    return o;
  };
  function rest(s: Spot) {
    const o = partOf(s), h = o && home.get(o);
    if (o && h) { o.position.copy(h.p); o.rotation.copy(h.r); }
  }
  /** The tool moves with the work, and the hands with the tool. */
  function animateWork() {
    if (!job) return;
    room!.showWork({ spot: job.spot, batch: job.batch, made: job.hands.finished });
    const { spot, hands } = job, o = partOf(spot), h = o && home.get(o), m = hands.motion;
    if (o && h) {
      if (hands.craft === "stir") {
        stirring += 0.03 + m * 0.2;
        o.position.set(h.p.x + Math.cos(stirring) * 0.06, h.p.y, h.p.z + Math.sin(stirring) * 0.06);
      } else if (hands.craft === "stamp") o.rotation.x = h.r.x * (1 - m);
      else o.position.y = h.p.y - m * 0.1;
    }
    const reach = hands.craft === "stir" ? 0.2 + Math.sin(stirring) * 0.05 : 0.3 - m * 0.08;
    walk.carry({ w: reach, h: 0.06, d: 0.24 });
  }
  let stirring = 0;
  const eye = new THREE.Vector3(), look = new THREE.Vector3(), from = new THREE.Vector3(), aim = new THREE.Quaternion();
  let close = 0, closeSpot: Spot | null = null;
  /** Step the camera in over the work, and back out after. Runs after the follow camera. */
  function frameWork(dt: number) {
    if (job) closeSpot = job.spot;
    close = THREE.MathUtils.clamp(close + (job ? dt : -dt) / 0.45, 0, 1);
    if (!close || !closeSpot || !inside) return;
    const t = close * close * (3 - 2 * close), tall = camera.aspect < 1;
    from.copy(camera.position);
    aim.copy(camera.quaternion);
    // The card covers the bottom of the screen, so the work sits in the upper part.
    camera.position.copy(local(closeSpot, 1.05, 2.1, 1.35, eye));
    camera.lookAt(local(closeSpot, 0.22, tall ? 0.45 : 0.75, 0, look));
    camera.quaternion.slerpQuaternions(aim, camera.quaternion.clone(), t);
    camera.position.lerpVectors(from, eye, t);
  }

  // ------------------------------------------------------------ what the player can do right here
  function offerAt(spot: Spot): Offer | null {
    const s = state(), w = s.workshop!, held = shop.inHands(s);
    const place = spot.id as Exclude<shop.BatchPlace, "hands">;
    if (spot.id === "door") return held ? { text: "Set that down before you go", disabled: true } : { text: "Go outside", run: leave };
    if (spot.id === "board") return { text: "Order supplies", run: () => openSheet("supplies") };
    if (spot.id === "shelf") return w.shelf.length ? (held ? null : { text: `Take packs · ${shop.shelfUnits(s)} ready`, run: () => openSheet("shelf") }) : { text: "Packed goods end up here", disabled: true };
    if (spot.id === "mat") {
      if (held) return { text: "Set it down", run: () => act((x) => shop.putDown(x, "mat")) };
      const here = w.batches.filter((b) => b.place === "mat"), ready = here.find((b) => shop.arrived(s, b));
      if (ready) return { text: `Pick up · ${shop.batchName(ready)}`, run: () => act((x) => shop.pickUp(x, ready.id)) };
      return here.length ? { text: `Crate arriving · ${seconds(Math.min(...here.map((b) => b.readyAt!)) - shop.workshopNow(s))}`, disabled: true } : { text: "Deliveries land here", disabled: true };
    }
    const station = spot.id as ProcessStation;
    if (spot.id !== "bench" && !w.stations[station]) return { text: `Get ${an(PROCESS_STATIONS[station].name)}`, run: () => openSheet("supplies") };
    const on = shop.batchAt(s, place);
    if (held) {
      const error = shop.putDownError(s, place);
      if (error) return { text: error, disabled: true };
      const where = spot.id === "oven" ? "Put it in the oven" : `Set it on the ${spot.id === "bench" ? "packing bench" : PROCESS_STATIONS[station].name.toLowerCase()}`;
      return { text: where, run: () => { if (act((x) => shop.putDown(x, place)) && spot.id !== "oven") startWork(spot); } };
    }
    if (!on) return { text: spot.id === "bench" ? "Packing bench" : PROCESS_STATIONS[station].name, disabled: true };
    if (spot.id === "oven") {
      const bake = shop.bakeState(s, on);
      return bake.done
        ? { text: bake.score < 1 ? "Get it out, it’s burning" : "Take it out", run: () => act((x) => shop.pickUp(x, on.id)) }
        : { text: `Baking · ${seconds(on.readyAt! - shop.workshopNow(s))}`, disabled: true };
    }
    if (spot.id === "bench") { const error = shop.packError(s); return error ? { text: error, disabled: true } : { text: "Pack it up", run: () => startWork(spot) }; }
    return shop.nextStop(on) === station
      ? { text: VERB[station as keyof typeof VERB].prompt, run: () => startWork(spot) }
      : { text: `Pick up · ${shop.batchName(on)}`, run: () => act((x) => shop.pickUp(x, on.id)) };
  }
  /** The spot the player is at and facing most, or null. */
  function spotHere(): Spot | null {
    const p = walk.player();
    let best: Spot | null = null, bestD = Infinity;
    for (const s of SPOTS) {
      const dx = p.x - s.x, dz = p.z - s.z, c = Math.cos(s.facing), n = Math.sin(s.facing);
      const along = Math.abs(dx * c - dz * n), out = dx * n + dz * c;
      const d = Math.hypot(Math.max(0, along - s.w / 2), Math.max(0, out - s.d / 2));
      if (out < -s.d / 2 - 0.1 || d > REACH) continue;
      const turn = Math.cos(p.heading - Math.atan2(-dx, -dz));
      if (d - turn * 0.2 < bestD) { best = s; bestD = d - turn * 0.2; }
    }
    return best;
  }
  /** One line on what comes next, so a first batch never stalls. */
  function nextLine(): string {
    const s = state(), w = s.workshop!, held = shop.inHands(s);
    if (held) { const n = shop.nextStop(held); return n === "bench" ? "Carry it to the packing bench" : `Carry it to the ${PROCESS_STATIONS[n].name.toLowerCase()}`; }
    const oven = shop.batchAt(s, "oven");
    if (oven && shop.arrived(s, oven)) return "The oven’s done. Get it out";
    const bench = shop.batchAt(s, "bench");
    if (bench) return "Pack what’s on the bench";
    for (const id of processStations) {
      const b = id === "oven" ? null : shop.batchAt(s, id);
      if (b) return shop.nextStop(b) === id ? `Work the batch at the ${PROCESS_STATIONS[id].name.toLowerCase()}` : `Pick up the tray from the ${PROCESS_STATIONS[id].name.toLowerCase()}`;
    }
    const mat = w.batches.filter((b) => b.place === "mat");
    if (mat.some((b) => shop.arrived(s, b))) return "Grab the crate by the roll-up door";
    if (oven) return `In the oven · ${seconds(oven.readyAt! - shop.workshopNow(s))}`;
    if (mat.length) return `Crate arriving · ${seconds(Math.min(...mat.map((b) => b.readyAt!)) - shop.workshopNow(s))}`;
    return w.shelf.length ? "Take your packs off the shelf, or order more" : "Order a crate at the supply board";
  }

  function update(dt: number) {
    time += dt;
    if (toastFor > 0 && (toastFor -= dt) <= 0) toast.hidden = true;
    dressDoor();
    const s = state();
    // Arrested, admitted, dead or locked out: the player isn't in here any more.
    if (inside && (!s.workshop || playerCondition(s) !== null)) { const evicted = !s.workshop; leave(); if (evicted) say("The landlord changed the locks."); }
    if (!inside) {
      const p = walk.player();
      pins.update(camera, walkFocus.set(p.x, 0, p.z), innerHeight);
      const near = Math.hypot(p.x - (WORKSHOP_DOOR.x + 0.6), p.z - WORKSHOP_DOOR.z) < 1.5 && playerCondition(s) === null;
      if (!near && page) closeSheet();
      offer = near && !page && !walk.player().carrying && !host.occupied() ? (s.workshop ? { text: "Go in · Your workshop", run: enter } : { text: "Workshop · for rent", run: () => openSheet("rent") }) : null;
    } else {
      sync();
      const oven = shop.batchAt(s, "oven");
      room!.hideNearWall(camera.position);
      room!.showOven(oven?.readyAt !== undefined ? shop.bakeState(s, oven) : null, time);
      const at = job || page ? null : spotHere();
      offer = at ? offerAt(at) : null;
      if (job) { animateWork(); if (!host.occupied()) job.hands.update(dt); }
      const line = nextLine();
      if (goal.textContent !== line) goal.textContent = line;
      goal.hidden = Boolean(job || page);
    }
    prompt.hidden = !offer;
    if (offer && prompt.textContent !== offer.text) prompt.textContent = offer.text;
    prompt.disabled = Boolean(offer?.disabled);
  }
  const walkFocus = new THREE.Vector3();

  return {
    update,
    /** After the follow camera: the close view while working. */
    frameCamera: frameWork,
    /** Stand still: hands are busy, or a sheet is up. */
    holding: () => job !== null || (inside && page !== null),
    get inside() { return inside; },
    /** The scene to draw instead of the city, or null outside. */
    get scene() { return inside ? room!.scene : null; },
    enter,
    leave,
    /** For the browser tests: walk up to a spot, and the running job's gauge. */
    standAt: (id: SpotId) => { if (inside && session.mode === "sandbox") walk.stepTo(standAt(spotOf(id))); },
    get gauge() { return job?.hands.gauge ?? null; },
    dispose() {
      if (inside) leave();
      room?.dispose();
      for (const e of [prompt, goal, toast, sheet]) e.remove();
    },
  };
}
export type WorkshopView = ReturnType<typeof mountWorkshop>;
