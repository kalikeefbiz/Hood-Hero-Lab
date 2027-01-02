import { test, expect } from "@playwright/test";

// Lil Bit Lane with no mission, on strip.html?sandbox&block: somebody asks where you're from, you say something back,
// and a fistfight runs to its end and is remembered.

test("the block: asked where you're from, then hands, and the block remembers", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&block&came=fight&crowd=8");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const street = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const mode = () => street((s) => s.street.mode);
  // Nobody looks at the picture here, and software drawing would stretch a ten-second fight past a minute.
  await street((s) => { s.renderer.render = () => {}; });
  const ap = await street((s) => s.session.state.ap);

  await street((s) => s.street.askNow());
  await expect.poll(mode, { timeout: 60_000 }).toBe("waiting");
  await page.evaluate(() => { Math.random = () => 0.9; });
  // They came to fight, and it shows. Saying where you’re from never talks them out of it.
  await expect(page.locator(".street-card em")).toHaveText("Hands already out");
  await page.getByRole("button", { name: /Back Street/ }).click();
  await page.getByRole("button", { name: "Put your hands up" }).click({ timeout: 20_000 });
  await expect(page.locator(".fist-pad")).toBeVisible();
  await expect(page.locator("#prompt")).toBeHidden();
  // Hands stay down: they lose.
  await expect.poll(mode, { timeout: 120_000 }).not.toBe("fighting");
  await expect(page.locator(".fist-pad")).toBeHidden();
  await expect.poll(mode, { timeout: 30_000 }).toBe("idle");
  const after = await street((s) => ({ street: s.session.state.neighbors.street, ap: s.session.state.ap, status: s.session.player.status }));
  expect(after.street.known).toContain("reservoir");
  expect(["lost-fight", "broken-up", "jumped", "tired-out"]).toContain(after.street.deeds.at(-1).deed);
  // Two on one can end in the hospital.
  if (after.status === "active") expect(after.ap).toBe(ap);
  // They came to fight, not to rob: nothing is taken.
  expect(after.street.flag ?? "worn").toBe("worn");
});

test("the block: swing on somebody, get pulled apart, go back in, and find them again", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&block&came=fight&crowd=8");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const street = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const mode = () => street((s) => s.street.mode);
  await street((s) => { s.renderer.render = () => {}; });
  // They walk up; this time the player doesn't wait to be asked twice.
  await street((s) => s.street.askNow());
  await expect.poll(mode, { timeout: 60_000 }).toBe("waiting");
  await page.evaluate(() => { Math.random = () => 0.9; });
  await page.getByRole("button", { name: /Back Street/ }).click();
  await page.getByRole("button", { name: "Put your hands up" }).click({ timeout: 20_000 });
  const who = await street((s) => s.street.person.id);
  await street((s) => { s.street.fight.end = "broken-up"; });
  await page.getByRole("button", { name: "Swing on them again" }).click({ timeout: 20_000 });
  await expect.poll(mode).toBe("fighting");
  await street((s) => { s.street.fight.end = "broken-up"; });
  await page.getByRole("button", { name: "Walk off" }).click({ timeout: 20_000 });
  await expect.poll(mode).toBe("idle");
  // Still the same person, and still out there.
  expect((await street((s) => s.street.beef)).id).toBe(who);
  await expect(page.locator("#prompt")).toContainText("Finish it", { timeout: 20_000 });
  await page.locator("#prompt").click();
  await page.getByRole("button", { name: /Run it back/ }).click();
  await expect.poll(mode, { timeout: 20_000 }).toBe("fighting");
  expect((await street((s) => s.street.person)).id).toBe(who);
});

test("the block: a gun comes out, they have one too, and it ends", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&block&came=fight&crowd=8&gun=law-19");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const street = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const mode = () => street((s) => s.street.mode);
  await street((s) => { s.renderer.render = () => {}; });
  await street((s) => s.street.askNow());
  await expect.poll(mode, { timeout: 60_000 }).toBe("waiting");
  await page.getByRole("button", { name: "Pull your gun" }).click();
  await expect.poll(mode).toBe("gun");
  await street((s) => { s.street.gunpoint = "reaches"; });
  const had = await street((s) => s.session.firearmOf().loaded);
  await page.locator('[data-combat="fire"]').click();
  await expect.poll(() => street((s) => s.session.firearmOf().loaded)).toBeLessThan(had);
  // Left alone it ends by itself: somebody drops, runs out, or runs.
  await expect.poll(mode, { timeout: 150_000 }).not.toBe("gun");
  const after = await street((s) => ({ drawn: s.session.firearmOf().drawn, deeds: s.session.state.neighbors.street.deeds.map((d: any) => d.deed), calls: s.session.state.police?.calls.filter((c: any) => c.closed === null).length ?? 0 }));
  expect(after.drawn).toBe(false);
  expect(after.deeds).toContain("pulled-gun");
  expect(after.calls).toBeLessThanOrEqual(3);
});

