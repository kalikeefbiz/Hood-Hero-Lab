// Walk mode: the protagonist on the five streets, driven by the touch stick (or WASD),
// colliding with the map, followed by the camera. Walking up to a door offers the place (the same
// engine-backed card as the developer selector, after the engine's normal arrival there). Walking
// up to a person, standing or mid-walk, offers whatever gameplay says you can do with them
// (Greet, Talk, Talk business, Continue conversation) through the street-conversation API.
import { booking, cells, inCentral } from "./interiors/central";
import { precinct } from "../sim/precinctRoute";
import { streetHeight } from "./centralMap";
import { uiRoot } from "./uiRoot";
import { playerCondition } from "./playerCondition";
import * as THREE from "three";
import type { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { WALLS, PLAYER_START, type Rect } from "./cityMap";
import { edgeBlocked } from "./navMap";
import { anchorById, atCounter, isInteractive, type CityAnchor } from "./anchors";
import { interiorAt } from "./interiors/registry";
import { PlayerController, type CarriedBox } from "./player/controller";
import { localWalls } from "./wallIndex";
import { CLIMB, CRUISE, HIGHEST, HOVER, LOWEST, SPRINT, nearestStand, stickSpeed } from "./noclip";
import { MAP_SOLIDS, blocked as solidAt, firstWallHit, type Circle, type Solids } from "./player/collision";
import { AstraAvatar, astraMC } from "./player/astraAvatar";
import { flagOf } from "../systems/StreetName";
import { bandana } from "./player/bandana";
import { Avatar, PROTAGONIST_MALE_HEADS, protagonistMale, protagonistMC, protagonistMCDec5, bodyMaleV1, libraryBody, type AvatarSpec, type ProtagonistHead } from "./player/avatar";
import { WARDROBE_CATALOG, wardrobeOf } from "../systems/Wardrobe";
import { FollowCamera, letGoOf } from "./player/followCamera";
import { heldKeys } from "./heldKeys";
import type { startPreview } from "./preview";
import type { startLiving } from "./living";
import type { Doing } from "./player/streetGesture";
import { PersonPanel } from "./personPanel";
import { homePromptText } from "./placePanel";
import { startCombatHost } from "./combat";
import type { createStreetSound } from "./sound/street";

type PreviewApi = ReturnType<typeof startPreview>["api"];

/** Something the player is doing by hand (story/moving.ts), which takes over the buttons while it lasts. */
export interface WalkTask {
  /** What the main button does: this, "nothing" at all, or null to leave it to the city. */
  prompt(): { text: string; act: () => void } | "nothing" | null;
  /** With both hands full, what the jump and crouch buttons do instead. */
  hands(): { jump: { text: string; act: () => void }; crouch: { text: string; act: () => void } } | null;
  /** Only when nothing else you are in the middle of wants the button. */
  last?: boolean;
}

export interface WalkHost {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  loader: GLTFLoader;
  url: (p: string) => string;
  preview: PreviewApi;
  living: ReturnType<typeof startLiving>;
  sound: ReturnType<typeof createStreetSound>;
  avatar?: AvatarSpec;
  /** Where the player stands when the city opens (defaults to the map's player start). */
  start?: { x: number; z: number; heading: number; pitch?: number };
  /** Extra solid things for this session only (movesReview.ts). */
  solids?: readonly Rect[];
  /** Ends this walk's window listeners when the city closes. */
  signal?: AbortSignal;
}

export function startWalk(host: WalkHost) {
  const { scene, camera, canvas, preview, living } = host;
  // NPCs are solid where the simulation has them this frame, so you walk around people.
  const npcBodies: Circle[] = [];
  const solids = { ...MAP_SOLIDS, rects: host.solids ? [...MAP_SOLIDS.rects, ...host.solids] : MAP_SOLIDS.rects, circles: npcBodies };
  // NPC arrival comes from the live simulation (below), not static spots.
  const start = host.start ?? { x: PLAYER_START.x, z: PLAYER_START.z, heading: PLAYER_START.rotY };
  const player = new PlayerController({
    x: start.x, z: start.z, heading: start.heading, solids,
    arrivalKinds: ["place", "home", "storefront"],
  });
  // The player is the MC (protagonistMC), the likeness MC on the canonical skeleton, in his outfit.
  // His garments are separate meshes (dressMC wears all of them); wiring gameplay's wardrobe state to
  // them is still open (docs/questions/MC_OUTFIT_SYSTEM.md). ?avatar=mc-dec5 shows the 5 December MC.
  // ?avatar=round5 brings back the Round 5 modular prototype for comparison: dressed from the
  // wardrobe, with ?face=face-02 … face-05 for its other heads. Nothing is saved either way.
  const q = new URLSearchParams(location.search);
  const face = q.get("face") ?? "";
  const head = (PROTAGONIST_MALE_HEADS as readonly string[]).includes(face) ? (face as ProtagonistHead) : undefined;
  // ?avatar=body-v1: the untextured foundation body, to judge its scale against the city and cast.
  // ?avatar=body-male-adult-lean (any library body, see LIBRARY_BODIES): the same, on the shared clips.
  // Default (owner 2026-12-18): the MC on Astra's body (BHLab Motion Lab III, its own skeleton and live
  // motion), which replaces the canonical-skeleton MC. ?avatar=mc-canonical shows that one for comparison.
  const choice = q.get("avatar");
  const spec = host.avatar ?? (choice === "round5" ? protagonistMale(head, WARDROBE_CATALOG)
    : choice === "body-v1" ? bodyMaleV1()
    : choice === "mc-dec5" ? protagonistMCDec5()
    : choice === "mc-canonical" ? protagonistMC()
    : libraryBody((choice ?? "").replace(/^body-/, "")));
  const astra = spec ? null : astraMC();
  const avatar: Avatar | AstraAvatar = spec ? new Avatar(spec, host.loader, host.url) : new AstraAvatar(astra!, host.loader, host.url);
  let worn = "";
  const dress = () => {
    const outfit = wardrobeOf(preview.session.state).equipped;
    const key = JSON.stringify(outfit);
    if (key !== worn) { worn = key; void avatar.dress(outfit); }
  };
  // The bandana in the back pocket, until somebody on the block has something to say about it (story/street.ts).
  let rag: ReturnType<typeof bandana> | null = null;
  const flag = () => { if (avatar instanceof AstraAvatar) avatar.pocket(flagOf(preview.session.state) === "worn" ? (rag ??= bandana()) : null); };
  flag();
  preview.session.onChange(flag);
  dress();
  preview.session.onChange(dress);
  scene.add(avatar.root);
  const cam = new FollowCamera(camera, canvas, start.heading);
  if (host.start?.pitch !== undefined) cam.pitch = host.start.pitch;
  const focus = new THREE.Vector3();
  preview.setFocus(() => focus.set(player.x, 0, player.z));

  // ------------------------------------------------------------ input: touch stick + keys
  const pad = document.querySelector<HTMLElement>("#pad")!;
  const knob = pad.querySelector<HTMLElement>(".knob")!;
  const stick = { x: 0, y: 0 };
  let padId: number | null = null;
  function padMove(e: PointerEvent) {
    const r = pad.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
    const max = r.width / 2;
    const len = Math.min(max, Math.hypot(dx, dy));
    const a = Math.atan2(dy, dx);
    knob.style.transform = `translate(${Math.cos(a) * len}px, ${Math.sin(a) * len}px)`;
    // Screen up is forward.
    stick.x = (Math.cos(a) * len) / max;
    stick.y = -(Math.sin(a) * len) / max;
    pad.classList.toggle("run", len / max >= player.runAt);
  }
  pad.addEventListener("pointerdown", (e) => { padId = e.pointerId; pad.setPointerCapture(e.pointerId); padMove(e); e.stopPropagation(); e.preventDefault(); });
  pad.addEventListener("pointermove", (e) => { if (e.pointerId === padId) { if (letGoOf(e)) padEnd(e); else padMove(e); } });
  const padEnd = (e: { pointerId: number | null }) => {
    if (e.pointerId !== padId) return;
    padId = null; stick.x = stick.y = 0; knob.style.transform = ""; pad.classList.remove("run");
  };
  pad.addEventListener("pointerup", padEnd);
  pad.addEventListener("pointercancel", padEnd);
  pad.addEventListener("lostpointercapture", padEnd);
  addEventListener("blur", () => padEnd({ pointerId: padId }), { signal: host.signal });
  const signal = host.signal;
  const keys = heldKeys(signal);
  // A right-click menu over the city would take the keyboard and the mouse with it.
  canvas.addEventListener("contextmenu", (e) => e.preventDefault(), { signal });
  if (q.has("dev")) {
    // Developer preview of the avatar's actions (presentation only; nothing happens in the game):
    // 8 one-hand draw, 9 two-hand draw (both hold the aim), 0 holster (two-handed after 9).
    let lastDraw = "drawOneHand";
    addEventListener("keydown", (e) => {
      if (e.repeat) return;
      if (e.key === "8" || e.key === "9") {
        lastDraw = e.key === "8" ? "drawOneHand" : "drawTwoHand";
        avatar.perform(lastDraw, true);
      }
      else if (e.key === "0") avatar.perform(lastDraw === "drawTwoHand" ? "holsterTwoHand" : "holster");
    }, { signal });
  }

  let combatRef: ReturnType<typeof startCombatHost> | null = null;

  // ------------------------------------------------------------ jump and crouch
  // The jump button says what it would do here (Vault, Climb or Jump); crouch says Cover beside
  // something low enough to hide behind. Only the Astra body has these moves.
  const moveKeys = document.createElement("div");
  moveKeys.id = "moves";
  moveKeys.hidden = !(avatar instanceof AstraAvatar);
  const moveButton = (id: string, act: () => void) => {
    const b = document.createElement("button");
    b.id = id;
    b.type = "button";
    b.addEventListener("pointerdown", (e) => { e.preventDefault(); e.stopPropagation(); act(); });
    // Keyboard and assistive taps arrive as a click with no pointer behind it.
    b.addEventListener("click", (e) => { if (e.detail === 0) act(); });
    moveKeys.append(b);
    return b;
  };
  /** Held, admitted or dead: off the street (see conditionRev below). */
  let offStreet = false, inCustody = false, intakeUntil = 0;
  /** A story card is up: stand still and offer nothing until it's closed. */
  let held = false, riding = false;
  /** Inside a room of its own (the workshop): the street's doors and people are out of reach. */
  let indoors = false;
  /** Jobs that have hold of the buttons, by name. The first with something to say has them. */
  const tasks = new Map<string, WalkTask>();
  const firstOf = <T,>(ask: (t: WalkTask) => T | null) => { for (const last of [false, true]) for (const t of tasks.values()) { if (!!t.last !== last) continue; const a = ask(t); if (a) return a; } return null; };
  /** Solid things that are only here for now, by who put them there. */
  const obstacles = new Map<string, readonly Rect[]>();
  /** What the two buttons do with a box in the player's hands, when nothing else has hold of them. */
  const busyHands = () => (player.carrying && !indoors && !held && !offStreet && !combatRef?.isPlayerMovementBlocked() ? firstOf((t) => t.hands()) : null);
  const canMove = () => !moveKeys.hidden && !indoors && !player.carrying && !held && !offStreet && !combatRef?.isPlayerMovementBlocked();
  const crouchBtn = moveButton("crouch", () => crouchPress());
  const jumpBtn = moveButton("jump", () => jumpPress());
  function jumpPress() { const h = busyHands(); if (h) h.jump.act(); else if (canMove()) player.jump(); }
  function crouchPress() { const h = busyHands(); if (h) h.crouch.act(); else if (canMove()) player.crouch(); }
  uiRoot().append(moveKeys);
  addEventListener("keydown", (e) => {
    if (e.repeat || (e.target as HTMLElement | null)?.closest?.("input, textarea, select, button, [contenteditable]")) return;
    if (e.key === " ") { e.preventDefault(); jumpPress(); }
    else if (e.key.toLowerCase() === "c") crouchPress();
  }, { signal });
  const label = (b: HTMLButtonElement, text: string, on: boolean) => {
    if (b.textContent !== text) b.textContent = text;
    b.classList.toggle("on", on);
  };
  function labelMoves() {
    const hands = busyHands();
    moveKeys.classList.toggle("off", !hands && !canMove());
    if (hands) { label(jumpBtn, hands.jump.text, true); label(crouchBtn, hands.crouch.text, false); return; }
    const over = player.crossing();
    label(jumpBtn, over ? (over.kind === "vault" ? "Vault" : "Climb") : "Jump", Boolean(over));
    label(crouchBtn, player.crouched ? "Stand" : player.coverHere() ? "Cover" : "Crouch", player.crouched);
  }

  // ------------------------------------------------------------ the "use it" prompt
  const prompt = document.createElement("button");
  prompt.id = "prompt";
  prompt.type = "button";
  prompt.hidden = true;
  uiRoot().append(prompt);
  // A second prompt for the door when someone is also within talking range (Mr. Lewis by his own
  // door, a crowd on the stoop): you can always go in, as well as talk.
  const doorPrompt = document.createElement("button");
  doorPrompt.id = "prompt-door";
  doorPrompt.type = "button";
  doorPrompt.hidden = true;
  uiRoot().append(doorPrompt);
  let offered: CityAnchor | null = null;
  let offerKey = "";
  let offeredPerson: string | null = null;
  let personPress: { id: string; text: string; input: number | string; act?: () => void } | null = null;
  /** Somebody on the street who isn't in the story, and what the button does about them (story/street.ts). */
  let strangerOffer: (() => { text: string; act: () => void; /** Ahead of anybody else standing there. */ first?: boolean; /** Across the street, not within reach. */ afar?: boolean } | null) | null = null;
  let strangerAct: (() => void) | null = null;
  const nameOf = (a: CityAnchor) => a.label.split(" · ").pop()!;
  /** How close counts as "talking distance" (a bit more than the offer radius, so a card stays open). */
  const TALK_RADIUS = 1.9, KEEP_RADIUS = 3.2;

  // Conversations. Physical range is ours; who is there comes from the simulation; what you can
  // do with them comes from gameplay, asked with a fresh observation every time.
  const people = new PersonPanel({
    session: preview.session,
    sim: living.sim,
    player: () => ({ x: player.x, z: player.z }),
    observe: (id) => {
      const near = living.peopleNear(player.x, player.z, KEEP_RADIUS);
      const who = near.find((p) => p.characterId === id);
      if (!who) return null;
      return preview.session.observe(near.map((p) => p.characterId), who.destinationId, id);
    },
    onClose: () => { offerKey = ""; },
    combat: {
      buildFrame: () => combatRef!.buildFrame(),
      offensiveErrorFor: (id) => combatRef!.offensiveErrorFor(id),
      startOffensive: (id) => combatRef!.startOffensiveEncounter(id),
    },
  });
  preview.onPanelOpen(() => {
    personPress = null;
    people.hide();
  });

  const combat = (combatRef = startCombatHost({
    scene,
    camera,
    session: preview.session,
    living,
    player,
    avatar,
    onShot: host.sound.shot,
    onClosePanels: () => {
      people.hide();
      if (preview.panel.open) preview.panel.hide();
    },
  }));

  /** The prompt gameplay prefers for someone right next to you, refreshed a few times a second. */
  let personCache: { id: string; at: number; text: string; disabled: boolean; engage?: boolean } | null = null;
  function talkTo(id: string, destinationId: string | null, nearbyIds: string[]) {
    return preview.session.talk(preview.session.observe(nearbyIds, destinationId, id), id);
  }
  /** The mapped place someone is standing at with you, when the engine still has you elsewhere. */
  function sharedPlace(destinationId: string | null) {
    const place = destinationId ? anchorById(destinationId) : undefined;
    return place && isInteractive(place) && (within(place, 6) || interiorAt(player.x, player.z)?.locationId === place.locationId) && preview.session.placeId !== place.locationId ? place : null;
  }
  function personOffer(p: ReturnType<typeof living.peopleNear>[number], engageOnly = false) {
    const now = performance.now();
    if (personCache && personCache.id === p.characterId && now - personCache.at < 400 && Boolean(personCache.engage) === engageOnly) return personCache;
    if (engageOnly) {
      const err = combat.offensiveErrorFor(p.characterId);
      const name = preview.session.state.characters[p.characterId]?.name ?? p.displayName;
      personCache = err === null
        ? { id: p.characterId, at: now, text: `Engage · ${name} (1 AP)`, disabled: false, engage: true }
        : { id: p.characterId, at: now, text: "", disabled: true, engage: true };
      return personCache;
    }
    const view = talkTo(p.characterId, p.destinationId, living.peopleNear(player.x, player.z, KEEP_RADIUS).map((x) => x.characterId));
    const pref = view.prompts.find((x) => x.kind === view.preferredPrompt);
    // The street name on their tag (Mega goes by Cuzzo).
    const name = p.displayName;
    // What they have to say belongs to the place you both stand at, and the engine hasn't seen you
    // arrive there yet. Pressing Talk does that first (Cuzzo's request at Southside Towers).
    if (!pref && sharedPlace(p.destinationId) && !preview.session.blocker()) {
      personCache = { id: p.characterId, at: now, text: `Talk · ${name}`, disabled: false };
      return personCache;
    }
    if (!pref && combat.offensiveErrorFor(p.characterId) === null) {
      personCache = { id: p.characterId, at: now, text: `Engage · ${name} (1 AP)`, disabled: false, engage: true };
      return personCache;
    }
    personCache = pref
      ? { id: p.characterId, at: now, text: `${pref.label} · ${name}`, disabled: false }
      : { id: p.characterId, at: now, text: preview.session.state.ap > 0 ? `${name} · ${view.error ?? "busy"}` : `${name} · you’re done for today`, disabled: true };
    return personCache;
  }

  /**
   * A house's door prompt from gameplay's property view (your home, for sale or rent, a bando you
   * may enter), otherwise "look". Re-asked only when the game state changes.
   */
  let homeCache: { key: string; text: string } | null = null;
  function homeDoorText(pick: CityAnchor) {
    const key = `${pick.id}|${preview.session.revision}`;
    if (homeCache?.key === key) return homeCache.text;
    const text = homePromptText(preview.session.query(pick).property, nameOf(pick));
    homeCache = { key, text };
    return text;
  }

  let engagePerson: string | null = null;
  let taskAct: (() => void) | null = null;
  function offer() {
    // Mid-fight or incapacitated: hide ordinary prompts and close panels.
    if (combat.active || combat.isPlayerMovementBlocked()) {
      if (offerKey !== "combat") {
        offerKey = "combat";
        offered = null;
        offeredPerson = null;
        engagePerson = null;
        prompt.hidden = true;
        doorPrompt.hidden = true;
      }
      return;
    }
    // The job in hand comes before anyone or any door nearby.
    const doing = people.open ? null : firstOf((t) => t.prompt());
    taskAct = doing && doing !== "nothing" ? doing.act : null;
    if (doing) {
      const text = doing === "nothing" ? "" : doing.text;
      if (offerKey === `task|${text}`) return;
      offerKey = `task|${text}`;
      offered = null; offeredPerson = null; engagePerson = null;
      prompt.hidden = !text; prompt.disabled = false; prompt.textContent = text;
      prompt.classList.remove("engage");
      delete prompt.dataset.anchor; delete prompt.dataset.person; delete prompt.dataset.engage;
      doorPrompt.hidden = true;
      return;
    }
    // A person (someone the simulation has right next to you, standing or walking past) and/or a
    // door. With both, the person takes the main prompt and the door gets its own button.
    const press = personPress;
    // Unless it is somebody the player isn't done with: they come before anybody else standing there, but never before
    // who the story sent the player to, and from a way off not before anybody the player walked up to.
    const other = people.open || press ? null : strangerOffer?.() ?? null, named = people.open || press ? null : living.peopleNear(player.x, player.z, TALK_RADIUS)[0] ?? null;
    const first = other?.first && !(named && (other.afar || living.sentTo(named.characterId))) ? other : null;
    const person = first ? null : named;
    // Also check within 12 m for an eligible hostile target to offer direct offensive engagement.
    const hostileNear = !press && !first && !person && !people.open
      ? living.peopleNear(player.x, player.z, 12).find((p) => {
          const st = preview.session.state;
          return st.danger.conflicts.some(
            (c) => c.lethal && c.state !== "settled" && c.participants.includes(st.playerId) && c.participants.includes(p.characterId),
          );
        }) ?? null
      : null;
    const near = player.nearby;
    const found = people.open ? null : near.find(isInteractive) ?? near.find((a) => a.kind === "storefront") ?? null;
    // A shop with an open door: nothing to press on the sidewalk, you walk in and buy at the counter. Its card still
    // opens at the door out of hours, and when a scene there is holding you.
    const served = Boolean(found?.counter) && atCounter(found!, player.x, player.z);
    const closed = Boolean(found?.counter) && !served && !preview.session.time.isDaytime;
    const pick = found?.counter && !served && !closed && preview.session.blocker()?.locationId !== found.locationId ? null : found;
    // Places you go into; storefronts you look at; a house says what gameplay says it is to you.
    const doorText = pick ? (pick.kind === "storefront" ? `${pick.label} · look` : pick.kind === "home" ? homeDoorText(pick) : served ? `Shop · ${nameOf(pick)}` : closed ? `Closed till morning · ${nameOf(pick)}` : `Go in · ${nameOf(pick)}`) : "";
    let text = doorText;
    let disabled = false;
    let isEngage = false;
    if (press) {
      text = press.text;
    } else if (person) {
      const o = personOffer(person, false);
      text = o.text;
      disabled = o.disabled;
      isEngage = Boolean(o.engage);
    } else if (hostileNear) {
      const o = personOffer(hostileNear, true);
      if (o.text) {
        text = o.text;
        disabled = o.disabled;
        isEngage = true;
      }
    }
    // Nobody the story knows: whoever else is standing there. A door still gets its own button.
    const stranger = person || isEngage ? null : other;
    strangerAct = press?.act ?? stranger?.act ?? null;
    if (stranger) { text = stranger.text; disabled = false; }
    const targetId = strangerAct ? null : press?.id ?? person?.characterId ?? (isEngage ? hostileNear?.characterId : undefined) ?? null;
    const key = `${strangerAct ? "stranger" : ""}|${pick?.id ?? ""}|${targetId ?? ""}|${text}|${disabled}|${isEngage}`;
    if (key === offerKey) return;
    offerKey = key;
    offered = pick;
    offeredPerson = isEngage ? null : targetId;
    engagePerson = isEngage ? targetId : null;
    prompt.hidden = !text;
    prompt.disabled = disabled;
    prompt.textContent = text;
    prompt.classList.toggle("engage", isEngage);
    if (pick && !targetId && !strangerAct) prompt.dataset.anchor = pick.id; else delete prompt.dataset.anchor;
    if (offeredPerson) prompt.dataset.person = offeredPerson; else delete prompt.dataset.person;
    if (engagePerson) prompt.dataset.engage = engagePerson; else delete prompt.dataset.engage;
    doorPrompt.hidden = !((targetId || strangerAct) && pick);
    doorPrompt.textContent = doorText;
    if ((targetId || strangerAct) && pick) doorPrompt.dataset.anchor = pick.id; else delete doorPrompt.dataset.anchor;
  }
  function pressPerson(input: number | string) {
    if (strangerAct) personPress = { id: "", text: prompt.textContent ?? "", input, act: strangerAct };
    else if (offeredPerson && !prompt.disabled) personPress = { id: offeredPerson, text: prompt.textContent ?? "", input };
  }
  function releasePerson(input: number | string) {
    const press = personPress;
    if (press?.input !== input) return;
    // The native button click follows release. A release without a click also ends the hold.
    setTimeout(() => { if (personPress === press) personPress = null; }, 0);
  }
  prompt.addEventListener("pointerdown", (e) => {
    if (e.isPrimary && e.button === 0) pressPerson(e.pointerId);
  });
  addEventListener("pointerup", (e) => releasePerson(e.pointerId));
  addEventListener("pointercancel", (e) => {
    if (personPress?.input === e.pointerId) personPress = null;
  });
  prompt.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (!e.repeat) pressPerson(e.key);
    else if (personPress || offeredPerson) e.preventDefault();
  });
  addEventListener("keyup", (e) => releasePerson(e.key));
  prompt.addEventListener("blur", () => { personPress = null; });
  addEventListener("blur", () => { personPress = null; });
  doorPrompt.onclick = () => { if (offered && !combat.active) preview.use(offered); };
  prompt.onclick = () => {
    if (combat.active) return;
    if (taskAct) { personPress = null; taskAct(); offerKey = ""; return; }
    const speakTo = personPress?.act ?? strangerAct;
    if (speakTo) { personPress = null; strangerAct = null; offerKey = ""; prompt.hidden = true; speakTo(); return; }
    if (engagePerson) {
      personPress = null;
      combat.startOffensiveEncounter(engagePerson);
      offerKey = "";
      prompt.hidden = true;
      return;
    }
    const id = personPress?.id ?? offeredPerson;
    personPress = null;
    if (id) {
      const nearby = living.peopleNear(player.x, player.z, KEEP_RADIUS);
      const who = nearby.find((p) => p.characterId === id);
      // Standing at a place together: the engine's normal arrival there first, so that place's
      // services and scenes with this person can come back too.
      const place = who && sharedPlace(who.destinationId);
      if (place) preview.session.arrive(place);
      if (!who || !talkTo(id, who.destinationId, nearby.map((p) => p.characterId)).preferredPrompt) {
        personCache = null;
        offerKey = "";
        offer();
        return;
      }
      preview.panel.open && preview.panel.hide();
      people.show(id);
      offerKey = "";
      prompt.hidden = true;
      return;
    }
    if (offered) preview.use(offered);
  };
  const within = (a: CityAnchor, r: number) => Math.hypot(a.x - player.x, a.z - player.z) <= r;
  // Walking away from a place closes its card.
  player.onLeave((a) => {
    const open = preview.panel.current;
    if (!open) return;
    const stillNear = player.nearby.some((n) => n.id === open.id || (n.kind === "npc" && n.locationId === open.id));
    if (!stillNear && (a.id === open.id || a.locationId === open.id)) preview.panel.hide();
  });

  document.body.classList.add("walking");

  // Held, admitted or dead (C4): the player is off the street, so the avatar is too. The condition
  // card (conditionPanel.ts) says where they are; this reads the same engine view, once per change.
  let conditionRev = -1;
  // In a conversation the camera steps in beside the player and frames the other person's face in the
  // part of the screen the card leaves free, then steps back out when it closes.
  let talking = 0;
  const talkEye = new THREE.Vector3(), talkLook = new THREE.Vector3(), walkLook = new THREE.Vector3(), other = new THREE.Vector3();
  function talkCamera(dt: number) {
    const npc = people.open && people.current ? living.sim.getNpc(people.current) : null;
    document.body.classList.toggle("talking", Boolean(npc));
    if (npc) other.set(npc.x, streetHeight(npc.x, npc.z), npc.z);
    talking = THREE.MathUtils.clamp(talking + (npc ? dt : -dt) / 0.55, 0, 1);
    if (!talking) return;
    const dx = other.x - player.x, dz = other.z - player.z, d = Math.hypot(dx, dz) || 1;
    const fx = dx / d, fz = dz / d;
    // 1.7 m from their face, a little to the player's right of the line between them.
    talkEye.set(other.x - fx * 1.7 - fz * 0.5, other.y + 1.62, other.z - fz * 1.7 + fx * 0.5);
    // Aim below the face so it sits a sixth of the way down a portrait screen.
    const drop = Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * (camera.aspect < 1 ? 0.62 : 0.2) * 1.77;
    talkLook.set(other.x, other.y + 1.62 - drop, other.z);
    const t = talking * talking * (3 - 2 * talking);
    camera.getWorldDirection(walkLook).multiplyScalar(4).add(camera.position);
    camera.position.lerp(talkEye, t);
    camera.lookAt(walkLook.lerp(talkLook, t));
  }

  let raisedFeet = 0, inAir = false;
  let tip = document.querySelector(".hint.walk-only"), learned = 0;
  // ------------------------------------------------------------ noclip (noclip.ts)
  /** Off the ground and through everything; `rise` is the height being eased to, `climb` a held touch button. */
  let ghost: { rise: number; climb: number } | null = null;
  function takeOff() {
    people.hide();
    player.place(player.x, player.z);   // out of any jump, crouch or cover
    ghost = { rise: HOVER, climb: 0 };
    cam.walls = [];
  }
  function land() {
    ghost = null;
    cam.lift = 0;
    cam.walls = undefined;
    const at = nearestStand(player.x, player.z, (x, z) => solidAt(x, z, player.radius, solids)) ?? player;
    player.place(at.x, at.z);
    offerKey = "";
  }
  /** Straight to where the keys or the stick point, as the camera sees it. Nothing is arrived at until landing. */
  function glide(dt: number, g: NonNullable<typeof ghost>) {
    const key = (...names: string[]) => (names.some((n) => keys.has(n)) ? 1 : 0);
    const kx = key("d", "arrowright") - key("a", "arrowleft"), ky = key("w", "arrowup") - key("s", "arrowdown");
    const x = kx || ky ? kx : stick.x, y = kx || ky ? ky : stick.y;
    const pace = kx || ky ? (keys.has("shift") ? SPRINT : CRUISE) : stickSpeed(Math.hypot(x, y));
    if (pace) {
      player.heading = cam.groundYaw - Math.atan2(x, y);
      const b = solids.bounds;
      player.x = THREE.MathUtils.clamp(player.x + Math.sin(player.heading) * pace * dt, b.x0 + 1, b.x1 - 1);
      player.z = THREE.MathUtils.clamp(player.z + Math.cos(player.heading) * pace * dt, b.z0 + 1, b.z1 - 1);
    }
    g.rise = THREE.MathUtils.clamp(g.rise + (g.climb || key("e", " ") - key("q")) * CLIMB * dt, LOWEST, HIGHEST);
    cam.lift += (g.rise - cam.lift) * Math.min(1, dt * 8);
    labelMoves();
    avatar.update(dt, player);
    avatar.root.position.y += streetHeight(player.x, player.z) + cam.lift;
    avatar.root.visible = true;
    cam.update(dt, player);
    prompt.hidden = doorPrompt.hidden = true;
  }

  function update(dt: number) {
    if (conditionRev !== preview.session.revision) {
      conditionRev = preview.session.revision;
      const condition = playerCondition(preview.session.state);
      offStreet = condition !== null;
      if (inCustody && !offStreet) {
        player.place(precinct.x, precinct.z, precinct.facing);
        cam.yaw = precinct.facing;
      }
      if (!inCustody && condition?.kind === "custody") {
        // Booking is a short establishing shot only. A held save opens in
        // the cell, and the engine can release the player at any time.
        intakeUntil = riding ? performance.now() + 2500 : 0;
        const at = intakeUntil ? booking : cells[0];
        player.place(at.x, at.z, at.heading);
      }
      inCustody = condition?.kind === "custody";
    }
    if (inCustody && intakeUntil && performance.now() >= intakeUntil) {
      intakeUntil = 0;
      const at = cells[0];
      player.place(at.x, at.z, at.heading);
    }
    if (ghost) { glide(dt, ghost); return; }
    const blocked = offStreet || held || combat.isPlayerMovementBlocked();
    const kx = blocked ? 0 : (keys.has("d") || keys.has("arrowright") ? 1 : 0) - (keys.has("a") || keys.has("arrowleft") ? 1 : 0);
    const ky = blocked ? 0 : (keys.has("w") || keys.has("arrowup") ? 1 : 0) - (keys.has("s") || keys.has("arrowdown") ? 1 : 0);
    const kLen = Math.hypot(kx, ky) || 1;
    const x = blocked ? 0 : (kx ? (kx / kLen) * 0.7 : stick.x);
    const y = blocked ? 0 : (ky ? (ky / kLen) * 0.7 : stick.y);
    npcBodies.length = 0;
    for (const n of living.bodiesNear(player.x, player.z)) npcBodies.push({ x: n.x, z: n.z, r: 0.3 });
    player.update(dt, { x, y, cameraYaw: cam.groundYaw, run: !blocked && keys.has("shift") });
    labelMoves();
    avatar.update(dt, player);
    const raised = avatar instanceof AstraAvatar ? avatar.raisedFeet : 0;
    if (!blocked && !offStreet && !player.action) {
      if (inAir) host.sound.footstep(1.7);
      else if ((raisedFeet & ~raised) && player.speed > 0.15) host.sound.footstep(player.crouched ? 0.4 : player.speed > 3 ? 1.3 : 1);
    }
    raisedFeet = raised;
    // Once you have clearly got the hang of the stick, the tip about it leaves the screen.
    if (tip && (learned += player.speed * dt) > 80) { tip.remove(); tip = null; }
    inAir = !!player.action;
    avatar.root.position.y += streetHeight(player.x, player.z);
    cam.update(dt, player);
    // A wall directly behind the player in the interview rooms can push the
    // camera into their head. Keep the room in view until the boom clears it.
    const closeWall = cam.shown < 1.45 && inCentral(player.x, player.z);
    avatar.root.visible = !riding && (inCustody || (!offStreet && !closeWall));
    talkCamera(dt);
    if (inCustody) {
      if (intakeUntil) {
        camera.position.set(122.7, 2, 29.45);
        camera.lookAt(120, .88, 32);
      } else {
        camera.position.set(cells[0].x + .55, 1.55, 34.75);
        camera.lookAt(cells[0].x, .82, cells[0].z);
      }
      camera.updateMatrixWorld();
    }
    // Walking away (or them being taken off the street, or combat starting) ends the conversation.
    if (people.open && (combat.active || !living.peopleNear(player.x, player.z, KEEP_RADIUS).some((p) => p.characterId === people.current))) people.hide();
    if (held || indoors) { prompt.hidden = doorPrompt.hidden = true; offerKey = "held"; }
    else offer();
  }

  return {
    update,
    /** Run combat aim, AI, separation and HUD after movement, clock and living.update. */
    updateCombat: (dt: number) => combat.update(dt),
    combat,
    /** Live player position for things that follow it (the sun's shadow box). */
    focus: () => focus.set(player.x, 0, player.z),
    api: {
      /** Read-only player state: position, heading, speed, motion, nearby anchors. */
      player: () => player.view(),
      avatarState: () => avatar.state,
      avatarLoaded: () => avatar.loaded,
      /** Resolves when the protagonist's model, clips and head have loaded (rejects if they fail). */
      avatarReady: () => avatar.ready,
      avatarOutfit: () => avatar.outfit,
      avatarModel: () => (spec ?? astra!).model,
      avatarOneShot: () => avatar.oneShot,
      avatarOneShotTime: () => avatar.oneShotTime,
      avatarArmed: () => avatar.armed,
      /** Where a shot leaves the player's gun (world space). */
      avatarMuzzle: () => { const m = avatar.muzzleWorldPosition(new THREE.Vector3()); return { x: m.x, y: m.y, z: m.z }; },
      /** What the jump button does here ("vault", "climb") or null for a plain jump. */
      crossing: () => player.crossing()?.kind ?? null,
      jump: () => player.jump(),
      crouch: (on?: boolean) => player.crouch(on),
      /** Put a box in the player's hands, drawn as `mesh` with its middle at the origin; null puts it down. */
      carry: (box: CarriedBox | null, mesh?: THREE.Object3D) => {
        player.carrying = box;
        avatar.held.clear();
        if (box && mesh) avatar.held.add(mesh);
      },
      /** Where the box in the player's hands is drawn. */
      hands: () => avatar.held,
      /** Hand the buttons to something the player is doing by hand; null gives them back. */
      setTask: (job: string, t: WalkTask | null) => { if (t) tasks.set(job, t); else tasks.delete(job); },
      /** Solid things that are only here for now (a parked truck). */
      setObstacles: (job: string, rects: readonly Rect[]) => {
        obstacles.set(job, rects);
        const now = [...obstacles.values()].flat();
        solids.rects = now.length || host.solids ? [...MAP_SOLIDS.rects, ...(host.solids ?? []), ...now] : MAP_SOLIDS.rects;
      },
      /** Presentation only: play a named avatar action (e.g. "drawOneHand"), for previews and tests. */
      avatarPerform: (name: string, hold = false) => avatar.perform(name, hold),
      avatarRelease: () => avatar.release(),
      offered: () => offered?.id ?? null,
      offeredPerson: () => offeredPerson,
      /** Developer check only (city.ts exposes it in ?sandbox&dev): stand the avatar in front of an
       *  anchor. Moves the presentation; the engine sees the player arrive as if they had walked. */
      standAt: (a: CityAnchor) => player.place(a.x + Math.sin(a.facing) * 1.2, a.z + Math.cos(a.facing) * 1.2, a.facing + Math.PI),
      /** Developer check only (?sandbox&meet=<id>): stand the avatar `d` metres from a point, facing it.
       *  With `facing` (which way someone there looks), in front of them, or on the first side with room for the camera too. */
      standNear: (x: number, z: number, d = 3, facing?: number) => {
        const room = (a: number) => !edgeBlocked(x, z, x + Math.sin(a) * (d + 5.4), z + Math.cos(a) * (d + 5.4), 0.3);
        const side = facing === undefined ? undefined : [0, 1, -1, 2, -2, 3, -3, 4].map((k) => facing + (k * Math.PI) / 4).find(room);
        const h = side ?? Math.atan2(player.x - x, player.z - z);
        player.place(x + Math.sin(h) * d, z + Math.cos(h) * d, h + Math.PI);
      },
      people,
      combat,
      passenger: (pose?: { x: number; z: number; heading: number }) => {
        if (!pose && !riding) return;
        if (pose) player.place(pose.x, pose.z, pose.heading);
        riding = !!pose;
        avatar.root.visible = !riding && (!offStreet || inCustody);
      },
      hold: (on: boolean) => { held = on; },
      /** Noclip: take off, or come down on the nearest ground there is room to stand on. */
      ghost: (on: boolean) => { if (on !== Boolean(ghost)) { if (on) takeOff(); else land(); } },
      /** A touch button held: up (1), down (-1), or let go of (0). */
      climb: (way: number) => { if (ghost) ghost.climb = way; },
      height: () => cam.lift,
      /** In the middle of a job by hand, or with something in both hands: the street leaves them to it. */
      working: () => Boolean(player.carrying) || [...tasks].some(([job, t]) => job !== "street" && t.prompt() !== null),
      /** Who else the main button could speak to when nobody from the story is near; null for nobody. */
      setStranger: (fn: typeof strangerOffer) => { strangerOffer = fn; },
      /** Put on the ground by a punch, or (null) back on their feet now. They get up by themselves. */
      floor: (mirror: boolean | null) => { if (avatar instanceof AstraAvatar) { if (mirror === null) avatar.getUp(); else avatar.goDown("floored", mirror); } },
      /** Keep somebody in the picture with the player, closer in, for as long as this is asked. */
      frame: (x: number, z: number) => cam.frame(x, z),
      /** A punch landing, felt in the camera. */
      jolt: (hard: number) => cam.jolt(hard),
      /** What the player's hands are doing, over the walk (a fistfight); null gives them back. */
      pose: (does: Doing | null) => { player.street = does && { does }; },
      /** Show the player having something out of the bag, for a few seconds; anything else the hands do comes first. */
      consume: (did: string) => {
        if (did !== "eat" && did !== "smoke" && did !== "drink") return;
        if (player.street || player.carrying) return;
        const act = (player.street = did === "smoke" ? { does: { kind: "smoke" } } : { hold: did === "eat" ? "food" : "drink" });
        setTimeout(() => { if (player.street === act) player.street = null; }, did === "smoke" ? 6000 : 3600);
      },
      /** Bring the camera round to the side of somebody the player is squared up with, whichever side is nearer, so neither hides the other, unless that side is a wall. */
      besideOf: (x: number, z: number, dt: number) => {
        const line = Math.atan2(x - player.x, z - player.z), off = Math.atan2(Math.sin(cam.yaw - line), Math.cos(cam.yaw - line)), walls = localWalls(WALLS, player.x, player.z, 5);
        let want = off < 0 ? -1.05 : 1.05, best = Infinity;
        for (const a of [-1.05, 1.05, -0.7, 0.7, -1.5, 1.5, -2, 2]) {
          const room = firstWallHit(player.x, player.z, player.x - Math.sin(line + a) * 4.5, player.z - Math.cos(line + a) * 4.5, walls);
          // Room behind the camera first, then square to the two of them, then the least turning.
          const cost = (1 - room) * 8 + Math.abs(Math.abs(a) - 1.05) * 2 + Math.abs(a - off) * 0.5;
          if (cost < best) { best = cost; want = a; }
        }
        cam.yaw += (want - off) * (1 - Math.exp(-dt * 3.5));
      },
      /** Face somebody on the spot, leaving the camera where it is. */
      square: (heading: number) => { player.heading = heading; },
      /** Take the player into a room drawn as its own scene, or (null) back out to the street, at a spot. */
      indoors: (room: { scene: THREE.Scene; solids: Solids } | null, at: { x: number; z: number; heading: number }) => {
        indoors = room !== null;
        people.hide();
        (room?.scene ?? scene).add(avatar.root);
        player.solids = room?.solids ?? solids;
        player.place(at.x, at.z, at.heading);
        cam.walls = room ? [] : undefined;
        cam.yaw = at.heading;
        offerKey = "";
      },
      /** The room's furniture changed. */
      resolid: (next: Solids) => { if (indoors) player.solids = next; },
      /** Stand the player on a spot without moving the camera (stepping up to a workstation). */
      stepTo: (at: { x: number; z: number; heading: number }) => player.place(at.x, at.z, at.heading),
      /** Turn the camera to look at a point (review arrivals). */
      face: (x: number, z: number) => { cam.yaw = Math.atan2(x - player.x, z - player.z); },
      /** Turn the player on the spot, with the camera behind them (the opening shot). */
      turnTo: (heading: number) => { player.heading = cam.yaw = heading; },
      camera: () => ({ yaw: cam.yaw, distance: cam.distance, shown: cam.shown, x: camera.position.x, y: camera.position.y, z: camera.position.z }),
      onArrive: (fn: (a: CityAnchor) => void) => player.onArrive(fn),
      onLeave: (fn: (a: CityAnchor) => void) => player.onLeave(fn),
    },
  };
}
