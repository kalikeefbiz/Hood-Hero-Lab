// The music on cruise night, made here from nothing (no recording, no sample, nobody's song): four bars of a slow
// boulevard groove rendered once and looped, and the sounds the car and the street make over it.
import { BAR, BEAT } from "./switches";

const RATE = 32000, BARS = 4;
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12);

function noise(ctx: BaseAudioContext, seconds: number) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * seconds), ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
/** One note: up fast, down over `len`. */
function env(ctx: BaseAudioContext, t: number, level: number, len: number, to: AudioNode, attack = 0.004) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(level, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  g.connect(to);
  return g;
}
function tone(ctx: BaseAudioContext, type: OscillatorType, f: number, t: number, len: number, level: number, to: AudioNode, slideTo?: number, attack?: number) {
  const o = ctx.createOscillator();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + Math.min(len, 0.12));
  o.connect(env(ctx, t, level, len, to, attack)); o.start(t); o.stop(t + len + 0.02);
}
function hiss(ctx: BaseAudioContext, src: AudioBuffer, type: BiquadFilterType, f: number, t: number, len: number, level: number, to: AudioNode, slideTo?: number) {
  const n = ctx.createBufferSource(), q = ctx.createBiquadFilter();
  n.buffer = src; q.type = type; q.frequency.setValueAtTime(f, t);
  if (slideTo) q.frequency.exponentialRampToValueAtTime(slideTo, t + len);
  n.connect(q).connect(env(ctx, t, level, len, to)); n.start(t, Math.random() * 0.2); n.stop(t + len + 0.02);
}

/** Bass, one entry per half beat: a note number, or 0 to let it ring. */
const BASS = [[45, 0, 0, 45, 48, 0, 50, 0], [38, 0, 0, 38, 41, 0, 43, 0], [43, 0, 0, 43, 47, 0, 50, 0], [40, 0, 40, 0, 43, 0, 44, 0]];
const CHORDS = [[57, 60, 64, 67], [53, 57, 60, 65], [55, 59, 62, 65], [52, 56, 59, 62]];
/** The high line: [beat, note, beats long]. */
const LEAD: [number, number, number][] = [[2, 76, 1], [3, 79, 0.5], [3.5, 76, 1.4], [6, 74, 0.8], [7, 72, 1.2], [10, 74, 0.7], [11, 77, 0.6], [11.5, 74, 1.4], [14, 71, 0.8], [15, 68, 0.9]];

async function loop(): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(1, Math.round(BARS * BAR * RATE), RATE), air = noise(ctx, 0.6);
  const out = ctx.createDynamicsCompressor(); out.threshold.value = -14; out.ratio.value = 4;
  const level = ctx.createGain(); level.gain.value = 0.7; out.connect(level).connect(ctx.destination);
  const low = ctx.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = 850; low.connect(out);
  const keys = ctx.createBiquadFilter(); keys.type = "lowpass"; keys.frequency.value = 1900; keys.connect(out);
  for (let bar = 0; bar < BARS; bar++) for (let b = 0; b < 4; b++) {
    const t = bar * BAR + b * BEAT;
    if (b % 2 === 0) tone(ctx, "sine", 150, t, 0.34, 0.95, out, 46); else { hiss(ctx, air, "bandpass", 1500, t, 0.2, 0.75, out); hiss(ctx, air, "bandpass", 1900, t + 0.012, 0.12, 0.4, out); }
    if (b === 2) tone(ctx, "sine", 140, t + BEAT * 0.58, 0.26, 0.6, out, 46);
    // A little behind the beat, the way it is played.
    for (const [at, v] of [[0, 0.2], [0.55, 0.13]]) hiss(ctx, air, "highpass", 7500, t + at * BEAT, 0.055, v, out);
  }
  BASS.forEach((bar, n) => bar.forEach((note, i) => {
    if (!note) return;
    const t = n * BAR + (i * BEAT) / 2, len = bar[i + 1] ? BEAT * 0.5 : BEAT * 0.95;
    tone(ctx, "sawtooth", hz(note), t, len, 0.34, low, undefined, 0.012); tone(ctx, "sine", hz(note), t, len, 0.5, out, undefined, 0.012);
  }));
  CHORDS.forEach((notes, n) => { for (const at of [0, 2.5]) for (const note of notes) { tone(ctx, "triangle", hz(note), n * BAR + at * BEAT, at ? 0.8 : 1.5, 0.16, keys); tone(ctx, "sine", hz(note + 12), n * BAR + at * BEAT, 0.7, 0.035, keys); } });
  for (const [beat, note, len] of LEAD) { tone(ctx, "sine", hz(note) * 0.94, beat * BEAT, len * BEAT, 0.17, out, hz(note), 0.04); tone(ctx, "triangle", hz(note) * 0.94, beat * BEAT, len * BEAT, 0.05, out, hz(note), 0.04); }
  return ctx.startRendering();
}

/**
 * The beat and the clock it runs on. Time comes from the sound itself while there is any, so what you see and hear
 * can't drift apart; with no sound to be had, it is an ordinary clock and the round still plays.
 */
