import { test, expect } from "@playwright/test";

// Environment audit (HH-ENV-01, src/strip/envAudit.ts, docs/environment/STANDARD.md) on the loaded city.
// Lil Bit Lane is the benchmark: it must stay clean. Everywhere else the count of each kind of
// finding may only go down from docs/environment/baseline.json (lower it when you fix something).
import fs from "node:fs";
const baseline = JSON.parse(fs.readFileSync(new URL("../docs/environment/baseline.json", import.meta.url), "utf8")) as {
  counts: Record<string, number>; budget: { cityTriangles: number };
};

const LIL_BIT = { x0: -52, x1: 28, z0: -24, z1: 33.4 };

test("environment audit: Lil Bit Lane stays clean and the rest of the city gets no worse", async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto("strip.html?select&sandbox&full");
  await page.waitForFunction(() => (window as any).__strip && !document.querySelector("#progress"), null, { timeout: 480_000 });
  const report = await page.evaluate(() => (window as any).__strip.envAudit());
  type F = { check: string; severity: string; district: string; street: string; asset: string; at: number[]; detail: string };
  const findings = report.findings as F[];

  const inLilBit = (f: F) => f.street === "Lil Bit Lane" ||
    (f.at[0] > LIL_BIT.x0 && f.at[0] < LIL_BIT.x1 && f.at[2] > LIL_BIT.z0 && f.at[2] < LIL_BIT.z1);
  expect(findings.filter(inLilBit).map((f) => `${f.check} ${f.asset}: ${f.detail}`)).toEqual([]);

  const counts: Record<string, number> = {};
  for (const f of findings) if (f.severity !== "info") counts[`${f.district} ${f.severity} ${f.check}`] = (counts[`${f.district} ${f.severity} ${f.check}`] ?? 0) + 1;
  const worse = Object.entries(counts).filter(([k, n]) => n > (baseline.counts[k] ?? 0));
  expect(worse, "new environment defects (or lower the baseline after a fix)").toEqual([]);

  // Mobile budget for the whole loaded city (all districts at once; the camera's far plane culls most).
  expect(report.render.triangles).toBeLessThan(baseline.budget.cityTriangles);
});
