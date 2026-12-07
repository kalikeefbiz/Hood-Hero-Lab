import { test, expect, type Page, type CDPSession } from "@playwright/test";

// Player controller preview (strip.html, default walk mode, NPCs from the living simulation): a temporary avatar driven by the
// on-screen touch stick, colliding with the map, followed by the camera, walking up to a real
// door and using the engine there. Chromium sends genuine touch events through CDP.

const LIL_JAYS_FRONT = 0.95; // z of Lil Jay's front wall (cityMap WALLS "lil-jays")

async function ready(page: Page, query = "") {
  await page.goto("strip.html" + query);
  await page.waitForFunction(
    () => !document.querySelector("#progress") && (window as any).__strip.walk?.avatarLoaded(),
    null,
    { timeout: 180_000 },
  );
}
const player = (page: Page) => page.evaluate(() => {
  const w = (window as any).__strip.walk;
  const p = w.player();
  return { x: p.x, z: p.z, motion: p.motion, nearby: p.nearby.map((a: any) => a.id), anim: w.avatarState(), offered: w.offered(), cam: w.camera() };
});

/** A finger on the stick: angle in degrees (0 = up/forward, 90 = right), fraction of full tilt. */
async function makeStick(page: Page) {
  const pad = (await page.locator("#pad").boundingBox())!;
  const cx = pad.x + pad.width / 2, cy = pad.y + pad.height / 2, r = pad.width / 2;
  let cdp: CDPSession | null = null;
  try { cdp = await page.context().newCDPSession(page); } catch { cdp = null; }
  const at = (deg: number, tilt: number) => {
    const a = (deg * Math.PI) / 180;
    return { x: cx + Math.sin(a) * r * tilt, y: cy - Math.cos(a) * r * tilt };
  };
  let down = false;
  return {
    async hold(deg: number, tilt: number) {
      const p = at(deg, tilt);
      if (cdp) {
        await cdp.send("Input.dispatchTouchEvent", { type: down ? "touchMove" : "touchStart", touchPoints: [{ x: p.x, y: p.y, id: 1 }] });
      } else {
        if (!down) { await page.mouse.move(cx, cy); await page.mouse.down(); }
        await page.mouse.move(p.x, p.y);
      }
      down = true;
    },
    async release() {
      if (!down) return;
      if (cdp) await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      else await page.mouse.up();
      down = false;
    },
  };
}

test("walk and run with the touch stick, collide with a wall, camera follows and stays out of buildings, then use Lil Jay's", async ({ page }) => {
  test.setTimeout(420_000);
  // The sandbox campaign: the same city and engine, never saved.
  await ready(page, "?sandbox");
  const storageBefore = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));
  const start = await player(page);
  expect(start.motion).toBe("idle");
  expect(start.anim).toBe("idle");
  // The player is the MC, one complete model in his approved outfit.
  expect(await page.evaluate(() => (window as any).__strip.walk.avatarModel())).toContain("protagonist-mc/protagonist-mc.glb");

  const stick = await makeStick(page);

  // Walk forward (the camera starts behind the player, looking west along Lil Bit Lane).
  await stick.hold(0, 0.55);
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "walk", null, { timeout: 30_000 });
  expect((await player(page)).anim).toBe("walk");

  // Push to the edge: run.
  await stick.hold(0, 1);
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "run", null, { timeout: 60_000 });
  expect((await player(page)).anim).toBe("run");

  // Let go mid-run: the run-out (Stop) plays over the deceleration, then he stands.
  await stick.release();
  await page.waitForFunction(() => (window as any).__strip.walk.avatarOneShot() === "stop", null, { timeout: 30_000 });
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "idle", null, { timeout: 30_000 });
  await stick.hold(0, 1);
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "run", null, { timeout: 60_000 });

  // Keep going until we're in front of Lil Jay's door; the prompt offers it.
  await stick.hold(0, 0.6);
  await page.waitForFunction(() => (window as any).__strip.walk.player().x < 1.0, null, { timeout: 120_000 });
  await stick.release();
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "idle", null, { timeout: 30_000 });
  const atDoor = await player(page);
  expect(atDoor.nearby).toContain("reservoir.lil-jays");
  expect(atDoor.offered).toBe("reservoir.lil-jays");
  // The door is always offered; when someone stands within talking range (Mr. Lewis, Quanny) they
  // take the main prompt and the door gets its own button.
  const door = page.locator('[data-anchor="reservoir.lil-jays"]:visible');
  await expect(door).toHaveText("Go in · Lil Jay's Market");

  // Blocked: push right (north, into the store front) and stay outside the wall.
  await stick.hold(90, 0.7);
  await page.waitForTimeout(4_000);
  const blocked = await player(page);
  expect(blocked.z).toBeGreaterThanOrEqual(LIL_JAYS_FRONT + 0.3 - 0.01);
  await stick.release();

  // Swing the camera round so the store is behind the player: it pulls in instead of going inside.
  const canvas = (await page.locator("#strip").boundingBox())!;
  const y = canvas.height * 0.35;
  await page.mouse.move(canvas.width * 0.25, y);
  await page.mouse.down();
  await page.mouse.move(canvas.width * 0.25 + 150, y, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(1_500);
  const cam = (await player(page)).cam;
  const insideStore = cam.x > -4.04 && cam.x < 4.79 && cam.z > -10.05 && cam.z < LIL_JAYS_FRONT && cam.y < 7.5;
  expect(insideStore, JSON.stringify(cam)).toBe(false);
  expect(cam.shown).toBeLessThan(cam.distance);

  // Use the door: the engine's arrival runs and its real actions show.
  await door.click();
  const card = page.locator(".place:not(.person)");
  await expect(card.locator("h2")).toHaveText("Lil Jay's Market");
  await card.locator(".act[data-command=respondEncounter]:not([disabled])").first().click();
  await expect(card.locator(".result")).toContainText("Quanny");
  for (let i = 0; i < 3; i++) {
    const more = card.locator(".actions > .act[data-command=respondEncounter]:not([disabled])");
    if (!(await more.count())) break;
    await more.first().click();
  }
  await card.locator(".act[data-target=necessities]:not([disabled])").click();
  await expect(card.locator(".result .deltas")).toHaveText("−1 AP · −$16 clean");

  expect(await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()))).toBe(storageBefore);
});

