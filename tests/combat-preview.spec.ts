import { test, expect } from "@playwright/test";

// combat.html: the MC's combat animation preview. Draw holds the aim with the Law-19 out; Holster
// (two-handed after a two-hand draw) ends it and puts the gun away.
test("combat preview: draw two-handed, hold the aim, holster", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("combat.html");
  await page.waitForFunction(() => (window as any).__combat?.loaded(), null, { timeout: 120_000 });
  await expect(page.locator("#draw2")).toBeEnabled();
  expect(await page.evaluate(() => (window as any).__combat.armed())).toBe(false);
  await page.locator("#draw2").click();
  await page.waitForTimeout(4500);
  expect(await page.evaluate(() => (window as any).__combat.oneShot())).toBe("act:drawTwoHand");
  expect(await page.evaluate(() => (window as any).__combat.armed())).toBe(true);
  await expect(page.locator("#status")).toHaveText("Aiming · two hands");
  await page.locator("#holster").click();
  expect(await page.evaluate(() => (window as any).__combat.oneShot())).toBe("act:holsterTwoHand");
  await page.waitForFunction(() => (window as any).__combat.oneShot() === null, null, { timeout: 15_000 });
  expect(await page.evaluate(() => (window as any).__combat.armed())).toBe(false);
  await expect(page.locator("#status")).toHaveText("Ready. Try Draw.");
});

// Moving off with the gun out ends the aim but keeps the Law-19 in hand (armed walk/run), until
// a holster puts it away.
test("combat preview: draw one-handed, walk off armed, holster", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("combat.html");
  await page.waitForFunction(() => (window as any).__combat?.loaded(), null, { timeout: 120_000 });
  await page.locator("#draw1").click();
  await page.waitForFunction(() => (window as any).__combat.armed(), null, { timeout: 15_000 });
  await page.keyboard.down("s");
  await page.waitForFunction(() => (window as any).__combat.player().motion !== "idle", null, { timeout: 15_000 });
  await page.keyboard.up("s");
  await page.waitForFunction(() => (window as any).__combat.oneShot() === null, null, { timeout: 15_000 });
  expect(await page.evaluate(() => (window as any).__combat.armed())).toBe(true);
  await expect(page.locator("#status")).toHaveText("Law-19 out. Holster to put it away.");
  await page.locator("#holster").click();
  expect(await page.evaluate(() => (window as any).__combat.oneShot())).toBe("act:holster");
  await page.waitForFunction(() => (window as any).__combat.oneShot() === null, null, { timeout: 30_000 });
  expect(await page.evaluate(() => (window as any).__combat.armed())).toBe(false);
  await expect(page.locator("#status")).toHaveText("Ready. Try Draw.");
});
