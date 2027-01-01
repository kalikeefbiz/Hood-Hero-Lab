import { expect, test, type Page } from "@playwright/test";
import { SOUND_KEY } from "../src/strip/sound/settings";
import cues from "../src/strip/sound/cues.json" with { type: "json" };

// Observe the real browser graph. No mocked decoding, playback, media clock or gain values.
type Probe = {
  ctx?: AudioContext;
  master?: GainNode;
  meter?: AnalyserNode;
  players: HTMLMediaElement[];
  loops: number[];
  voices: number[];
  banks: number[];
};
declare global { interface Window { soundProbe: Probe } }

async function observe(page: Page) {
  await page.addInitScript(() => {
    const probe: Probe = window.soundProbe = { players: [], loops: [], voices: [], banks: [] };
    const createGain = AudioContext.prototype.createGain;
    AudioContext.prototype.createGain = function () {
      const node = createGain.call(this);
      if (!probe.ctx) {
        probe.ctx = this;
        probe.master = node;
        probe.meter = this.createAnalyser();
        node.connect(probe.meter);
      }
      return node;
    };
    const media = AudioContext.prototype.createMediaElementSource;
    AudioContext.prototype.createMediaElementSource = function (player) {
      probe.players.push(player);
      return media.call(this, player);
    };
    const decode = OfflineAudioContext.prototype.decodeAudioData;
    OfflineAudioContext.prototype.decodeAudioData = function (...args) {
      const result = decode.apply(this, args);
      result.then((b) => probe.banks.push(b.length * b.numberOfChannels * 4), () => {});
      return result;
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      if (this.context instanceof AudioContext) {
        if (this.loop) probe.loops.push(this.loopStart);
        else if (this.buffer?.sampleRate === 16000) probe.voices.push(offset ?? 0);
      }
      if (duration === undefined) start.call(this, when, offset);
      else start.call(this, when, offset, duration);
    };
  });
}
const ready = (page: Page) => page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 200_000 });

test("sound settings on the landing are silent, persistent and separate from saves", async ({ page }) => {
  const audio: string[] = [];
  page.on("request", (r) => { if (r.url().includes("/assets/sound/")) audio.push(r.url()); });
  await page.goto("strip.html");
  const speaker = page.getByRole("button", { name: "Sound settings" });
  await speaker.tap();
  await expect(page.getByRole("slider", { name: "Music" })).toHaveValue("65");
  await page.getByRole("slider", { name: "Music" }).press("Home");
  await expect(page.locator('output[for="sound-music"]')).toHaveText("0%");
  await page.getByRole("button", { name: "Mute all" }).tap();
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), SOUND_KEY))
    .toEqual({ city: 85, music: 0, chatter: 80, muted: true });
  await page.reload();
  await expect(speaker).toHaveAccessibleName("Sound settings, muted");
  await speaker.tap();
  await expect(page.getByRole("slider", { name: "Music" })).toHaveValue("0");
  await expect(page.getByRole("button", { name: "Unmute" })).toBeVisible();
  expect(audio).toEqual([]);
});

