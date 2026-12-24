import { test, expect, type Page } from "@playwright/test";

// Lil Jay's Market, the first shop you walk into (docs/INTERIORS.md): off the sidewalk, through the door, up to the
// counter and out again, with no loading screen; locked at night.

const state = (page: Page) => page.evaluate(() => {
  const s = (window as any).__strip, p = s.walk.player();
  return { x: p.x, z: p.z, ap: s.session.state.ap, shop: s.interiors.state()[0], cam: s.walk.camera() };
});

test("walk into Lil Jay's off the street, buy at the counter, and find it locked at night", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("strip.html?sandbox&store&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing" && (window as any).__strip?.walk?.avatarLoaded(), null, { timeout: 180_000 });
  await expect.poll(async () => (await state(page)).shop, { timeout: 60_000 }).toMatchObject({ room: true, drawn: true, cut: true, shut: false });

  // North from the sidewalk. The door opens on its own and nothing asks to be pressed.
  await page.evaluate(() => { const w = (window as any).__strip.walk; w.stepTo({ x: 0, z: 2.4, heading: Math.PI }); w.turnTo(Math.PI); });
  await expect(page.locator('[data-anchor="reservoir.lil-jays"]:visible')).toHaveCount(0);
  await page.keyboard.down("w");
  await expect.poll(async () => (await state(page)).z, { timeout: 60_000 }).toBeLessThan(-0.6);
  expect((await state(page)).shop.swing).toBeGreaterThan(1);
  await expect.poll(async () => (await state(page)).z, { timeout: 60_000 }).toBeLessThan(-6.4);
  await page.waitForTimeout(1000);
  await page.keyboard.up("w");
  // The counter stops you, with the camera still in the room.
  const at = await state(page);
  expect(at.z).toBeGreaterThan(-6.65);
  expect(at.cam.z).toBeLessThan(-0.25);
  expect(at.cam.y).toBeLessThan(3.05);

  await page.locator('[data-anchor="reservoir.lil-jays"]:visible').click();
  const card = page.locator(".place:not(.person)");
  await expect(card.locator("h2")).toHaveText("Lil Jay's Market");
  await card.locator(".act[data-target=necessities]:not([disabled])").click();
  await expect(card.locator(".result .deltas")).toHaveText("−1 AP · −$16 clean");
  expect((await state(page)).ap).toBe(at.ap - 1);

  // Night falls with the player inside: the door still lets them out, then it is locked behind them.
  await page.evaluate(() => { const s = (window as any).__strip; s.preview.panel.hide(); s.session.skip(12 * 60); });
  expect((await state(page)).shop.shut).toBe(false);
  await page.evaluate(() => { const w = (window as any).__strip.walk; w.stepTo({ x: 0, z: -0.8, heading: 0 }); w.turnTo(0); });
  await page.keyboard.down("w");
  await expect.poll(async () => (await state(page)).z, { timeout: 60_000 }).toBeGreaterThan(1.2);
  await page.keyboard.up("w");
  await expect.poll(async () => (await state(page)).shop.shut).toBe(true);
  await page.evaluate(() => { const w = (window as any).__strip.walk; w.stepTo({ x: 0, z: 1.2, heading: Math.PI }); w.turnTo(Math.PI); });
  await expect(page.locator('[data-anchor="reservoir.lil-jays"]:visible')).toHaveText("Closed till morning · Lil Jay's Market");
  await page.keyboard.down("w");
  await page.waitForTimeout(3000);
  await page.keyboard.up("w");
  expect((await state(page)).z).toBeGreaterThan(0.3);
});