export function startGroove() {
  type Ctor = typeof AudioContext;
  const Audio: Ctor | undefined = window.AudioContext ?? (window as unknown as { webkitAudioContext?: Ctor }).webkitAudioContext;
  let ctx: AudioContext | null = null;
  try { ctx = Audio ? new Audio() : null; } catch { /* no sound, still a game */ }
  // Called from a tap, which is what lets a phone make sound.
  void ctx?.resume().catch(() => {});
  const music = ctx?.createGain(), sounds = ctx?.createGain();
  if (ctx) { music!.gain.value = 0.55; sounds!.gain.value = 0.8; music!.connect(ctx.destination); sounds!.connect(ctx.destination); }
  const air = ctx && noise(ctx, 1.5);
  const beat = ctx && loop().catch((e) => { console.error("The music didn’t render", e); return null; });
  let source: AudioBufferSourceNode | null = null, zero: number | null = null, heard = false;
  let raw = 0, seen = 0, seenAt = 0, plain = 0, plainAt = 0, away = false, gone = false;

  const wake = () => { if (heard && !document.hidden) void ctx?.resume().catch(() => {}); };
  const visible = () => {
    away = document.hidden;
    if (away) { plain = ordinary(); plainAt = performance.now(); void ctx?.suspend().catch(() => {}); } else { plainAt = performance.now(); wake(); }
  };
  document.addEventListener("visibilitychange", visible);
  document.addEventListener("pointerdown", wake);
  const ordinary = () => plain + (away ? 0 : (performance.now() - plainAt) / 1000);
  /** The context's clock moves in steps; fill in between them, but never run on when it has stopped. */
  const audible = () => {
    const c = ctx!.currentTime, now = performance.now();
    if (c !== raw) { const guess = seen + (now - seenAt) / 1000; raw = c; seen = Math.abs(guess - c) < 0.03 ? guess + (c - guess) * 0.1 : c; seenAt = now; }
    return seen + Math.min(0.06, (now - seenAt) / 1000);
  };
  const late = () => Math.min(0.3, ctx!.outputLatency || ctx!.baseLatency || 0);
  const live = () => ctx !== null && !gone;

  return {
    get heard() { return heard; },
    /** Start from the top. Resolves once it is running. */
    async begin() {
      const buffer = ctx && (await Promise.race([Promise.all([beat, ctx.resume()]).then(([b]) => b), new Promise<null>((r) => setTimeout(() => r(null), 2500))]).catch(() => null));
      if (gone) return;
      if (buffer && ctx!.state === "running") {
        heard = true;
        source = ctx!.createBufferSource();
        source.buffer = buffer; source.loop = true; source.connect(music!);
        raw = seen = ctx!.currentTime; seenAt = performance.now();
        zero = ctx!.currentTime + 0.15;
        source.start(zero);
      } else { zero = 0.15; plainAt = performance.now(); }
    },
    /** Seconds into the round, as the player hears it. */
    now() { return zero === null ? -1 : heard ? audible() - zero - late() : ordinary() - zero; },
    hit(kind: "front" | "back" | "side", power: number) {
      if (!heard || !live()) return;
      const t = ctx!.currentTime;
      hiss(ctx!, air!, "bandpass", kind === "side" ? 700 : 950, t, 0.24, 0.3 + power * 0.3, sounds!, 260);
      tone(ctx!, "square", kind === "back" ? 74 : 92, t, 0.09, 0.16, sounds!, 48);
    },
    stray() { if (heard && live()) tone(ctx!, "square", 170, ctx!.currentTime, 0.07, 0.12, sounds!, 90); },
    land(power: number) { if (heard && live()) tone(ctx!, "sine", 95, ctx!.currentTime, 0.18, 0.25 + 0.4 * power, sounds!, 38); },
    slam() {
      if (!heard || !live()) return;
      const t = ctx!.currentTime;
      tone(ctx!, "sine", 120, t, 0.5, 0.95, sounds!, 30); hiss(ctx!, air!, "highpass", 1800, t, 0.45, 0.5, sounds!); tone(ctx!, "square", 320, t, 0.16, 0.18, sounds!, 110);
    },
    /** The street: a cheer that rises, or a groan that falls. */
    crowd(good: boolean, loud = 0.4) {
      if (!heard || !live()) return;
      const t = ctx!.currentTime, len = good ? 1.3 : 0.9;
      const n = ctx!.createBufferSource(), q = ctx!.createBiquadFilter(), g = ctx!.createGain();
      n.buffer = air; q.type = "bandpass"; q.Q.value = 1.3;
      q.frequency.setValueAtTime(good ? 700 : 620, t); q.frequency.exponentialRampToValueAtTime(good ? 1250 : 300, t + len * 0.6);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + 0.16); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      n.connect(q).connect(g).connect(sounds!); n.start(t); n.stop(t + len + 0.05);
    },
    dispose() {
      if (gone) return;
      gone = true;
      document.removeEventListener("visibilitychange", visible);
      document.removeEventListener("pointerdown", wake);
      const c = ctx;
      if (!c) return;
      music!.gain.setTargetAtTime(0, c.currentTime, 0.25);
      setTimeout(() => { source?.stop(); void c.close().catch(() => {}); }, 1100);
    },
  };
}
export type Groove = ReturnType<typeof startGroove>;
