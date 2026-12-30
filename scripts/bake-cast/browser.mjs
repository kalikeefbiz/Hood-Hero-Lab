// A page on BHLab's own source, served by this repository's Vite with this repository's three.js.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";
import { createServer } from "vite";

const lab = join(dirname(fileURLToPath(import.meta.url)), "../..");

export async function openBakery(bhlab) {
  const server = await createServer({
    root: bhlab, configFile: false, logLevel: "error", publicDir: false,
    server: { port: 5291, host: "127.0.0.1", hmr: false, watch: null, fs: { allow: [bhlab, lab] } },
    optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: [
      { find: /^three\/addons\//, replacement: `${lab}/node_modules/three/examples/jsm/` },
      { find: /^three$/, replacement: `${lab}/node_modules/three/build/three.module.js` },
    ] },
    plugins: [{ name: "bakery", configureServer: (s) => { s.middlewares.use("/__bake", (_q, r) => {
      r.setHeader("content-type", "text/html");
      r.end(`<!doctype html><script type="module" src="/@fs${lab}/scripts/bake-cast/page.js"></script>`);
    }); } }],
  });
  await server.listen();
  const own = "/opt/pw-browsers/chromium";
  const browser = await chromium.launch({ ...(existsSync(own) ? { executablePath: own } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
  const page = await browser.newPage();
  page.on("pageerror", (e) => console.error("page:", e.message));
  page.on("console", (m) => { if (m.type() === "info" && process.env.PARTS) console.log(m.text()); if (m.type() === "error" && !/404/.test(m.text())) console.error("page:", m.text().slice(0, 400)); });
  await page.goto(`${server.resolvedUrls.local[0]}__bake`);
  await page.waitForFunction(() => window.ready, null, { timeout: 60_000 });
  return { page, close: async () => { await browser.close(); await server.close(); } };
}
