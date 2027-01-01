import { describe, expect, it, vi, afterEach } from "vitest";
import { readFileSync, statSync } from "node:fs";
import { blockAt, chatter, pan, type Listener } from "../strip/sound/block";
import { leadIn } from "../strip/sound/clips";
import { STATIONS } from "../strip/stations";
import cues from "../strip/sound/cues.json";
import { createScore } from "../strip/sound/score";
import { readLevels, SOUND_KEY } from "../strip/sound/settings";

const at = (x: number, z: number, night = false): Listener =>
  ({ x, z, night, rightX: 1, rightZ: 0, room: null, scene: "street" });
const block = (x: number, z: number, night = false) => blockAt(at(x, z, night), []);

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("Stixx City sound", () => {
  it("follows the rendered fixtures, including the flank courts and the overhead line", () => {
    expect(block(6, 2).train).toBeTruthy();
    expect(block(6, 2).court).toBeNull();
    expect(block(66, -301).train).toBeTruthy();
    for (const [x, z] of [[-16, 89], [42, 257], [-26, 275], [83, -186]]) expect(block(x, z).court).toBeTruthy();
    for (const [x, z] of [[-3, 91], [82, 309], [246, 2]]) expect(block(x, z).garage).toBeTruthy();
    expect(block(40, 146).church).toBeTruthy();
    expect(block(242, -43).church).toBeTruthy();
    for (const [x, z] of [[250, 15], [270, -12], [233, 178], [281, -135]]) expect(block(x, z).grill).toBeTruthy();
    expect(block(158, -101).port).toBeTruthy();
    expect(block(83, 34).fountain).toBeTruthy();
    expect(block(83, 34).port).toBeNull();
  });

  it("has a train to hear at every stop in the city", () => {
    for (const s of STATIONS) expect(block(s.x, s.z).train, s.name).toBeTruthy();
  });

  it("shifts from homes to traffic and cools off with the lighting", () => {
    const home = block(-40, 16), downtown = block(119, 20), late = block(-40, 16, true);
    expect(home.avenue).toBeGreaterThan(downtown.avenue);
    expect(downtown.junction).toBeGreaterThan(home.junction);
    expect(home.night).toBe(0);
    expect(late.night).toBeGreaterThan(block(119, 20, true).night);
    expect(late.junction).toBeLessThan(home.junction);
  });

  it("puts voices on the camera's right and left, and keeps empty and fleeing streets quiet", () => {
    const ear = at(5, 2), passer = { x: 7, z: 2 };
    expect(pan(ear, passer)).toBeCloseTo(0.8);
    expect(pan({ ...ear, rightX: -1 }, passer)).toBeCloseTo(-0.8);
    expect(pan(ear, ear)).toBe(0);
    const sparse = blockAt(ear, [passer, { x: 0, z: -8 }, { x: 7, z: 4, scared: 2 }, { x: 55, z: 2 }]);
    expect(sparse.talker).toBeNull();
    expect(sparse.crowd).toBe(0);
    const group = [passer, { x: 9, z: 3 }, { x: 10, z: 2 }];
    const close = blockAt(ear, group), far = blockAt(at(26, 3), group);
    expect(close.talker?.point).toEqual(passer);
    expect(close.crowd).toBeGreaterThan(far.crowd);
    expect(far.talker).toBeNull();
  });

  it("rotates speakers and lines and saves basketball calls for courts", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const next = chatter(), home = block(6, 2), court = block(-16, 89);
    const lines = Array.from({ length: 60 }, () => next(home));
    for (const [i, line] of lines.entries()) {
      expect(line).not.toMatch(/^(sideline[0124]|friends4|block[01])$/);
      expect(lines.slice(Math.max(0, i - 12), i)).not.toContain(line);
      expect(lines[i - 1]?.slice(0, -1)).not.toBe(line.slice(0, -1));
    }
    expect(chatter()(court)).toBe("friends4");
  });

  it("reads only the device preference and handles a blocked or damaged store", () => {
    const getItem = vi.fn(() => JSON.stringify({ muted: true, city: 140, music: "loud", chatter: -5 }));
    vi.stubGlobal("localStorage", { getItem });
    expect(readLevels()).toEqual({ muted: true, city: 100, music: 65, chatter: 0 });
    expect(getItem).toHaveBeenCalledWith(SOUND_KEY);
    getItem.mockReturnValue("bad");
    expect(readLevels().muted).toBe(false);
    getItem.mockImplementation(() => { throw new Error("blocked"); });
    expect(readLevels().music).toBe(65);
  });

  it("keeps the banks mono, padded and below 16 MiB of decoded sound", () => {
    let decoded = 0;
    for (const bank of ["beds", "details", "voices"] as const) {
      const mp3 = readFileSync(`public/assets/sound/${bank}.mp3`);
      // These are CBR MPEG-2 Layer III files with a Xing/Info frame count.
      const info = mp3.indexOf("Info");
      expect(info).toBeGreaterThan(0);
      expect(mp3[info - 13 + 3] >> 6).toBe(3);
      const length = mp3.readUInt32BE(info + 8) * 576 / 24000;
      let end = 0;
      for (const [start, duration] of Object.values(cues[bank])) {
        expect(start).toBeGreaterThan(end + 0.1);
        expect(duration).toBeGreaterThan(0);
        end = start + duration;
      }
      expect(end).toBeLessThan(length);
      expect(leadIn(bank, length)).toBeCloseTo(1105 / 24000, 5);
      expect(leadIn(bank, end + (bank === "beds" ? 0.355 : 0.135))).toBe(0);
      decoded += length * (bank === "details" ? 24000 : 16000) * 4;
    }
    expect(decoded).toBeLessThan(16 * 1024 * 1024);
    expect(Object.keys(cues.voices)).toHaveLength(32);
  });
});

