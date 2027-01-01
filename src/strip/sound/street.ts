import type { EquipmentId } from "../../systems/Equipment";
import { blockAt, chatter, distance, pan, type Block, type Listener, type Point } from "./block";
import { districtAt } from "../districts";
import { createClips, ease, gain, type Detail } from "./clips";
import { streetEvents, type StreetActivity } from "./activity";
import cues from "./cues.json";
import type { CitySound, Outputs } from "./mixer";

const between = (a: number, b: number) => a + Math.random() * (b - a);
const coin = () => Math.random() < 0.5 ? -1 : 1;
const variant = (prefix: "birds" | "ball" | "shot" | "step", count: number) =>
  (prefix + Math.floor(Math.random() * count)) as Detail;

function streetSounds({ ctx, city, chatter: voices }: Outputs, signal: AbortSignal) {
  const outside = gain(ctx, city, 0), wall = ctx.createBiquadFilter();
  wall.type = "lowpass";
  wall.frequency.value = 11500;
  wall.connect(outside);
  const murmur = ctx.createStereoPanner(), water = ctx.createStereoPanner();
  water.connect(wall);
  const people = gain(ctx, voices, 0);
  murmur.connect(people);
  const speech = ctx.createBiquadFilter(), speaker = ctx.createStereoPanner();
  speech.type = "lowpass";
  const distanceGain = gain(ctx, people, 0);
  speech.connect(speaker).connect(distanceGain);
  const beds = {
    avenue: gain(ctx, wall, 0), junction: gain(ctx, wall, 0),
    night: gain(ctx, wall, 0), stoop: gain(ctx, murmur, 0),
    fountain: gain(ctx, water, 0), cooler: gain(ctx, city, 0),
  };
  const clips = createClips(ctx, signal, beds);
  const remark = chatter();
  let lastRoom: Listener["room"] = null, talkFrom: Point | null = null;
  const start = ctx.currentTime;
  // Wide first waits: a song usually starts with the sound, and a short wait would put the same thing over its intro every time.
  let talkAt = start + between(3, 18), trafficAt = start + between(3, 26), birdsAt = start + between(3, 24);
  const events = streetEvents();
  let quietUntil = 0, lineEnds = 0;
  let lastStep: Detail | undefined;

  function details(at: Listener, b: Block, t: number, event: ReturnType<typeof events>) {
    // Don't spend a long cooldown on an inaudible hit at the very edge of a landmark.
    if (event.train && b.train) {
      const side = coin() * 0.68;
      clips.play("train", wall, 0.32 * b.train.amount, side, between(0.96, 1.04), 0, -side);
      trafficAt = t + 11;
    }
    if (event.port && b.port) {
      clips.play("port", wall, 0.29 * b.port.amount, pan(at, b.port.point), between(0.91, 1));
      trafficAt = t + 8;
    }
    if (t >= trafficAt) {
      const direction = coin();
      const horn = Math.random() < 0.25 * b.traffic;
      clips.play(horn ? "horn" : "car", wall, horn ? 0.19 : between(0.16, 0.27),
        direction * 0.8, between(0.91, 1.06), 0, direction * (horn ? 0.55 : -0.8));
      trafficAt = t + between(15, 33) * (1.3 - b.traffic * 0.6) * (at.night ? 1.45 : 1);
    }
    if (event.bounce) {
      clips.play(variant("ball", 4), wall, between(0.33, 0.5) * event.bounce.amount,
        pan(at, event.bounce.point), between(0.94, 1.06));
    }
    if (at.night) return;
    if (event.grill && b.grill) {
      clips.play("grill", wall, 0.31 * b.grill.amount, pan(at, b.grill.point), between(0.95, 1.05));
    }
    if (t >= birdsAt) {
      clips.play(variant("birds", 3), wall, 0.18 - 0.13 * b.traffic, between(-0.85, 0.85), between(0.87, 1.09));
      birdsAt = t + between(13, 31);
    }
    if (event.bell && b.church) {
      clips.play("bell", wall, 0.24 * b.church.amount, pan(at, b.church.point));
    }
    if (event.garage && b.garage) {
      clips.play(Math.random() < 0.58 ? "tools" : "wrench", wall, 0.27 * b.garage.amount, pan(at, b.garage.point), between(0.96, 1.05));
    }
  }

  function update(at: Listener, b: Block, cruise: boolean, world: StreetActivity) {
    const t = ctx.currentTime;
    if (at.room !== lastRoom) {
      if (at.room === "store" || lastRoom === "store") clips.play("door", city, 0.38);
      lastRoom = at.room;
    }
    const indoors = !!at.room;
    const street = !cruise && at.scene === "street" && !indoors;
    if (at.scene === "combat") quietUntil = t + 6;
    const chatting = street && t > quietUntil && voices.gain.value > 0.001;
    ease(wall.frequency, indoors ? 780 : 11500, t);
    ease(outside.gain, cruise ? 0.08 : indoors ? 0.24 : street ? 1 : 0.48, t);
    ease(beds.avenue.gain, b.avenue, t, 0.7);
    ease(beds.junction.gain, b.junction, t, 0.7);
    ease(beds.night.gain, b.night, t, 0.7);
    ease(beds.cooler.gain, at.room === "store" ? 0.24 : 0, t);
    ease(beds.fountain.gain, b.fountain ? 0.41 * b.fountain.amount : 0, t);
    ease(water.pan, b.fountain ? pan(at, b.fountain.point) : 0, t);
    ease(people.gain, chatting ? 1 : 0, t, 0.065);
    ease(beds.stoop.gain, b.crowd * (at.night ? 0.19 : 0.34), t, 0.45);
    ease(murmur.pan, b.talker ? pan(at, b.talker.point) * 0.65 : 0, t, 0.45);

    if (chatting && b.talker && t >= talkAt && clips.ready("voices")) {
      talkFrom = { x: b.talker.point.x, z: b.talker.point.z };
      const line = remark(b);
      clips.play(line, speech, 1);
      lineEnds = t + cues.voices[line][1];
      talkAt = t + between(10, 21) * (at.night ? 1.8 : 1);
    }
    if (talkFrom && t < lineEnds) {
      const d = distance(at, talkFrom);
      ease(distanceGain.gain, Math.max(0, 0.58 - 0.028 * d), t, 0.05);
      ease(speaker.pan, pan(at, talkFrom), t, 0.06);
      ease(speech.frequency, Math.max(900, 6700 - 365 * d), t);
    }
    const audible = street && t > quietUntil && clips.ready("details") && city.gain.value > 0.001;
    const event = events(at, b, t, world, audible);
    if (audible) details(at, b, t, event);
    return chatting && t < lineEnds && distanceGain.gain.value > 0.1;
  }

  return {
    update,
    footstep(strength: number) {
      const step = variant("step", 8);
      lastStep = step === lastStep ? variant("step", 8) : step;
      clips.play(lastStep, city, 0.235 * strength, between(-0.13, 0.13), between(0.93, 1.06));
    },
    /** A fist landing: a ball bounced slow and low, with a scuff under it. Stand-in until there is a recorded one. */
    punch(strength: number) {
      clips.play(variant("ball", 4), city, 0.62 * strength, between(-0.1, 0.1), between(0.5, 0.6));
      clips.play(variant("step", 8), city, 0.34 * strength, between(-0.1, 0.1), between(0.62, 0.74));
    },
    shot(at: Listener, origin: Point, gun: EquipmentId | null) {
      const d = distance(at, origin);
      clips.play(variant("shot", 2), city, (gun === "arp" ? 0.85 : 0.7) / (1 + d * 0.056), pan(at, origin), between(0.94, 1.05) * (gun === "arp" ? 0.8 : gun === "law-19-switch" ? 1.08 : 1));
      quietUntil = ctx.currentTime + 6;
    },
  };
}