// #354: a round stops somebody and they limp after; going down leaves their own body on the ground.
test("the block: somebody who gets shot is hurt, and goes down as themselves", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&block&came=fight&crowd=8&gun=law-19");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const street = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  await street((s) => { s.renderer.render = () => {}; });
  await street((s) => s.street.askNow());
  await expect.poll(() => street((s) => s.street.mode), { timeout: 60_000 }).toBe("waiting");
  const id = await street((s) => s.street.person.id);
  await page.getByRole("button", { name: "Pull your gun" }).click();
  await expect.poll(() => street((s) => s.street.mode)).toBe("gun");
  await street((s) => { s.street.gunpoint = "stands"; });
  let hurt = 0;
  await expect(async () => {
    await page.locator('[data-combat="fire"]').click({ timeout: 1000 }).catch(() => {});
    hurt = Math.max(hurt, await street((s) => (s.street.person ? s.living.hurtOf(s.street.person.id) : 0)));
    if (await street((s) => s.session.firearmOf().loaded === 0)) await page.locator('[data-combat="reload"]').click({ timeout: 1000 }).catch(() => {});
    expect(await street((s) => s.living.down.length)).toBe(1);
  }).toPass({ timeout: 90_000, intervals: [300] });
  expect(hurt).toBeGreaterThan(0);
  const body = () => street((s) => { const d = s.living.down[0]; return { id: d.id, way: d.avatar.down, head: d.avatar.boneWorld("head").y }; });
  expect((await body()).id).toBe(id);
  expect(["back", "front", "crumple", "curl"]).toContain((await body()).way);
  await expect.poll(async () => (await body()).head, { timeout: 40_000 }).toBeLessThan(0.45);
  // One body, not two: the street let go of them.
  expect(await street((s) => s.living.crowd.walkers.some((w: any) => w.id === s.living.down[0].id))).toBe(false);
});

test("the block: call your people over somebody, and they get in it", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&block&came=fight&crowd=8&set");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const street = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  const mode = () => street((s) => s.street.mode);
  await street((s) => { s.renderer.render = () => {}; });
  await street((s) => s.street.askNow());
  await expect.poll(mode, { timeout: 60_000 }).toBe("waiting");
  await page.evaluate(() => { Math.random = () => 0.9; });
  await page.getByRole("button", { name: /Back Street/ }).click();
  await page.getByRole("button", { name: "Put your hands up" }).click({ timeout: 20_000 });
  await street((s) => { s.street.fight.end = "broken-up"; });
  await page.getByRole("button", { name: "Walk off" }).click({ timeout: 20_000 });
  await page.getByRole("button", { name: "Call your people" }).click({ timeout: 20_000 });
  const far = () => street((s) => { const me = s.walk.player(), all = s.street.backup; return all.length ? Math.max(...all.map((m: any) => Math.hypot(m.x - me.x, m.z - me.z))) : 99; });
  await expect.poll(far, { timeout: 60_000 }).toBeLessThan(3);
  // Somebody with a name may be standing closer. Whoever this is about still comes first.
  await expect(async () => {
    await street((s) => { const b = s.street.beef, w = s.living.sim.getStreetCrowd().getStreetPeople().find((o: any) => o.id === b.id); s.walk.standNear(w.x, w.z, 1.5); });
    await page.getByRole("button", { name: /Finish it/ }).click({ timeout: 1500 });
  }).toPass({ timeout: 40_000 });
  await page.getByRole("button", { name: /Swing on them/ }).click();
  await expect.poll(() => street((s) => s.street.fight?.allies.length ?? 0), { timeout: 30_000 }).toBeGreaterThan(0);
  await street((s) => { s.street.fight.end = "won"; });
  await expect.poll(mode, { timeout: 90_000 }).toBe("idle");
  expect(await street((s) => s.session.state.neighbors.street.deeds.at(-1).deed)).toBe("brought-set");
  await expect.poll(() => street((s) => s.street.backup.length), { timeout: 60_000 }).toBe(0);
});

test("Rio Gabriel: nobody cares who you are, only what is in your pocket", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&block&at=rio&came=check&crowd=8");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const street = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  await street((s) => { s.renderer.render = () => {}; });
  expect(await street((s) => s.street.ground)).toMatchObject({ hood: "rio", crews: ["angels"] });
  await street((s) => s.street.askNow());
  await expect.poll(() => street((s) => s.street.mode), { timeout: 60_000 }).toBe("waiting");
  await page.evaluate(() => { Math.random = () => 0.9; });
  await page.getByRole("button", { name: /from the Westside/ }).click();
  // The bandana is an Angels color. Put up, it stops being anybody's business, and no one here asks again.
  await page.getByRole("button", { name: /put it up/ }).click({ timeout: 20_000 });
  const name = await street((s) => s.session.state.neighbors.street);
  expect(name.flag).toBe("put-up");
  expect(name.known).toEqual(["rio"]);
  expect(name.deeds.every((d: any) => d.hood === "rio")).toBe(true);
});
