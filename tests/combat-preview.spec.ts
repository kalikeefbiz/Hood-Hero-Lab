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
