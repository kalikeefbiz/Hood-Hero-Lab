// Runs every character in the Character Lab registry through the full suite in a headless browser and
// writes each one's report (the same JSON the Lab's "Export report" button produces, with no verdicts) to
// docs/character-lab/baseline/<id>.json, plus index.json with the measurement self-check per character.
//
//   npx vite --host 127.0.0.1 --port 5180 &          (or any server for the built site)
//   node scripts/character-lab-baseline.mjs [baseUrl] [outDir] [id,id,...]
//
// Frame rate is not recorded here: a container's software renderer says nothing about an iPhone. The
// runtime test's device figures come from running the Lab on the phone (docs/CHARACTER_LAB.md).
// Set PW_CHROMIUM to a Chromium binary if the installed Playwright has no browser of its own.
import { chromium, devices } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const base = process.argv[2] ?? "http://127.0.0.1:5180/";
const out = process.argv[3] ?? "docs/character-lab/baseline";
const only = process.argv[4]?.split(",");
mkdirSync(out, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const page = await browser.newPage({ ...devices["iPhone 13"], deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));

await page.goto(`${base}character-lab.html`);
await page.waitForFunction(() => window.__lab?.ready(), null, { timeout: 180_000 });
const all = await page.evaluate(() => window.__lab.characters());
const index = [];
for (const c of all.filter((x) => !only || only.includes(x.id))) {
  const t0 = Date.now();
  errors.length = 0;
  await page.goto(`${base}character-lab.html?c=${c.id}&t=squat`);
  await page.waitForFunction(() => window.__lab?.ready(), null, { timeout: 180_000 });
  const check = await page.evaluate(() => window.__lab.selfCheck());
  const info = await page.evaluate(() => window.__lab.info());
  const report = await page.evaluate(() => window.__lab.report());
  // The container's frame timings are not a device measurement: leave them out of the record.
  report.device = { userAgent: "baseline run (headless Chromium, software GL): no frame-rate figures", pixelRatio: 1, screen: "390x844", gpu: "software" };
  report.selfCheck = check;
  report.nativeHeightM = info.nativeHeight;
  writeFileSync(join(out, `${c.id}.json`), JSON.stringify(report, null, 2) + "\n");
  index.push({ id: c.id, label: c.label, group: c.group, rig: report.character.rig, selfCheck: check, errors: [...errors], seconds: Math.round((Date.now() - t0) / 1000) });
  console.log(`${c.id}: rig ${report.character.rig}, self-check ${check.min.toFixed(4)}–${check.max.toFixed(4)}, ${errors.length} errors, ${index.at(-1).seconds} s`);
}
if (!only) writeFileSync(join(out, "index.json"), JSON.stringify({ generatedAt: new Date().toISOString(), characters: index }, null, 2) + "\n");
await browser.close();