test("tap to play the city, change the record, mute, pause, return to Menu", async ({ page }) => {
  test.setTimeout(450_000);
  const errors: string[] = [], files = new Set<string>();
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => { if (r.url().includes("/assets/sound/")) files.add(r.url().split("/").pop()!); });
  await observe(page);
  await page.goto("strip.html?sandbox&crowd=4&sharp=0.5");
  await ready(page);
  // Reuse the initial shadow map on software renderers while exercising the live city and audio.
  await page.evaluate(() => { (window as any).__strip.renderer.shadowMap.autoUpdate = false; });
  expect(files.size).toBe(0);
  await page.locator(".hud #sound-button").tap();
  await expect(page.getByRole("dialog", { name: "Sound" })).toBeVisible();
  await page.waitForFunction(({ count, voiceOffsets }) => {
    const p = window.soundProbe, samples = new Float32Array(2048);
    p.meter?.getFloatTimeDomainData(samples);
    return p.players[0]?.currentTime > 0 && p.loops.length === count && samples.some((v) => Math.abs(v) > 0.001)
      && p.voices.some((s) => voiceOffsets.some((off) => Math.abs(s - off) < 0.05));
  }, { count: Object.keys(cues.beds).length, voiceOffsets: Object.values(cues.voices).map(([start]) => start) }, { timeout: 60_000 });
  const sizes = await page.evaluate(() => window.soundProbe.banks);
  expect(sizes).toHaveLength(3);
  expect(sizes.reduce((a, b) => a + b, 0)).toBeLessThan(16 * 1024 * 1024);
  expect([...files].sort()).toEqual(["beds.mp3", "details.mp3", "voices.mp3", "water-tower.mp3"]);
  await expect(page.locator("#sound-panel .track")).toContainText("Water Tower");
  await page.getByRole("button", { name: "Next track" }).tap();
  await page.waitForFunction(() => {
    const [track] = window.soundProbe.players;
    return !track.src.includes("water-tower") && track.currentTime > 0;
  }, null, { timeout: 30_000 });
  expect(await page.evaluate(() => window.soundProbe.players.length)).toBe(1);
  await page.getByRole("button", { name: "Mute all" }).tap();
  await page.waitForFunction(() => {
    const p = window.soundProbe, samples = new Float32Array(2048);
    p.meter!.getFloatTimeDomainData(samples);
    return p.players[0].paused && p.master!.gain.value < 0.001 && samples.every((v) => Math.abs(v) < 0.001);
  });
  await page.getByRole("button", { name: "Unmute" }).tap();
  await page.getByRole("button", { name: "Close sound settings" }).tap();
  await page.evaluate(() => window.dispatchEvent(new Event("hh:pause")));
  await page.waitForFunction(() => window.soundProbe.ctx!.state === "suspended" && window.soundProbe.players[0].paused);
  await page.evaluate(() => window.dispatchEvent(new Event("hh:resume")));
  await page.waitForFunction(() => window.soundProbe.ctx!.state === "running" && !window.soundProbe.players[0].paused);
  await page.locator("#menu-btn").tap();
  await page.waitForFunction(() => window.soundProbe.ctx!.state === "closed" && !window.soundProbe.players[0].hasAttribute("src"));
  await expect(page.locator("#menu button.primary")).toBeVisible();
  expect(errors).toEqual([]);
});

test("the whole rotation plays without any street bank at City and Chatter zero", async ({ page }) => {
  test.setTimeout(600_000);
  const files = new Set<string>();
  page.on("request", r => {
    if (r.url().includes("/assets/sound/")) files.add(r.url().split("/").pop()!);
  });
  await observe(page);
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    city: 0, chatter: 0, music: 65, muted: false,
  })), SOUND_KEY);
  await page.goto("strip.html?sandbox&crowd=4&sharp=0.5");
  await ready(page);
  await page.evaluate(() => { (window as any).__strip.renderer.shadowMap.autoUpdate = false; });
  await page.locator(".hud #sound-button").tap();
  const played: string[] = [];
  for (let i = 0; i < 5; ++i) {
    if (i) await page.getByRole("button", { name: "Next track" }).tap();
    await page.waitForFunction(previous => {
      const { players, meter } = window.soundProbe;
      const pcm = new Float32Array(2048);
      meter?.getFloatTimeDomainData(pcm);
      return players[0]?.currentTime > 1 && !previous.includes(players[0].src)
        && pcm.some(v => Math.abs(v) > 0.001);
    }, played, { timeout: 90_000 });
    played.push(await page.evaluate(() => window.soundProbe.players[0].src));
  }
  expect([...files].sort()).toEqual(["back-street.mp3", "cerveza.mp3", "glass.mp3", "nawf-ave.mp3", "water-tower.mp3"]);
  expect(await page.evaluate(() => window.soundProbe.banks)).toEqual([]);
});