test("pins point the way in walk mode; they never teleport the player", async ({ page }) => {
  test.setTimeout(300_000);
  await ready(page);
  const before = await player(page);
  const pos = await page.evaluate(() => (window as any).__strip.preview.screenOf("reservoir.lil-jays"));
  expect(pos.visible).toBe(true);
  await page.mouse.click(pos.x, pos.y);
  await expect(page.locator(".toast")).toContainText("walk up to it");
  const after = await player(page);
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.01);
  await expect(page.locator(".place:visible")).toHaveCount(0);
  await expect(page.locator("#places")).toBeHidden();
});

test("the Reservoir population lives on the campaign clock; walk up to Quanny and talk to him through the engine", async ({ page }) => {
  test.setTimeout(420_000);
  // The Lab campaign (fresh in a new browser context), with the developer clock lever.
  await ready(page, "?dev");
  const npcs = () => page.evaluate(() => (window as any).__strip.sim.getNpcs().map((n: any) => ({ id: n.id, x: n.x, z: n.z })));
  const first = await npcs();
  // The whole canonical Reservoir cast from gameplay, with Ty Ty and without the retired contact.
  expect(first.length).toBeGreaterThanOrEqual(20);
  expect(first.map((n: any) => n.id)).toContain("ty-ty");
  expect(first.map((n: any) => n.id)).not.toContain("contact-blocks");
  // Skip to the morning commute on the campaign clock (World Clock V3); the simulation follows it.
  const t0 = await page.evaluate(() => (window as any).__strip.session.time.minuteOfDay);
  await page.evaluate(() => (window as any).__strip.dev.skip(120));
  const t1 = await page.evaluate(() => [(window as any).__strip.session.time.minuteOfDay, (window as any).__strip.sim.getClock().minuteOfDay]);
  expect(t1[0]).toBeGreaterThanOrEqual(t0 + 120);
  await page.waitForFunction(() => {
    const s = (window as any).__strip;
    return Math.floor(s.sim.getClock().minuteOfDay) === Math.floor(s.session.time.minuteOfDay);
  }, null, { timeout: 30_000 });
  // People walk while the player stands still.
  const before = await npcs();
  await page.waitForFunction((b: { id: string; x: number; z: number }[]) =>
    (window as any).__strip.sim.getNpcs().some((n: any) => { const a = b.find((f) => f.id === n.id); return a && Math.hypot(n.x - a.x, n.z - a.z) > 0.5; }),
  before, { timeout: 120_000 });

  // Quanny is posted up outside Lil Jay's in the morning; walk toward him until he is offered.
  const stick = await makeStick(page);
  await stick.hold(0, 0.5);
  await page.waitForFunction(() => (window as any).__strip.walk.offeredPerson() === "quanny", null, { timeout: 120_000 });
  await stick.release();
  // Gameplay names the prompt (his authored scene or business comes first, then a greeting).
  await expect(page.locator("#prompt")).toHaveText(/· Quanny$/);
  await page.locator("#prompt").click();
  const card = page.locator(".place.person");
  await expect(card.locator("h2")).toHaveText("Quanny");
  // His authorized portrait, as gameplay's dialogue contract resolves it, beside his name.
  const face = card.locator('header .portrait[data-portrait="quanny"] img');
  await expect(face).toHaveAttribute("src", /assets\/characters\/quanny\/quanny-/);
  await expect.poll(() => face.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0)).toBe(true);
  // He stops to talk: the simulation pauses his routine for the conversation.
  expect(await page.evaluate(() => (window as any).__strip.sim.getNpc("quanny").goal.activity)).toBe("player_talk");
  // A Hero's authored content, never a blanket dialogue verb.
  await expect(card.locator('.act[data-command="socialize"]')).toHaveCount(0);
  await card.locator('.act[data-command^="location:"]:not([disabled])').first().click();
  await expect(card.locator(".result")).toContainText("Quanny");
  await card.locator(".close").click();
  expect(await page.evaluate(() => (window as any).__strip.sim.getNpc("quanny").goal.activity)).not.toBe("player_talk");
});

