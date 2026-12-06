import { test, expect } from "@playwright/test";

// body.html: movement test for the male body foundation (untextured, game skeleton, baked clips).
test("body foundation: skeleton binds, every clip plays with feet on the floor, layers toggle", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("body.html");
  await page.waitForFunction(() => (window as any).__body?.ready(), null, { timeout: 120_000 });
  const info = await page.evaluate(() => (window as any).__body.info());
  expect(info.joints).toBe(82);
  expect(info.unbound).toBe(0);
  expect(info.height).toBeGreaterThan(1.83);
  expect(info.height).toBeLessThan(1.87);
  expect(info.clipNames.sort()).toEqual(["AimRaised", "Arms", "HeadNeck", "HipKnee", "Idle", "Jog", "Jump", "Run", "RunWeaponLow",
    "Sprint", "Squat", "TurnLeft", "TurnRight", "Walk"]);

  // Every clip button is a 44 px tap target; each clip plays and never pushes a foot into the floor.
  for (const name of info.clipNames as string[]) {
    const btn = page.locator(`[data-clip="${name}"]`);
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await btn.click();
    await expect(btn).toHaveAttribute("aria-pressed", "true");
    // During the 0.3 s cross-fade two unlike poses blend, which can dip a foot briefly; after it, the
    // clip alone must keep every foot joint at or above its rest height.
    const foot = () => page.evaluate(() => (window as any).__body.footMin() as number);
    let fading = Infinity, lowest = Infinity;
    while (!(await page.evaluate(() => (window as any).__body.settled()))) fading = Math.min(fading, await foot());
    for (let i = 0; i < 6; i++) { await page.waitForTimeout(120); lowest = Math.min(lowest, await foot()); }
    expect(fading, `${name}: lowest foot during the cross-fade`).toBeGreaterThan(-0.03);
    expect(lowest, `${name}: lowest foot vs rest height`).toBeGreaterThan(-0.005);
  }
  for (const id of ["#look", "#aim"]) {
    await page.locator(id).click();
    await expect(page.locator(id)).toHaveAttribute("aria-pressed", "true");
  }
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});
