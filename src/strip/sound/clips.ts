import { audioFile } from "./score";
import cues from "./cues.json";

export type Bed = keyof typeof cues.beds;
export type Voice = keyof typeof cues.voices;
export type Detail = keyof typeof cues.details;
type Bank = keyof typeof cues;

/** Some MP3 decoders (including WebKit's) leave the 1,105 samples of encoder/decoder delay
 * in place. Test the actual decoded length against the end of the last cue plus the export
 * guard, so the first footfall and every loop after it line up with either decoder. */
export function leadIn(bank: Bank, seconds: number) {
  const [offset, duration] = Object.values(cues[bank]).at(-1)!;
  const guard = bank === "beds" ? 0.355 : 0.135;
  return seconds - (offset + duration + guard) > 0.03 ? 1105 / 24000 : 0;
}

/** Decode the three small mono banks at modest rates. Decoding on the output context would
 * inflate every sample to the phone's hardware rate. The stereo score never comes through here. */
async function load(bank: Bank, signal: AbortSignal) {
  const response = await fetch(audioFile(bank), { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.arrayBuffer();
  const decoder = new OfflineAudioContext(1, 1, bank === "details" ? 24000 : 16000);
  return decoder.decodeAudioData(data);
}

export function gain(ctx: AudioContext, to: AudioNode, value = 1) {
  const node = ctx.createGain();
  node.gain.value = value;
  node.connect(to);
  return node;
}

/** Only schedule automation when the target moves. */
const last = new WeakMap<AudioParam, number>();
export function ease(param: AudioParam, value: number, now: number, seconds = 0.12) {
  if (last.get(param) === value) return;
  last.set(param, value);
  param.setTargetAtTime(value, now, seconds);
}

export function createClips(ctx: AudioContext, signal: AbortSignal, beds: Record<Bed, GainNode>) {
  const buffers = new Map<Bank, { buffer: AudioBuffer; lead: number }>();
  const playing = new Set<AudioBufferSourceNode>();

  function loop(key: Bed, buffer: AudioBuffer, lead: number) {
    const [offset, length] = cues.beds[key], start = offset + lead;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = start;
    src.loopEnd = start + length;
    // The street may have been running for a while on a slow connection.
    const fade = gain(ctx, beds[key], 0);
    fade.gain.setTargetAtTime(1, ctx.currentTime, 0.24);
    src.connect(fade);
    src.start(0, start + Math.random() * length);
    playing.add(src);
  }
  for (const bank of Object.keys(cues) as Bank[]) {
    void load(bank, signal).then((buffer) => {
      if (signal.aborted) return;
      const lead = leadIn(bank, buffer.duration);
      buffers.set(bank, { buffer, lead });
      if (bank === "beds") for (const key of Object.keys(beds) as Bed[]) loop(key, buffer, lead);
    }).catch((error) => {
      if (!signal.aborted) console.warn(`Couldn't play ${bank}`, error);
    });
  }
  signal.addEventListener("abort", () => {
    for (const source of playing) { source.stop(); source.disconnect(); }
    playing.clear();
    buffers.clear();
  }, { once: true });

  function play(key: Detail | Voice, to: AudioNode, level: number, pan = 0, rate = 1, delay = 0, endPan = pan) {
    const voice = key in cues.voices;
    const bank = buffers.get(voice ? "voices" : "details");
    if (!bank || level <= 0 || playing.size >= 24) return;
    const [offset, length] = voice ? cues.voices[key as Voice] : cues.details[key as Detail];
    const when = ctx.currentTime + delay;
    const src = ctx.createBufferSource(), panner = ctx.createStereoPanner();
    src.buffer = bank.buffer;
    src.playbackRate.value = rate;
    panner.pan.setValueAtTime(pan, when);
    if (endPan !== pan) panner.pan.linearRampToValueAtTime(endPan, when + length / rate);
    const volume = gain(ctx, to, level);
    src.connect(panner).connect(volume);
    playing.add(src);
    src.onended = () => {
      playing.delete(src);
      src.disconnect();
      panner.disconnect();
      volume.disconnect();
    };
    src.start(when, offset + bank.lead, length);
  }
  return { play, ready: (key: Bank) => buffers.has(key) };
}
