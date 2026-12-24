import { test, expect, type Page, type CDPSession } from "@playwright/test";

// Player controller preview (strip.html, default walk mode, NPCs from the living simulation): a temporary avatar driven by the
// on-screen touch stick, colliding with the map, followed by the camera, walking up to a real
// door and using the engine there. Chromium sends genuine touch events through CDP.

const LIL_JAYS_FRONT = 0.06; // z of Lil Jay's front wall (cityMap WALLS "lil-jays")

/** Opens strip.html. On the main menu it resumes the saved game if there is one, else starts a new one
 *  (past the arrival shot and Cuzzo's message, which strip-opening.spec.ts covers). */
async function ready(page: Page, query = "") {
  await page.goto("strip.html" + query);
  await page.waitForFunction(() => !!(window as any).__app);
  if (await page.evaluate(() => (window as any).__app.phase === "menu")) {
    const resume = page.locator("#menu button.secondary");
    if (await resume.count()) await resume.click();
    else {
      await page.locator("#menu button.primary").click();
      if (!query.includes("open-city")) await page.locator(".story-title .skip").click({ timeout: 180_000 });
      if (!query.includes("open-city")) await page.locator(".story-message .go").click();
    }
  }
  await page.waitForFunction(
    () => (window as any).__app?.phase === "playing" && !document.querySelector("#progress") && (window as any).__strip?.walk?.avatarLoaded(),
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

/** Turn to a known yaw without changing pitch. */
async function aimCamera(page: Page, yaw: number) {
  const canvas = (await page.locator("#strip").boundingBox())!;
  const current = (await player(page)).cam.yaw;
  const delta = Math.atan2(Math.sin(current - yaw), Math.cos(current - yaw));
  const dx = delta * Math.max(320, canvas.width) / (2.6 * Math.PI);
  const x = canvas.x + canvas.width / 2 - dx / 2;
  const y = canvas.y + canvas.height * 0.35;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: 8 });
  await page.mouse.up();
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));
  await expect.poll(async () => Math.cos((await player(page)).cam.yaw - yaw)).toBeGreaterThan(0.999);
}

test("walk and run with the touch stick, collide with a wall, camera follows and stays out of buildings, then use Lil Jay's", async ({ page }) => {
  test.setTimeout(420_000);
  // The sandbox campaign: the same city and engine, never saved.
  await ready(page, "?sandbox");
  const storageBefore = await page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort()));
  const start = await player(page);
  expect(start.motion).toBe("idle");
  expect(start.anim).toBe("idle");
  // The player is the MC on Astra's body (owner 2026-12-18), one complete model in his outfit.
  expect(await page.evaluate(() => (window as any).__strip.walk.avatarModel())).toContain("astra/mc.glb");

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

  // Keep going past Lil Jay's open door (nothing to press there: you walk in) to the wall beside it.
  await stick.hold(0, 0.6);
  await page.waitForFunction(() => (window as any).__strip.walk.player().x < -1.6, null, { timeout: 120_000 });
  await stick.release();
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "idle", null, { timeout: 30_000 });
  const shop = page.locator('[data-anchor="reservoir.lil-jays"]:visible');
  await expect(shop).toHaveCount(0);

  // Face north first so the camera-relative stick keeps pushing into the front wall.
  await aimCamera(page, Math.PI);
  await stick.hold(0, 0.7);
  const wallStop = LIL_JAYS_FRONT + 0.3;
  await expect.poll(async () => (await player(page)).z, { timeout: 30_000 }).toBeLessThan(wallStop + 0.02);
  expect((await player(page)).z).toBeGreaterThanOrEqual(wallStop - 0.01);
  await stick.release();
  await page.waitForFunction(() => (window as any).__strip.walk.player().motion === "idle");

  // Aim south while standing by the wall. The unobstructed camera position would be inside the store.
  await aimCamera(page, 0);
  const { x, z, cam } = await player(page);
  const horizontal = Math.cos(0.34) * cam.distance; // The horizontal drag leaves the default pitch unchanged.
  const clearX = x - Math.sin(cam.yaw) * horizontal;
  const clearZ = z - Math.cos(cam.yaw) * horizontal;
  expect(clearX).toBeGreaterThan(-4.04);
  expect(clearX).toBeLessThan(4.79);
  expect(clearZ).toBeGreaterThan(-10.05);
  expect(clearZ).toBeLessThan(LIL_JAYS_FRONT);
  expect(1.45 + Math.sin(0.34) * cam.distance).toBeLessThan(7.5);
  expect(cam.z, JSON.stringify(cam)).toBeGreaterThan(LIL_JAYS_FRONT);
  expect(cam.shown).toBeLessThan(1);

  await page.evaluate(() => (window as any).__strip.session.skip(1440));
  // Inside, up to the counter (strip-store.spec.ts walks in from the street).
  await page.evaluate(() => (window as any).__strip.walk.stepTo({ x: 0, z: -5, heading: Math.PI }));
  await aimCamera(page, Math.PI);
  await stick.hold(0, 0.7);
  await expect.poll(async () => (await player(page)).z, { timeout: 90_000 }).toBeLessThan(-6);
  await stick.release();
  expect((await player(page)).nearby).toContain("reservoir.lil-jays");
  // The counter is always offered; Mr. Lewis behind it takes the main prompt and it gets its own button.
  await expect(shop).toHaveText("Shop · Lil Jay's Market");
  // Use it: the engine's arrival runs and its real actions show.
  await shop.click();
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