/** A few spatial updates a second. Audio time, not the sped-up sandbox clock, spaces the events. */
export function createStreetSound(sound: CitySound, nearby: (x: number, z: number, radius: number) => Point[]) {
  let streets: ReturnType<typeof streetSounds> | undefined;
  let listener: Listener | undefined;
  return {
    update(at: Listener, world: StreetActivity) {
      listener = at;
      const out = sound.outputs;
      if (!out || !out.ctx.createStereoPanner || typeof OfflineAudioContext === "undefined") {
        // Remember the right opening track even before the first sandbox tap.
        sound.music(districtAt(at.x, at.z).id, 0.42);
        return;
      }
      // A score-only start needs no street buffers. Enabling either bus later
      // joins the activity in progress without restarting the media element.
      let line = false;
      if (streets || out.city.gain.value > 0.001 || out.chatter.gain.value > 0.001) {
        streets ??= streetSounds(out, sound.signal);
        line = streets.update(at, blockAt(at, nearby(at.x, at.z, 25)), sound.cruising, world);
      }
      const volume = at.scene === "arrival" ? 0.68 : at.scene === "reading" ? 0.19 :
        at.scene === "combat" ? 0.27 : line || at.room ? 0.31 : 0.42;
      sound.music(districtAt(at.x, at.z).id, volume);
    },
    footstep(strength: number) { if (sound.outputs) streets?.footstep(strength); },
    punch(strength: number) { if (sound.outputs) streets?.punch(strength); },
    shot(origin: Point, gun: EquipmentId | null = null) { if (sound.outputs && listener) streets?.shot(listener, origin, gun); },
  };
}
