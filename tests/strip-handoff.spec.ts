import { test, expect } from "@playwright/test";

for (const way of ["search", "run"]) test(`the Lot witness walks over, asks about the handoff: ${way}`, async ({ page }) => {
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
  if (way === "run") {
    await stop.getByText("Run", { exact: true }).click();
    // Right in front of them, so it does no good.
    await stop.getByText("Toss it").click();
    await expect(stop.getByText("Toss it")).toHaveCount(0);
    expect(await page.evaluate(() => (window as any).__strip.session.player.inventory.slots.some((i: any) => i.kind === "merchandise"))).toBe(false);
    await stop.getByText("Surrender").click();
    await stop.getByText("Comply with search").click();
    await expect(stop).toContainText("watched you throw it");
    return;
  }
  await stop.getByText("Stay silent").click();
  await stop.getByText("Comply with search").click();
  await expect(stop).toContainText("contraband");
});