test("the temporary connector leads east out of the Reservoir across Downtown's reserve, which is solid beside it", async ({ page }) => {
  test.setTimeout(420_000);
  await ready(page, "?sandbox");
  const title = page.locator("#game h1");
  await expect(title).toHaveText(/Reservoir/i);
  const stick = await makeStick(page);
  // Face east along Lil Bit Lane and run onto the connector (docs/CITY_GEOGRAPHY.md).
  await aimCamera(page, Math.PI / 2);
  await stick.hold(0, 1);
  await page.waitForFunction(() => (window as any).__strip.walk.player().x > 36, null, { timeout: 180_000 });
  await stick.release();
  await expect(title).toHaveText(/Downtown/i);
  // Off the corridor Downtown is a reserve: pushing north stops at its edge.
  await aimCamera(page, Math.PI);
  await stick.hold(0, 0.8);
  await expect.poll(async () => (await player(page)).z, { timeout: 60_000 }).toBeLessThan(0.3);
  await page.waitForTimeout(1500);
  expect((await player(page)).z).toBeGreaterThan(0.1); // corridor edge z -0.1, player radius 0.3
  await stick.release();
});

test("pins point the way in walk mode; they never teleport the player", async ({ page }) => {
  test.setTimeout(300_000);
  // Past the opening, where the player starts facing Lil Jay's (the opening turns them south).
  await ready(page, "?playtest=open-city");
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
  await page.evaluate(() => (window as any).__strip.session.skip(1440));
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
  await page.evaluate(() => { const s = (window as any).__strip, q = s.sim.getNpc("quanny"); s.walk.face(q.x, q.z); });
  const stick = await makeStick(page);
  await stick.hold(0, 0.5);
  await page.waitForFunction(() => (window as any).__strip.walk.offeredPerson() === "quanny", null, { timeout: 120_000 });
  await stick.release();
  // Gameplay names the prompt (his authored scene or business comes first, then a greeting).
  const quannyPrompt = page.locator('#prompt[data-person="quanny"]');
  await expect(quannyPrompt).toHaveText(/· Quanny$/);
  await quannyPrompt.click();
  const card = page.locator(".place.person");
  await expect(card.locator("h2")).toHaveText("Quanny");
  // His authorized portrait, as gameplay's dialogue contract resolves it, beside his name.
  const face = card.locator('header .portrait[data-portrait="quanny"] img');
  await expect(face).toHaveAttribute("src", /assets\/characters\/quanny\/quanny-/);
  await expect.poll(() => face.evaluate((i: HTMLImageElement) => i.complete && i.naturalWidth > 0), { timeout: 30_000 }).toBe(true);
  // He stops to talk: the simulation pauses his routine for the conversation.
  expect(await page.evaluate(() => (window as any).__strip.sim.getNpc("quanny").goal.activity)).toBe("player_talk");
  // A Hero's authored content, never a blanket dialogue verb.
  await expect(card.locator('.act[data-command="socialize"]')).toHaveCount(0);
  await card.locator('.act[data-command^="location:"]:not([disabled])').first().click();
  await expect(card.locator(".result")).toContainText("Quanny");
  await card.locator(".close").click();
  expect(await page.evaluate(() => (window as any).__strip.sim.getNpc("quanny").goal.activity)).not.toBe("player_talk");
});

