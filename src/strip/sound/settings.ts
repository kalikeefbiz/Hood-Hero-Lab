// A listening preference belongs to this device. Nothing here reads or changes a run.
export const SOUND_KEY = "blackhouse.hoodhero-lab.sound.v1";
export const channels = ["music", "city", "chatter"] as const;
export type Levels = { muted: boolean } & Record<typeof channels[number], number>;

export function readLevels(): Levels {
  const levels: Levels = { muted: false, music: 65, city: 85, chatter: 80 };
  try {
    const saved = JSON.parse(localStorage.getItem(SOUND_KEY) ?? "null");
    levels.muted = saved?.muted === true;
    for (const k of channels) if (Number.isFinite(saved?.[k])) levels[k] = Math.max(0, Math.min(100, Math.round(saved[k])));
  } catch { /* Private browsing or a damaged preference. */ }
  return levels;
}

export interface SoundControls {
  adjust(): void;
  next(): void;
  readonly title: string;
  readonly canSkip: boolean;
}

/** One button and sheet for the strip, including the menu before the first sound plays. */
export function mountSoundSettings(sound: () => SoundControls | null) {
  const levels = readLevels();
  const button = document.querySelector<HTMLButtonElement>("#sound-button")!;
  const panel = document.querySelector<HTMLDialogElement>("#sound-panel")!;
  const mute = panel.querySelector<HTMLButtonElement>(".mute")!;
  const song = panel.querySelector<HTMLElement>(".track")!;
  const title = song.querySelector("strong")!;
  const status = song.querySelector("small")!;
  const next = song.querySelector("button")!;
  const sync = () => {
    const silent = levels.muted || channels.every((k) => !levels[k]);
    button.classList.toggle("silent", silent);
    button.setAttribute("aria-label", silent ? "Sound settings, muted" : "Sound settings");
    mute.setAttribute("aria-pressed", String(levels.muted));
    mute.textContent = levels.muted ? "Unmute" : "Mute all";
    // Keep the sliders under the player's finger all the way to zero and between songs.
    const player = sound(), off = levels.muted || !levels.music;
    song.hidden = !player;
    status.textContent = off ? "Music off" : player?.title ? "Now playing" : player?.canSkip ? "Between tracks" : "Music unavailable";
    title.textContent = player?.title || "Stixx City";
    next.disabled = off || !player?.canSkip;
  };
  const change = () => {
    try { localStorage.setItem(SOUND_KEY, JSON.stringify(levels)); } catch { /* These settings still work for this visit. */ }
    sound()?.adjust();
    sync();
  };
  for (const k of channels) {
    const slider = panel.querySelector<HTMLInputElement>(`[name="${k}"]`)!;
    const label = panel.querySelector<HTMLOutputElement>(`output[for="${slider.id}"]`)!;
    label.value = (slider.value = String(levels[k])) + "%";
    slider.oninput = () => {
      levels[k] = slider.valueAsNumber;
      label.value = slider.value + "%";
      change();
    };
  }
  mute.onclick = () => { levels.muted = !levels.muted; change(); };
  next.onclick = () => sound()?.next();
  panel.onkeydown = (e) => e.stopPropagation(); // arrow keys belong to the sliders here
  panel.onclick = (e) => { if (e.target === panel) panel.close(); };
  button.onclick = () => { sync(); panel.showModal(); };
  sync();
  return {
    levels, sync,
    place() {
      const mode = document.querySelector("#game #mode");
      if (mode) mode.after(button);
      else panel.before(button);
    },
  };
}
