import { test, expect } from "@playwright/test";

test("the Lot witness walks over, asks about the handoff and searches", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&trap&witness=direct&crowd=14");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  await page.evaluate(() => { (window as any).__strip.renderer.render = () => {}; });
  await page.locator('button[data-anchor="south.the-lot"]:visible').click();
  await page.getByRole("button", { name: /Start trapping/ }).click();
  // Fix the outcome of the first exchange so a robbery or random referral cannot mask sight.
  await page.evaluate(() => {
    const a = (window as any).__strip.session.state.activeSession;
    a.beats[a.cursor].kind = "buyer";
    a.beats[a.cursor].seed = 45;
  });
  await page.locator("#prompt", { hasText: "Serve them" }).click({ timeout: 90_000 });
  const stop = page.locator(".police-stop");
  await expect(stop).toContainText("handoff", { timeout: 40_000 });
  await stop.getByText("Stay silent").click();
  await stop.getByText("Comply with search").click();
  await expect(stop).toContainText("contraband");
});
