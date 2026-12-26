import type { DistrictId } from "../districts";

const tracks = {
  "water-tower": "Water Tower",
  "back-street": "Back Street",
  cerveza: "Cerveza Boulevard",
  "nawf-ave": "Nawf Ave",
  glass: "Glass & Steel",
};
type Track = keyof typeof tracks;
const themes: Record<DistrictId, Track> = {
  reservoir: "water-tower", south: "back-street", southwest: "back-street", southeast: "back-street",
  rio: "cerveza", nawf: "nawf-ave", downtown: "glass",
};

export const audioFile = (file: string) => `${import.meta.env.BASE_URL}assets/sound/${file}.mp3`;

/** One streaming player for the entire run, including track changes (iOS grants playback per element).
 * Volume goes through Web Audio, since on an iPhone the hardware buttons own HTMLMediaElement.volume. */
export function createScore(ctx: AudioContext, output: AudioNode, changed: () => void) {
  const player = new Audio();
  player.preload = "none";
  const source = ctx.createMediaElementSource(player);
  const fader = ctx.createGain();
  fader.gain.value = 0;
  source.connect(fader).connect(output);

  const failed = new Set<Track>();
  const recent = new Set<Track>();
  let theme: Track | null = null, current: Track | null = null, queued: Track | null = null;
  let themeAt = Infinity, switchAt = 0, level = 0, enabled = false, disposed = false;

  const pick = () => {
    const all = (Object.keys(tracks) as Track[]).filter((t) => !failed.has(t));
    if (all.every((t) => recent.has(t))) {
      recent.clear();
      if (current) recent.add(current);
    }
    const pool = all.filter((t) => !recent.has(t));
    return pool[Math.floor(Math.random() * pool.length)] ?? all[0] ?? null;
  };
  const play = () => {
    if (enabled && current && player.paused) {
      // A blocked play is retried from the next gesture. Never make loading the city depend on audio.
      void player.play().catch(() => {});
    }
  };
  const start = (track: Track | null) => {
    current = track;
    queued = null;
    switchAt = 0;
    if (track) {
      recent.add(track);
      player.pause();
      fader.gain.setValueAtTime(0, ctx.currentTime);
      fader.gain.setTargetAtTime(level, ctx.currentTime, 0.38);
      player.src = audioFile(track);
      play();
    }
    changed();
  };
  const fadeTo = (track: Track | null) => {
    if (!track) return;
    queued = track;
    fader.gain.setTargetAtTime(0, ctx.currentTime, 0.19);
    switchAt = ctx.currentTime + 1;
  };
  player.onended = () => {
    // Leave room for the block between songs.
    queued = pick();
    switchAt = ctx.currentTime + 15 + Math.random() * 14;
    current = null;
    changed();
  };
  player.onerror = () => {
    if (!current || !player.error) return;
    failed.add(current);
    current = null;
    queued = pick();
    switchAt = ctx.currentTime + 3;
    changed();
  };

  return {
    get title() { return current ? tracks[current] : ""; },
    get canSkip() { return !!(current || queued); },
    next() {
      // A deliberate skip shortly after crossing a boundary takes priority.
      themeAt = Infinity;
      if (!current && queued) start(queued);
      else if (!queued) fadeTo(pick());
    },
    enable(on: boolean) {
      enabled = on;
      if (!enabled) player.pause();
      else if (!current && !queued && !failed.size) start(theme ?? "water-tower");
      else play();
    },
    update(district: DistrictId, volume: number) {
      if (disposed) return;
      const t = ctx.currentTime;
      if (level !== volume) {
        level = volume;
        if (!queued) fader.gain.setTargetAtTime(level, t, 0.25);
      }
      if (theme !== themes[district]) {
        theme = themes[district];
        themeAt = t + 4;
      }
      if (!enabled) return;
      // Stay on the new side of a boundary for a few seconds before changing the record.
      if (t >= themeAt) {
        themeAt = Infinity;
        if (current !== theme && !failed.has(theme)) fadeTo(theme);
      }
      if (queued && t >= switchAt) start(queued);
    },
    dispose() {
      disposed = true;
      player.onerror = player.onended = null;
      player.pause();
      player.removeAttribute("src");
      player.load();
      source.disconnect();
      fader.disconnect();
    },
  };
}