test("the Lab campaign saves the world with the game and restores it on reload", async ({ page }) => {
  test.setTimeout(420_000);
  await ready(page, "?dev");
  expect(await page.evaluate(() => (window as any).__strip.session.origin)).toBe("fresh");
  // An engine arrest takes someone off the street.
  await page.evaluate(() => (window as any).__strip.dev.arrest("bam"));
  await page.waitForFunction(() => !(window as any).__strip.sim.getNpc("bam"));
  await page.evaluate(() => (window as any).__strip.save("auto"));
  const saved = await page.evaluate(() => ({
    day: (window as any).__strip.session.state.day,
    ids: (window as any).__strip.sim.getNpcs().map((n: any) => n.id).sort(),
  }));
  const envelope = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.endsWith(".auto"))!;
    const v = JSON.parse(localStorage.getItem(key)!);
    return { version: v.version, sim: !!v.state.sim };
  });
  expect(envelope).toEqual({ version: 15, sim: true });
  await ready(page, "?dev");
  const back = await page.evaluate(() => ({
    origin: (window as any).__strip.session.origin,
    restored: (window as any).__strip.living.boot.restoredFromSnapshot,
    day: (window as any).__strip.session.state.day,
    ids: (window as any).__strip.sim.getNpcs().map((n: any) => n.id).sort(),
  }));
  expect(back.origin).toBe("autosave");
  expect(back.restored).toBe(true);
  expect(back.day).toBe(saved.day);
  expect(back.ids).toEqual(saved.ids);
  expect(back.ids).not.toContain("bam");
});

test("?avatar=round5 brings back the Round 5 modular prototype, dressed from gameplay's wardrobe", async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page, "?sandbox&avatar=round5");
  expect(await page.evaluate(() => (window as any).__strip.walk.avatarModel())).toContain("protagonist-male/protagonist-male.glb");
  await page.waitForFunction(() => Object.keys((window as any).__strip.walk.avatarOutfit()).length === 3, null, { timeout: 60_000 });
  expect(await page.evaluate(() => (window as any).__strip.walk.avatarOutfit())).toEqual({
    top: "tee-white", bottom: "jeans-denim-standard", footwear: "court-sneakers-white",
  });
});

test("body-v1 standing still plays a standing fidget, then settles back to idle", async ({ page }) => {
  test.setTimeout(420_000);
  await ready(page, "?sandbox&avatar=body-v1");
  const w = (fn: string) => page.evaluate((f) => (window as any).__strip.walk[f](), fn);
  expect(await w("avatarModel")).toContain("body-male-v1/body_male_v1.glb");
  await page.waitForFunction(() => (window as any).__strip.walk.avatarLoaded(), null, { timeout: 60_000 });
  // A fidget starts within 8-14 s of game time standing still (presentation only). Headless frames are
  // slow and each frame's step is capped at 0.05 s, so game time runs well behind the wall clock.
  await page.waitForFunction(() => /^act:Idle/.test((window as any).__strip.walk.avatarOneShot() ?? ""), null, { timeout: 150_000 });
  expect(await w("avatarState")).toBe("idle");
  await page.waitForFunction(() => (window as any).__strip.walk.avatarOneShot() === null, null, { timeout: 180_000 });
});

test("the MC plays a held draw, lets it go on release, and walking off ends an action", async ({ page }) => {
  test.setTimeout(240_000);
  await ready(page, "?sandbox");
  const w = (fn: string, ...a: unknown[]) => page.evaluate(([f, args]) => (window as any).__strip.walk[f as string](...(args as unknown[])), [fn, a] as const);
  expect(await w("avatarPerform", "noSuchAction")).toBe(false);
  expect(await w("avatarArmed")).toBe(false);
  expect(await w("avatarPerform", "drawTwoHand", true)).toBe(true);
  // Held: still playing well past the clip's 3 s, the Law-19 out.
  await page.waitForTimeout(4500);
  expect(await w("avatarOneShot")).toBe("act:drawTwoHand");
  expect(await w("avatarArmed")).toBe(true);
  await w("avatarRelease");
  await page.waitForFunction(() => (window as any).__strip.walk.avatarOneShot() === null, null, { timeout: 15_000 });
  // Releasing an aim is not holstering: the gun stays out until a holster puts it away.
  expect(await w("avatarArmed")).toBe(true);
  expect(await w("avatarPerform", "holsterTwoHand")).toBe(true);
  // A 3.5 s clip; the city renders slowly in software, so give it room.
  await page.waitForFunction(() => (window as any).__strip.walk.avatarOneShot() === null, null, { timeout: 60_000 });
  expect(await w("avatarArmed")).toBe(false);
  expect(await w("avatarPerform", "drawOneHand", true)).toBe(true);
  await page.keyboard.down("w");
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "walk", null, { timeout: 30_000 });
  await page.waitForFunction(() => !String((window as any).__strip.walk.avatarOneShot() ?? "").startsWith("act:"), null, { timeout: 15_000 });
  await page.keyboard.up("w");
});
