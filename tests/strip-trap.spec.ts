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

test("the Lot: a buyer robs you, and you run them down and get it back", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&trap&robbed&crowd=14");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const city = <T>(fn: (s: any) => T) => page.evaluate(`(${fn})(window.__strip)`) as Promise<T>;
  await city((s) => { s.renderer.render = () => {}; });
  const packs = () => city((s) => s.session.player.inventory.slots.filter((x: any) => x.kind === "merchandise").reduce((n: number, x: any) => n + x.quantity, 0));
  await page.locator('button[data-anchor="south.the-lot"]:visible').click();
  await page.getByRole("button", { name: /Start trapping/ }).click();
  const before = await packs();
  await expect.poll(() => city((s) => s.trapping.mode), { timeout: 90_000 }).toBe("here");
  await page.locator("#prompt", { hasText: "Serve them" }).click();
  await expect.poll(() => city((s) => s.trapping.mode), { timeout: 30_000 }).toBe("robbed");
  expect(await packs()).toBe(before - 1);
  await expect(page.locator(".trap-strip")).toContainText("They ran off with your product");
  await expect(page.locator(".beef-tag")).toBeVisible();
  // After them, on foot and at a run, until the button says so.
  await page.evaluate(() => {
    const s = (window as any).__strip;
    const chase = () => {
      const id = s.street.beef?.id, w = id && s.sim.getStreetCrowd().getStreetPeople().find((o: any) => o.id === id), at = s.walk.player();
      if (!w || s.street.mode !== "idle") { dispatchEvent(new KeyboardEvent("keyup", { key: "w", code: "KeyW" })); dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", code: "ShiftLeft" })); return; }
      s.walk.turnTo(Math.atan2(w.x - at.x, w.z - at.z));
      dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", code: "ShiftLeft" })); dispatchEvent(new KeyboardEvent("keydown", { key: "w", code: "KeyW", shiftKey: true }));
      const b = document.querySelector<HTMLButtonElement>("#prompt");
      if (b && !b.hidden && b.textContent!.includes("Stop them")) b.click();
      requestAnimationFrame(chase);
    };
    chase();
  });
  await expect.poll(() => city((s) => s.street.mode), { timeout: 60_000 }).toBe("talking");
  await page.evaluate(() => { Math.random = () => 0; });
  await page.getByRole("button", { name: /Run my pack back/ }).click();
  await expect.poll(packs).toBe(before);
  await expect(page.locator(".exchange-feed")).toContainText("Taken back");
  await expect.poll(() => city((s) => s.street.mode), { timeout: 20_000 }).toBe("idle");
  expect(await city((s) => s.street.owing)).toBeNull();
});
