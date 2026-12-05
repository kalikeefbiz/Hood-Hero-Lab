import { test, expect } from "@playwright/test";

// combat.html: the MC's combat animation preview. Draw holds the aim; Holster ends it.
test("combat preview: draw two-handed, hold the aim, holster", async ({ page }) => {
  test.setTimeout(180_000);
  await page.goto("combat.html");
  await page.waitForFunction(() => (window as any).__combat?.loaded(), null, { timeout: 120_000 });
  await expect(page.locator("#draw2")).toBeEnabled();
  await page.locator("#draw2").click();
  await page.waitForTimeout(4500);
  expect(await page.evaluate(() => (window as any).__combat.oneShot())).toBe("act:drawTwoHand");
  await page.locator("#holster").click();
  await page.waitForFunction(() => (window as any).__combat.oneShot() === null, null, { timeout: 15_000 });
  await expect(page.locator("#status")).toHaveText("Ready. Try Draw.");
});