function player() {
  const el = {
    src: "", paused: true, error: false, onerror: null as null | (() => void), onended: null as null | (() => void),
    play: vi.fn(async () => { el.paused = false; }), pause() { el.paused = true; },
    removeAttribute() { el.src = ""; }, load: vi.fn(),
  };
  const node = { connect: () => node, disconnect: vi.fn(), gain: { value: 0, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn() } };
  const ctx = { currentTime: 0, createMediaElementSource: vi.fn(() => node), createGain: () => node };
  vi.stubGlobal("Audio", class { constructor() { return el; } });
  const score = createScore(ctx as unknown as AudioContext, node as unknown as AudioNode, () => {});
  return { ctx, score, el };
}

describe("district score", () => {
  it("streams a theme for each part of town through one player, with time to cross a boundary", () => {
    const { ctx, score, el } = player();
    score.update("reservoir", 0.4);
    expect(el.play).not.toHaveBeenCalled();
    score.enable(true);
    expect(score.title).toBe("Water Tower");
    score.update("downtown", 0.4);
    ctx.currentTime += 3;
    score.update("reservoir", 0.4);
    expect(el.play).toHaveBeenCalledTimes(1);
    for (const [district, file] of [["south", "back-street"], ["southwest", "back-street"], ["southeast", "back-street"],
      ["rio", "cerveza"], ["nawf", "nawf-ave"], ["downtown", "glass"], ["reservoir", "water-tower"]] as const) {
      for (const dt of [0, 4, 1.1]) {
        ctx.currentTime += dt;
        score.update(district, 0.4);
      }
      expect(el.src).toMatch(`assets/sound/${file}.mp3`);
      expect(statSync(`public/assets/sound/${file}.mp3`).size).toBeGreaterThan(1000000);
    }
    expect(ctx.createMediaElementSource).toHaveBeenCalledTimes(1);
    expect(el.play).toHaveBeenCalledTimes(6);
    score.dispose();
    expect(el.src).toBe("");
    expect(el.paused).toBe(true);
  });

  it("leaves a break between records, pauses for Cruise and retires missing songs", () => {
    const { ctx, score, el } = player();
    score.update("rio", 0.4);
    score.enable(true);
    ctx.currentTime = 6;
    score.update("rio", 0.4);
    el.onended!();
    ctx.currentTime = 10;
    score.update("rio", 0.4);
    expect(score.title).toBe("");
    score.enable(false);
    ctx.currentTime = 50;
    score.update("rio", 0.4);
    expect(el.paused).toBe(true);
    score.enable(true);
    score.update("rio", 0.4);
    expect(score.title).not.toBe("Cerveza Boulevard");
    const broken = score.title;
    el.error = true;
    el.onerror!();
    ctx.currentTime += 4;
    score.update("rio", 0.4);
    expect(score.title).toBeTruthy();
    expect(score.title).not.toBe(broken);
  });

  it("lets the listener skip the break and hear the whole rotation without repeats", () => {
    const { ctx, score, el } = player();
    score.update("reservoir", 0.4);
    score.enable(true);
    const heard = new Set([score.title]);
    for (let i = 1; i < 5; i++) {
      el.onended!();
      expect(score.title).toBe("");
      expect(score.canSkip).toBe(true);
      score.next();
      ctx.currentTime += 6;
      score.update("reservoir", 0.4);
      expect(score.title).toBeTruthy();
      heard.add(score.title);
    }
    expect(heard.size).toBe(5);
    expect(el.play).toHaveBeenCalledTimes(5);
  });
});
