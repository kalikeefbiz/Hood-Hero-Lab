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
  // The floor reference is the standing body: ankles about 8 cm up, the soles at the floor.
  expect(info.rest.foot_l).toBeGreaterThan(0.05);
  expect(info.rest.foot_l).toBeLessThan(0.11);
  expect(Math.abs(info.rest.skin)).toBeLessThan(0.01);
  expect(info.clipNames.sort()).toEqual(["AimOneHand", "AimRaised", "Arms", "HeadNeck", "HipKnee", "Idle", "IdleLookAround", "IdlePhone",
    "IdlePockets", "IdleRubHead", "Jog", "Jump", "Run", "RunWeaponLow",
    "Sprint", "Squat", "TurnLeft", "TurnRight", "Walk", "WalkStroll"]);

  // Every clip alone, stepped at 120 samples a second: three.js interpolates between the baked samples,
  // and a fast clip's in-between poses are where a planted foot sinks. The feet's skin stays at or above
  // the floor (the lowest point of the standing body). The sampling below only sees the frames drawn.
  const sweep = await page.evaluate(() => (window as any).__body.sweep(4)) as Record<string, { min: number; t: number }>;
  expect(Object.keys(sweep).sort()).toEqual([...info.clipNames].sort());
  for (const [name, r] of Object.entries(sweep)) expect(r.min, `${name}: lowest foot skin at ${r.t} s`).toBeGreaterThan(-0.005);

  // Every clip button is a 44 px tap target; each clip plays and never pushes the skin into the floor.
  for (const name of info.clipNames as string[]) {
    const btn = page.locator(`[data-clip="${name}"]`);
    const box = await btn.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    await btn.click();
    await expect(btn).toHaveAttribute("aria-pressed", "true");
    // During the 0.3 s cross-fade two unlike poses blend, which can dip a foot briefly; after it, the
    // clip alone must keep the feet's skin at or above the floor (the lowest point of the standing body).
    // Skin, not joints: at toe-off the ball joint pivots lower while the sole stays on the floor.
    const foot = () => page.evaluate(() => (window as any).__body.skinMin() as number);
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

// body.html?body=female: the female foundation (body-female-v1) carries the same clip set, fitted to her.
test("female body foundation: skeleton binds, the same clips play with feet on the floor", async ({ page }) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("body.html?body=female");
  await page.waitForFunction(() => (window as any).__body?.ready(), null, { timeout: 120_000 });
  await expect(page.locator("h1")).toHaveText("Female body v1 · movement test");
  const info = await page.evaluate(() => (window as any).__body.info());
  expect(info.joints).toBe(82);
  expect(info.unbound).toBe(0);
  expect(info.height).toBeGreaterThan(1.68);
  expect(info.height).toBeLessThan(1.72);
  expect(Math.abs(info.rest.skin)).toBeLessThan(0.01);
  expect(info.clipNames.sort()).toEqual(["AimOneHand", "AimRaised", "Arms", "HeadNeck", "HipKnee", "Idle", "IdleLookAround", "IdlePhone",
    "IdlePockets", "IdleRubHead", "Jog", "Jump", "Run", "RunWeaponLow",
    "Sprint", "Squat", "TurnLeft", "TurnRight", "Walk", "WalkStroll"]);
  const sweep = await page.evaluate(() => (window as any).__body.sweep(4)) as Record<string, { min: number; t: number }>;
  for (const [name, r] of Object.entries(sweep)) expect(r.min, `${name}: lowest foot skin at ${r.t} s`).toBeGreaterThan(-0.005);
  // The switch back to the male body is a 44 px tap target.
  const sw = page.locator("#bodyswitch");
  await expect(sw).toHaveText("Show male body");
  expect((await sw.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  expect(errors).toEqual([]);
});