// Use isolated browser fixtures so the race does not depend on the campaign clock or frame rate.
async function placeConversationPair(page: Page, quannyOffset: number, lewisOffset: number) {
  await page.evaluate(([quannyOffset, lewisOffset]) => {
    const { sim, walk } = (window as any).__strip;
    const player = walk.player();
    Object.assign(sim.getNpc("quanny"), { x: player.x + quannyOffset, z: player.z });
    Object.assign(sim.getNpc("mr-lewis"), { x: player.x + lewisOffset, z: player.z });
    return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }, [quannyOffset, lewisOffset]);
}

for (const input of ["pointer", "Space"] as const) {
  test(`conversation keeps the pressed Quanny target when Lewis moves closer (${input})`, async ({ page }) => {
    test.setTimeout(300_000); // the city alone can take ready()'s 180 s to load under software rendering
    // Through the main menu like every other campaign test: ?dev alone no longer skips it.
    await ready(page, "?dev");
    await page.evaluate(() => (window as any).__strip.session.skip(1440));
    const prompt = page.locator("#prompt");
    await placeConversationPair(page, 1.2, 8);
    await expect(prompt).toHaveAttribute("data-person", "quanny");
    await expect(prompt).toBeEnabled();

    if (input === "pointer") {
      const box = (await prompt.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
    } else {
      await prompt.focus();
      await page.keyboard.down(input);
    }
    // Quanny is still in interaction range, but Lewis is now nearer.
    await placeConversationPair(page, 1.2, 0.8);
    const displayed = await prompt.getAttribute("data-person");
    if (input === "pointer") await page.mouse.up();
    else await page.keyboard.up(input);

    await expect(page.locator(".place.person:visible")).toHaveAttribute("data-person", "quanny");
    expect(displayed).toBe("quanny");
  });
}

test("conversation cancels when the pressed NPC leaves range", async ({ page }) => {
  test.setTimeout(300_000); // the city alone can take ready()'s 180 s to load under software rendering
  await ready(page, "?dev");
  await page.evaluate(() => (window as any).__strip.session.skip(1440));
  const prompt = page.locator("#prompt");
  await placeConversationPair(page, 1.2, 8);
  await expect(prompt).toHaveAttribute("data-person", "quanny");
  await expect(prompt).toBeEnabled();
  await prompt.focus();
  await page.keyboard.down("Space");
  await placeConversationPair(page, 8, 0.8);
  await page.keyboard.up("Space");

  const card = page.locator(".place.person:visible");
  await expect(card).toHaveCount(0);
  await expect(prompt).toHaveAttribute("data-person", "mr-lewis");
  await expect(prompt).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(card).toHaveAttribute("data-person", "mr-lewis");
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
  // Held: still playing well past the clip's 3 s (in game time: headless frames are slow and capped,
  // so the wall clock says nothing about how far the clip got), the Law-19 out.
  await page.waitForFunction(() => ((window as any).__strip.walk.avatarOneShotTime() ?? 0) > 4.5, null, { timeout: 120_000 });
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
