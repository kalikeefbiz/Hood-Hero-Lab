// Pictures of the heads in Unc Ray's chair (src/strip/story/chair.ts), taken from the people in the city.
//
//   npx vite build && npx vite preview --port 4173 &
//   node scripts/bake-chair.mjs [http://127.0.0.1:4173]
//
// Run it again when Mr. Lewis, Big Riq or Boogie gets a new head, then check the line in chairHeads.ts still fits.
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { build } from "esbuild";

const here = dirname(fileURLToPath(import.meta.url)), out = join(here, "../public/assets/strip/chair"), site = process.argv[2] ?? "http://127.0.0.1:4173";
const { outputFiles } = await build({ entryPoints: [join(here, "bake-chair/page.ts")], bundle: true, write: false });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const page = await browser.newPage();
page.on("pageerror", (e) => console.error(e.message));
await page.goto(`${site}/basis/`); // any page of the site, so its files can be read
await page.setContent("<body></body>");
await page.addScriptTag({ content: outputFiles[0].text });
mkdirSync(out, { recursive: true });
for (const id of ["mr-lewis", "big-riq", "boogie"])
  for (const [name, data] of Object.entries(await page.evaluate((id) => window.bakeChair(id), id))) {
    const bytes = Buffer.from(data, "base64");
    writeFileSync(join(out, `${name}.webp`), bytes);
    console.log(`${name}.webp`, `${Math.round(bytes.length / 1024)} KB`);
  }
await browser.close();
