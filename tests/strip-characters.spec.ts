import { test, expect } from "@playwright/test";

// Likeness characters in the city (art/incoming/<id>, registered in src/strip/characterAssets.ts):
// `?sandbox&review=<id>` walks the registered model round a loop beside the player at the simulation's
// NPC speeds, so it can be reviewed on an iPhone. Throwaway sandbox; nothing is saved.
for (const id of ["justice", "quanny", "mookie", "lil-deuce", "mega"]) {
  test(`${id} loads in the city and walks the review loop with feet planted`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.goto(`strip.html?sandbox&review=${id}`);
    await page.waitForFunction(() => (window as any).__strip?.review?.avatar, null, { timeout: 180_000 });
    await page.evaluate(() => (window as any).__strip.review.avatar.ready);
    // Drive the fixture directly at a fixed step, so the check doesn't depend on the test machine's frame rate.
    const slip = await page.evaluate(() => {
      const r = (window as any).__strip.review;
      const feet: any[] = [];
      r.root.traverse((o: any) => { if (/^ball_[lr]$/.test(o.name)) feet.push(o); });
      const dt = 1 / 60, rows: { y: number; x: number; z: number }[][] = [];
      for (let i = 0; i < 60 * 10; i++) {
        r.update(dt);
        r.root.updateMatrixWorld(true);
        // Characters on Astra's body (AstraAvatar) have no bone nodes: they report their feet themselves.
        if (r.avatar.feetWorld) { rows.push(r.avatar.feetWorld()); continue; }
        rows.push(feet.map((f) => { const p = f.getWorldPosition(f.position.clone()); return { x: p.x, y: p.y, z: p.z }; }));
      }
      // While walking (4.5 s to 9.5 s into the programme), the lower foot's speed over the ground.
      const out: number[] = [];
      for (let i = 60 * 5; i < 60 * 9.5; i++) {
        const k = rows[i][0].y < rows[i][1].y ? 0 : 1;
        const a = rows[i][k], b = rows[i + 1][k];
        out.push(Math.hypot(b.x - a.x, b.z - a.z) / dt);
      }
      out.sort((a, b) => a - b);
      return { median: out[Math.floor(out.length / 2)], phase: r.phase };
    });
    expect(slip.phase).toBe("walk");
    // A planted stance foot: well under a tenth of the 1.37 m/s walking speed (the library Walk slid at ~1.3 m/s).
    expect(slip.median).toBeLessThan(0.15);
    await page.screenshot({ path: test.info().outputPath(`${id}.png`) });
  });
}
