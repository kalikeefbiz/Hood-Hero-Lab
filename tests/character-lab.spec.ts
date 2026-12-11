import { test, expect } from "@playwright/test";

// character-lab.html: the Character Validation Lab (docs/CHARACTER_LAB.md). Loads characters through the
// game's own Avatar, measures them, and keeps the reviewer's verdicts.
test("character lab: the MC loads, measures exactly at rest, runs the suite and keeps a verdict", async ({ page }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto("character-lab.html?c=mc&t=squat");
  await page.waitForFunction(() => (window as any).__lab?.ready(), null, { timeout: 180_000 });

  const info = await page.evaluate(() => (window as any).__lab.info());
  expect(info.rig).toBe("canonical");
  expect(info.clips).toContain("game:idle");
  // At rest every edge measures 1× and every joint probe 0%: the readouts measure the drawn model.
  const check = await page.evaluate(() => (window as any).__lab.selfCheck());
  expect(check.min).toBeGreaterThan(0.999);
  expect(check.max).toBeLessThan(1.001);
  expect(check.probeWorst).toBeLessThan(0.001);

  // Eleven tests, each a 44 px tap target.
  const tests = page.locator("#tests button");
  await expect(tests).toHaveCount(11);
  for (let i = 0; i < 11; i++) expect((await tests.nth(i).boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // The squat bends the knees: their volume readout exists and has dropped.
  const squat = await page.evaluate(() => (window as any).__lab.measure("squat"));
  expect(squat.status).toBe("measured");
  const knee = squat.readouts.find((r: any) => r.key === "volume.knee L");
  expect(knee.raw).toBeLessThan(0);

  // Every test runs on the MC; Sprint and Stop use his own clips.
  for (const id of ["bicep", "overhead", "twist", "fist", "idle", "sprint", "stop", "seated", "clothing", "runtime"]) {
    const r = await page.evaluate((x) => (window as any).__lab.measure(x), id);
    expect(r.status, id).toBe("measured");
  }

  // The reviewer taps a verdict; it survives a reload and goes into the report.
  await page.locator('[data-tab="verdict"]').click();
  await page.locator("#note").fill("knees fold cleanly");
  await page.locator('[data-verdict="PASS"]').click();
  await expect(page.locator('[data-verdict="PASS"]')).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await page.waitForFunction(() => (window as any).__lab?.ready(), null, { timeout: 180_000 });
  const report = await page.evaluate(() => (window as any).__lab.report());
  expect(report.format).toBe("hood-hero-character-lab-report");
  expect(report.tests).toHaveLength(11);
  const s = report.tests.find((t: any) => t.id === "squat");
  expect(s.verdict).toBe("PASS");
  expect(s.note).toBe("knees fold cleanly");
  expect(report.gate.complete).toBe(false);

  // Views switch without errors.
  await page.locator('[data-tab="view"]').click();
  for (const v of ["Wireframe", "Bones", "Weights", "Influences", "Strain", "Shaded"]) await page.locator("#views button", { hasText: v }).click();
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test("character lab: a missing clip and a rig without fingers are reported, not faked", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("character-lab.html?c=flacco&t=stop");
  await page.waitForFunction(() => (window as any).__lab?.ready(), null, { timeout: 180_000 });
  await expect(page.locator("#status")).toContainText("MISSING CLIP");
  const stop = await page.evaluate(() => (window as any).__lab.measure("stop"));
  expect(stop.status).toBe("missing-clip");
  const fist = await page.evaluate(() => (window as any).__lab.measure("fist"));
  expect(fist.status).toBe("not-applicable");
  expect((await page.evaluate(() => (window as any).__lab.info())).rig).toBe("rigify");
});
