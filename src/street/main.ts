import "./street.css";
import * as T from "three";
import { Block, rivals } from "./block";
import { Body } from "./body";
import { Controls, type Action } from "./controls";
import { Follow } from "./camera";
import { World } from "./world";
import { StreetSound } from "./audio";
import { Resident, routes, travel } from "./people";
import {
  distance,
  clamp,
  toward,
  wrap,
  visible,
  crossing,
  parked,
  type Point,
} from "./space";

const $ = <E extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<E>(s)!;
const menu = $("#menu"),
  play = $("#play"),
  resume = $<HTMLButtonElement>("#resume"),
  label = $("#callout");
const txt = (s: string, v: string) => {
  const el = $(s);
  if (el.textContent !== v) el.textContent = v;
};
const audio = new StreetSound();
let world: World,
  follow: Follow,
  player: Body,
  block: Block,
  crowd: Resident[],
  bodies: Body[],
  controls: Controls;
let playing = false,
  over = false,
  started = false,
  elapsed = 0,
  last = 0,
  cool = 0,
  queue = 0,
  panic = 0,
  subtitle = 0,
  notice = 0;
let lock: Resident | undefined,
  active: Resident | undefined,
  aftermath: Resident | undefined;
let impact = new T.PointLight(0xffa755, 0, 5, 1.5);
const flash = new T.Sprite(
  new T.SpriteMaterial({
    color: 0xffde89,
    blending: T.AdditiveBlending,
    depthWrite: false,
  }),
);
flash.scale.setScalar(0.14);
let flashLife = 0;
let lastReason = "";
const keyboard = matchMedia("(pointer:fine)").matches;
function say(n: Resident, line: string, duration = 2.4) {
  const seconds = Math.min(
    duration - 0.14,
    0.091 * line.split("/").at(-1)!.length,
  );
  n.body.expression?.say(seconds);
  n.body.talking?.speak(
    seconds + 0.175,
    n.stage === "warn"
      ? "challenge"
      : n.stage === "commit"
        ? "commit"
        : "dismiss",
  );
  txt("#sub", line);
  subtitle = duration;
}
function tell(line: string, duration = 2) {
  txt("#alert", line);
  notice = duration;
}
function pan(q: Point) {
  return clamp(Math.sin(follow.yaw - toward(player, q)), -1, 1);
}
function pick(all = false) {
  if (active) return active;
  return crowd
    .filter(
      (n) =>
        n.rival &&
        !n.body.down &&
        distance(player, n.body) < (all ? 60 : 25) &&
        (all ||
          Math.abs(wrap(toward(player, n.body) - follow.yaw)) < 1.08 ||
          n.stage === "commit"),
    )
    .sort((a, b) => score(a) - score(b))[0];
}
function score(n: Resident) {
  return (
    distance(player, n.body) +
    Math.abs(wrap(toward(player, n.body) - follow.yaw)) * 10 -
    (n.stage === "warn" ? 4 : 0)
  );
}
function pause() {
  playing = false;
  controls.clear();
  audio.pause();
  play.hidden = true;
  menu.classList.add("paused");
  menu.hidden = false;
  txt("#eyebrow", "BLOCC BOY BOULEVARD  /  " + block.state.ap + " AP");
  txt(
    "#headline",
    over
      ? block.status(block.me) === "dead"
        ? "Run ended"
        : "Hospitalized"
      : "Paused",
  );
  txt(
    "#story",
    over
      ? lastReason
      : active
        ? "You can break away. The conflict stays on the block."
        : lastReason ||
          "Deuce is outside the deli. Mookie moves between the pawn shop and Kirkwood.",
  );
  txt(
    "#help",
    over
      ? "Your campaign save is untouched."
      : keyboard
        ? "WASD move · Shift run · Drag to look · C center · E draw or stow · Q stance · Space fire · R reload"
        : "Drag left to move, farther to run. Swipe right to look. Draw to focus. Tap the hand count to switch stance. Running lowers your arm. Hold Fire to engage. Tap ammo to reload.",
  );
  txt("#resume", over ? "New run" : "Resume");
  $("#restart").hidden = over;
}
function enter() {
  menu.hidden = true;
  play.hidden = false;
  playing = true;
  last = performance.now();
  audio.start();
  if (!started) {
    started = true;
    tell("Blocc Boy Boulevard", 2);
  }
}
function reset() {
  block = new Block(1 + Math.floor(Math.random() * 2147483645));
  player.place(-19.8, 52.85, Math.PI - 0.54);
  follow.yaw = player.yaw;
  follow.pitch = 0.125;
  follow.zoom = 0;
  for (const n of crowd) n.reset();
  lock = active = aftermath = undefined;
  lastReason = "";
  elapsed = cool = queue = flashLife = panic = notice = subtitle = 0;
  started = over = false;
  controls.clear();
  for (const b of bodies) b.update(0.01, b.yaw, b.yaw);
  follow.update(1, player);
}
function draw(out: boolean) {
  if (player.down) return;
  const r = block.carry(block.me, out);
  if (!r.ok) {
    tell(r.reason);
    return;
  }
  if (out) aftermath = undefined;
  player.focus = out;
  lock = out ? pick() : undefined;
  queue = 0;
  audio.cloth();
  player.reload = 0;
  if (out && lock) follow.track();
}
function handle(a: Action) {
  if (a === "sound") {
    audio.muted = !audio.muted;
    audio.volume();
    txt("#sound", audio.muted ? "Sound off" : "Sound on");
    return;
  }
  if (resume.disabled) return;
  if (a === "pause" || a === "reset") {
    if (player.down && playing) return;
    if (playing && a === "pause") {
      pause();
      return;
    }
    if (over || a === "reset") reset();
    enter();
    return;
  }
  if (!playing || player.down) return;
  if (a === "center") {
    const n = pick(true);
    if (n) {
      follow.center(player, n.body);
      if (player.focus) lock = n;
    } else follow.yaw = player.yaw;
  }
  if (a === "focus") draw(!player.focus);
  if (a === "stance" && player.focus) {
    player.twoHands = !player.twoHands;
    audio.cloth();
  }
  if (a === "fire") {
    if (!player.focus) draw(true);
    queue = 0.77;
  }
  if (a === "reload" && player.focus && player.reload <= 0) {
    const r = block.reload();
    if (r.ok) {
      player.reload = 1.63;
      audio.cloth();
      cool = 1.64;
      queue = 0;
    } else
      tell(
        block.weapon().loaded === block.weapon().capacity
          ? "Already full"
          : r.reason,
      );
  }
}
function begin(n: Resident, who: "player" | "npc") {
  const r = block.start(n.rival!, who);
  if (!r.ok) {
    tell(r.reason);
    return false;
  }
  aftermath = undefined;
  active = lock = n;
  n.set("fight");
  n.fireIn = who === "npc" ? 1.22 : 1.03;
  n.wait = 0;
  n.body.focus = true;
  if (who === "player") block.carry(n.body.id, true);
  else {
    // Defensive authorization stows the player's item. Restore only their explicit draw intent.
    if (player.focus) block.carry(block.me, true);
    follow.track();
    tell(n.name + " made a move", 1.3);
    audio.cloth(pan(n.body));
  }
  panic = 6;
  return true;
}
function finish(n: Resident) {
  subtitle = 0;
  const outcome = block.encounter?.encounter.outcome;
  if (block.status(block.me) !== "active") {
    player.collapse();
    lastReason =
      n.name +
      " caught you on Blocc Boy Boulevard. " +
      (block.status(block.me) === "dead"
        ? "The block will remember."
        : "You woke up in the hospital.");
  } else if (block.status(n.body.id) !== "active") {
    n.set("down");
    n.body.collapse();
    aftermath = n;
    lastReason =
      n.name +
      (block.status(n.body.id) === "dead"
        ? " died on Blocc Boy Boulevard."
        : " was taken to the hospital.");
    tell(lastReason, 3.5);
  } else {
    n.set("retreat");
    n.cooldown = 17;
    n.pressure = 0;
    n.body.focus = false;
    block.carry(n.body.id, false);
    lastReason =
      outcome?.reason === "separated"
        ? "You got clear of " + n.name + "."
        : "You and " + n.name + " broke contact.";
    tell(lastReason, 3);
  }
  if (!player.down && player.focus) draw(false);
  active = lock = undefined;
  queue = 0;
  panic = 5;
}
function aiming(n: Resident) {
  const q = follow.screen(n.body, 1.26);
  const d = distance(player, n.body);
  return (
    q.front &&
    Math.hypot(q.x * world.camera.aspect, q.y) < 0.065 + 1.16 / (d + 1.5) &&
    visible(player, n.body) &&
    d <= 26
  );
}
function fire(n: Resident, mine: boolean) {
  const b = n.body,
    source = mine ? player : b,
    victim = mine ? b : player;
  const d = distance(player, b),
    good = mine ? aiming(n) : visible(b, player);
  if (!active) {
    if (!good) {
      tell(visible(player, b) ? "Center a rival first" : "Obstructed", 1);
      return;
    }
    if (crossing(player, b, bodies)) {
      tell("Someone’s in the way", 0.8);
      return;
    }
    if (!begin(n, "player")) return;
  }
  const quality = mine
    ? clamp(0.98 - d * 0.011 - player.speed * 0.09, 0.25, 0.94)
    : clamp(
        0.27 - d * 0.007 - player.speed * 0.032 + n.timer * 0.014,
        0.06,
        0.48,
      );
  const result = block.shot(source.id, good ? victim.id : null, quality);
  if (!result.ok) {
    if (mine)
      tell(
        block.weapon().loaded ? result.reason : "Empty · Tap ammo to reload",
        1,
      );
    return;
  }
  source.shoot();
  audio.crack(mine ? 0 : pan(b), mine ? 1 : 0.76);
  const pos = source.point();
  pos.x += Math.sin(source.yaw) * 0.24;
  pos.y += 0.075;
  pos.z += Math.cos(source.yaw) * 0.24;
  flash.position.copy(pos);
  impact.position.copy(pos);
  flashLife = 0.072;
  if (mine) {
    follow.kick = 1;
    n.reaction = 0.18;
    cool = 0.43;
    queue = 0;
  } else {
    follow.shock = result.hit ? 1 : 0.45;
    n.fireIn = 1.04 + Math.random() * 0.94;
  }
  victim.stagger(source, result.hit);
  panic = 7;
  if (!block.live) finish(n);
}
function npc(n: Resident, dt: number) {
  const b = n.body;
  if (b.down) {
    const prev = b.down;
    if (prev < 2.25) {
      b.update(dt, b.yaw, b.yaw);
      if (b.landed) audio.thud(pan(b));
    }
    return;
  }
  const d = distance(player, b),
    angle = toward(b, player),
    clear = d < 22 && visible(b, player);
  let goal: Point = b,
    face: number | undefined,
    look: number | undefined,
    speed = 0;
  n.timer += dt;
  n.cooldown = Math.max(0, n.cooldown - dt);
  n.reaction = Math.max(0, n.reaction - dt);
  const danger = panic > 0 && d < 24;
  const threatened = player.focus && lock === n && clear;
  if (n !== active && danger && n.stage !== "retreat") {
    if (n.rival && !n.witnessed && clear) {
      n.witnessed = true;
      block.memory(n.rival, "sawViolence");
    }
    n.set("retreat");
    n.cooldown = 10;
    b.stagger(player);
    b.focus = false;
    n.reaction = 0.12 + Math.random() * 0.5;
  }
  if (n.stage === "retreat") {
    if (n.cooldown <= 0 && !danger) {
      n.set("routine");
      n.wait = 2;
    } else if (n.reaction <= 0) {
      goal = n.flee(player);
      speed = d < 17 ? 4.15 : 1.45;
      look = n.timer < 1.2 ? angle : undefined;
    }
  } else if (active === n) {
    goal = n.shift(player, dt);
    speed = n.reaction > 0 ? 0.25 : 1.63;
    face = angle;
    n.fireIn -= dt;
    if (
      n.fireIn <= 0 &&
      clear &&
      b.ready > 0.95 &&
      !crossing(player, b, bodies) &&
      Math.abs(wrap(angle - b.yaw)) < 0.25 &&
      !player.down
    )
      fire(n, false);
  } else if (n.rival && !active && !player.down && n.cooldown === 0) {
    if ((d < 9.2 || threatened) && clear && n.stage === "routine")
      n.set("watch");
    if (n.stage === "watch" || n.stage === "warn") {
      look = angle;
      face = n.timer > 0.38 || n.stage === "warn" ? angle : undefined;
      if (n.stage === "watch" && (n.timer > 0.75 || threatened)) {
        if (n.approaches) block.memory(n.rival, "challenged");
        n.set("warn");
        say(
          n,
          n.witnessed
            ? n.name + "  /  I saw what went down at the deli."
            : n.deuce
              ? n.warned
                ? "Deuce  /  Told you once already."
                : "Deuce  /  You told Mega I took his chains?"
              : "Mookie  /  Where’s my cut from the door?",
        );
        n.warned = true;
      }
      const close = d < (n.deuce ? 7.4 : 5.5);
      if (n.stage === "warn" && clear && (close || threatened))
        n.pressure += dt * (threatened ? 3.5 : close && d < 3 ? 1.85 : 1);
      else n.pressure = Math.max(0, n.pressure - dt * 0.65);
      if (n.stage === "warn" && n.deuce && d > 5 && d < 9 && n.timer < 2) {
        goal = player;
        speed = 0.74;
      }
      const patience = n.patience * (1.23 - block.tension(n.rival) * 0.4);
      if (n.pressure > (n.deuce ? 3 : 4.5) * patience) {
        n.set("commit");
        n.body.focus = true;
        block.carry(b.id, true);
        say(
          n,
          n.deuce
            ? "Deuce  /  You ain’t hear me?"
            : "Mookie  /  We done talking.",
          1.5,
        );
        audio.cloth(pan(b));
      } else if (!clear || d > 10.5 || (n.timer > 6 && !close && !threatened)) {
        if (n.stage === "warn") {
          block.memory(n.rival, "backedOff");
          say(
            n,
            n.deuce
              ? "Deuce  /  Keep walking."
              : "Mookie  /  Don’t make me ask twice.",
          );
        }
        n.set("routine");
        n.cooldown = 6;
        n.wait = 1;
        n.pressure = 0;
      }
    } else if (n.stage === "commit") {
      face = angle;
      if (!clear || d > 17) {
        n.set("retreat");
        n.cooldown = 8;
        block.carry(b.id, false);
        b.focus = false;
      } else if (n.timer > 0.65 && !begin(n, "npc")) {
        b.focus = false;
        block.carry(b.id, false);
        n.set("routine");
        n.cooldown = 7;
      }
    }
  }
  if (n.stage === "routine") {
    goal = n.routine(dt);
    speed = n.rival ? 1.38 : 0.82;
    if (d < 4) look = angle;
  }
  if (n.stage === "down") return;
  b.alertness =
    n.stage === "watch"
      ? 0.36
      : n.stage === "warn"
        ? 0.76
        : n.stage === "routine"
          ? 0
          : 0.94;
  if (goal === b || distance(b, goal) < 0.23) speed = 0;
  const heading = travel(
    b,
    dt,
    speed ? n.seek(goal, bodies, dt) : b.yaw,
    speed,
    bodies,
    face,
  );
  if (b.update(dt, heading, look ?? heading, n.stage === "retreat"))
    audio.step(b.speed, clamp(1 - d / 12) * 0.45, pan(b));
}
function hud() {
  const n = active ?? lock ?? pick();
  const f = block.weapon();
  play.classList.toggle("focused", player.focus);
  play.classList.toggle("low", player.low > 0.38);
  txt("#stance span", player.twoHands ? "2 hands" : "1 hand");
  play.classList.toggle("firing", cool > 0.31 && player.reload <= 0);
  txt("#focus span", player.focus ? "Stow" : "Draw");
  $("#focus").setAttribute("aria-label", player.focus ? "Stow" : "Draw");
  txt("#ammo strong", player.reload > 0 ? "…" : f.loaded + " / " + f.reserve);
  txt(
    "#guide",
    elapsed < 9 && !player.focus && !active && !aftermath && panic <= 0
      ? keyboard
        ? "WASD move   ·   Drag look   ·   E draw"
        : "Drag left to walk  ·  Swipe right to look"
      : player.sprinting
        ? "Ease off to raise"
        : player.focus && !active && elapsed < 17
          ? "Fire starts a conflict  ·  1 AP"
          : "",
  );
  if (notice <= 0)
    txt(
      "#alert",
      active
        ? active.name +
            "   /   " +
            Math.ceil((block.encounter?.remainingMs ?? 0) / 1000) +
            " s"
        : "",
    );
  if (subtitle <= 0) txt("#sub", "");
  $("#sight").classList.toggle("locked", !!n && aiming(n));
  label.hidden = true;
  if (
    n &&
    !player.down &&
    distance(player, n.body) < 19 &&
    (visible(player, n.body) || player.focus)
  ) {
    const pos = follow.screen(n.body, 2.03);
    if (pos.front && Math.abs(pos.x) < 0.83 && pos.y > -0.65 && pos.y < 0.76) {
      label.hidden = false;
      label.style.left = (pos.x + 1) * 50 + "%";
      label.style.top = (1 - pos.y) * 50 + "%";
      txt("#callout b", n.name.toUpperCase());
      txt(
        "#callout span",
        !visible(player, n.body)
          ? "Obstructed"
          : active
            ? ""
            : n.stage === "commit"
              ? "Hostile"
              : n.stage === "warn"
                ? "Confronting you"
                : n.deuce
                  ? "The chains"
                  : "Unpaid cut",
      );
    }
  }
  $("#film").style.setProperty(
    "--shock",
    String(follow.shock + clamp(player.down)),
  );
}
function tick(dt: number) {
  elapsed += dt;
  cool -= dt;
  queue -= dt;
  panic -= dt;
  notice -= dt;
  subtitle -= dt;
  flashLife -= dt;
  block.advance(dt * 1000);
  if (active && !block.live) finish(active);
  const { x, y, amount } = controls.axis;
  const dir = amount > 0 ? follow.yaw - Math.atan2(x, y) : player.yaw;
  player.sprinting =
    player.focus &&
    !player.down &&
    !controls.firing &&
    queue <= 0 &&
    cool <= 0 &&
    player.reload <= 0 &&
    amount > (player.sprinting ? 0.72 : 0.9);
  const tight = player.focus && !player.sprinting;
  const speed = tight
    ? Math.min(1.75, amount * 2.08)
    : amount < 0.6
      ? amount * 2.88
      : 1.728 + (amount - 0.6) * 6.18;
  const heading = travel(
    player,
    dt,
    dir,
    speed,
    bodies,
    tight ? (lock ? toward(player, lock.body) : follow.yaw) : undefined,
  );
  const speaker =
    active ??
    crowd.find(
      (n) => n.stage === "warn" || n.stage === "commit" || n.stage === "watch",
    );
  const pull =
    speaker && visible(player, speaker.body)
      ? wrap(toward(player, speaker.body) - player.yaw)
      : Infinity;
  const noticeOther = !player.focus && !player.down && Math.abs(pull) < 1.62;
  player.alertness = noticeOther ? 0.58 : panic > 0 ? 0.9 : 0;
  if (
    player.update(
      dt,
      heading,
      player.focus
        ? heading
        : noticeOther
          ? player.yaw + pull * 0.9
          : amount
            ? dir
            : follow.yaw,
    )
  )
    audio.step(player.speed, 1, 0);
  if (player.landed) audio.thud(0);
  if (player.down > 2.15) {
    over = true;
    pause();
    return;
  }
  block.present = bodies
    .filter((b) => !b.bystander && !b.down && distance(player, b) <= 28)
    .map((b) => b.id);
  if (active && distance(player, active.body) > 28) {
    block.leave(block.me);
    finish(active);
  }
  if (
    player.focus &&
    !active &&
    (!lock || distance(player, lock.body) > 25 || lock.body.down)
  )
    lock = pick();
  if (aftermath && (aftermath.body.down > 1.5 || amount > 0.24))
    aftermath = undefined;
  follow.update(dt, player, (lock ?? active ?? aftermath)?.body);
  if (
    !player.down &&
    player.focus &&
    player.ready >= 0.94 &&
    player.low < 0.09 &&
    cool <= 0 &&
    (controls.firing || queue > 0)
  ) {
    if (lock) fire(lock, true);
    else tell("No rival in view", 1);
    queue = 0;
  }
  for (const n of crowd) npc(n, dt);
  const car = { x: parked[0][0], z: parked[0][1] };
  audio.tick(
    dt,
    active ? 0.95 : panic > 0 ? 0.5 : 0,
    clamp(1 - distance(player, car) / 26),
    pan(car),
  );
  flash.visible = flashLife > 0;
  impact.intensity = clamp(flashLife / 0.072) * 12;
  hud();
}
function frame(now: number) {
  requestAnimationFrame(frame);
  if (!playing) return;
  const dt = clamp((now - last) * 0.001, 0.001, 0.1);
  last = now;
  tick(dt);
  world.draw(player.x, player.z);
}
async function boot() {
  const canvas = $<HTMLCanvasElement>("#view");
  world = new World(canvas);
  world.scene.add(impact, flash);
  flash.visible = false;
  follow = new Follow(world.camera);
  controls = new Controls(handle, (x, y) => follow.drag(x, y));
  const paths = [
    "people/player",
    ...rivals.map((id) => "people/" + id),
    ...["reservoir-f", "reservoir-m", "southside-f", "southside-m"].map(
      (id) => "people/civ-" + id + "-01",
    ),
  ];
  let loaded = 0;
  const assets = paths.map(async (path) => {
    const file = await world.loader.loadAsync("./" + path + ".glb");
    resume.style.setProperty("--progress", ++loaded * 11 + "%");
    return file;
  });
  const [models] = await Promise.all([Promise.all(assets), world.populate()]);
  player = new Body("player", models[0], models[0]);
  crowd = models
    .slice(1)
    .map(
      (gl, i) =>
        new Resident(
          new Body(rivals[i] ?? paths[i + 1], gl, models[0], i >= 2),
          routes[i],
        ),
    );
  bodies = [player, ...crowd.map((n) => n.body)];
  for (const b of bodies) world.scene.add(b.root);
  world.people = bodies;
  reset();
  world.draw(player.x, player.z);
  txt("#resume", "Walk the block");
  resume.disabled = false;
  window.addEventListener("resize", () => world.resize());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && playing) pause();
  });
  window.addEventListener("blur", () => {
    if (playing) pause();
  });
  canvas.addEventListener("webglcontextlost", (e) => {
    e.preventDefault();
    if (playing) pause();
    txt("#story", "Graphics interrupted. Reload to return to the block.");
  });
  canvas.addEventListener("webglcontextrestored", () => location.reload());
  if (import.meta.env.MODE === "street-test") {
    // Only the dedicated test build exposes a manual clock. Exercise the same
    // actors and campaign at a stable cadence, even on a software renderer.
    Object.assign(window, {
      streetTest: {
        step(seconds: number, render = true) {
          for (let i = 0; playing && i < Math.round(seconds * 60); i++)
            tick(1 / 60);
          if (render) world.draw(player.x, player.z);
          const stats = world.renderer.info;
          return {
            elapsed,
            playing,
            over,
            cam: follow.yaw,
            ap: block.state.ap,
            ammo: block.weapon().loaded,
            calls: stats.render.calls,
            triangles: stats.render.triangles,
            textures: stats.memory.textures,
            mode: block.encounter?.encounter.mode,
            outcome: block.encounter?.encounter.outcome,
            active: active?.body.id,
            lock: lock?.body.id,
            people: bodies.map((b) => ({
              id: b.id,
              x: b.x,
              z: b.z,
              yaw: b.yaw,
              ready: b.ready,
              low: b.low,
              stance: b.stance,
              speed: b.speed,
              down: b.down,
              head: b.point("head").toArray(),
              hips: b.point("pelvis").toArray(),
              left: b.point("hand_l").toArray(),
              stage: crowd.find((n) => n.body === b)?.stage,
              feet: ["foot_l", "foot_r"].map((k) => b.point(k).toArray()),
            })),
          };
        },
        // Capture the live animation against the actual light and background.
        portrait(
          index: number,
          orbit: number,
          range = 2.6,
          height = 1,
          elevation = 0,
          joint?: string,
        ) {
          const b = bodies[index];
          const camera = world.camera;
          const focus = joint
            ? b.point(joint).addScaledVector(new T.Vector3(0, 1, 0), height)
            : new T.Vector3(b.x, b.root.position.y + height, b.z);
          camera.position
            .copy(focus)
            .add(
              new T.Vector3(
                Math.sin(orbit + b.yaw) * range,
                elevation,
                Math.cos(orbit + b.yaw) * range,
              ),
            );
          camera.fov = 43;
          camera.lookAt(focus);
          camera.updateProjectionMatrix();
          camera.updateMatrixWorld();
          world.draw(player.x, player.z);
        },
        view(yaw: number) {
          follow.yaw = yaw;
          follow.update(0.1, player);
          hud();
          world.draw(player.x, player.z);
        },
      },
    });
  } else requestAnimationFrame(frame);
}
boot().catch((e) => {
  console.error(e);
  txt("#headline", "Couldn’t load the block");
  txt("#story", String(e.message ?? e));
  resume.removeAttribute("data-act");
  resume.disabled = false;
  txt("#resume", "Try again");
  resume.onclick = () => location.reload();
});
