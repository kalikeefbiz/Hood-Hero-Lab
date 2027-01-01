import { test, expect } from "@playwright/test";

// Trapping at a spot, on strip.html?sandbox&trap: start at the Lot, a buyer walks up, gets served, product goes out and
// money comes in, and the player can stop.

test("the Lot: a buyer walks up, and serving them moves product and money", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&trap&crowd=14");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const city = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  // Nobody looks at the picture here, and software drawing would stretch the walk up.
  await city((s) => { s.renderer.render = () => {}; });
  const mode = () => city((s) => s.trapping.mode);
  const pockets = () => city((s) => ({ packs: s.session.player.inventory.slots.filter((x: any) => x.kind === "merchandise").reduce((n: number, x: any) => n + x.quantity, 0), cash: s.session.player.wallet.clean + s.session.player.wallet.illicit }));
  await page.locator('button[data-anchor="south.the-lot"]:visible').click();
  await page.getByRole("button", { name: /Start trapping/ }).click();
  // The card gets out of the way, and the spot is the job.
  await expect(page.locator(".place[data-anchor]")).toBeHidden();
  await expect(page.locator(".trap-strip")).toContainText("Trapping · The Lot");
  const before = await pockets();
  await expect.poll(mode, { timeout: 90_000 }).toBe("here");
  await page.locator("#prompt", { hasText: "Serve them" }).click();
  await expect.poll(mode, { timeout: 30_000 }).toBe("waiting");
  const sale = await city((s) => s.session.state.street.transactions.at(-1));
  expect(sale.sessionId).toBeTruthy();
  expect(await pockets()).toEqual({ packs: before.packs - sale.sold - sale.lost, cash: before.cash + sale.gross - sale.loss });
  await page.getByRole("button", { name: "Wrap up" }).click();
  await expect.poll(mode).toBe("off");
  await expect(page.locator(".trap-strip")).toContainText("Done · The Lot");
  await expect(page.locator(".trap-strip")).toBeHidden({ timeout: 30_000 });
});
