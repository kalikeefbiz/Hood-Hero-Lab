import { test, expect } from "@playwright/test";

// Use the ordinary campaign clock. Software WebGL may take seconds to draw a single frame.
test("a bystander can follow a real patrol from beat to fight and back", async ({
  page,
}, info) => {
  test.setTimeout(1_200_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("strip.html?playtest=open-city&scenario=patrol&crowd=20");
  await page.locator("#menu button.primary").click({ timeout: 120_000 });
  await page.waitForFunction(
    () => (window as any).__app?.phase === "playing",
    null,
    { timeout: 480_000 },
  );
  const advance = async (seconds: number) =>
    page.evaluate(async (seconds) => {
      const { session, living, sim } = (window as any).__strip;
      session.advance(seconds * 1000);
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      const p = session.state.police;
      const o = p.officers[0],
        c = p.calls[0];
      return {
        id: o.id,
        x: o.x,
        z: o.z,
        status: o.duty,
        at: p.at,
        call: c?.status,
        backup: c?.backup,
        source: c?.source,
        seen: living.figures.has(o.id),
        fighting: sim
          .getStreetPeople()
          .filter((a: any) => a.strike !== undefined).length,
        player: session.player.status,
        count: p.calls.length,
      };
    }, seconds);
  const capture = async (name: string) => {
    const path = info.outputPath(name + ".png");
    await page.screenshot({ path, timeout: 120_000 });
    await info.attach(name, { path, contentType: "image/png" });
  };
  const beat = await advance(0);
  expect(beat.seen).toBe(true);
  expect(beat.status).toBe("patrol");
  await capture("beat");
  const responding = await advance(4.3);
  expect(responding.fighting).toBe(2);
  expect(responding.status).toBe("respond");
  expect(responding.x).toBeLessThan(beat.x);
  expect(await page.evaluate(() => (window as any).__strip.save())).toBeNull();
  await page.evaluate(() => {
    const { session, walk } = (window as any).__strip;
    const { x, z } = session.state.police.fight;
    walk.standNear(x, z, 3, Math.PI / 2);
  });
  await advance(0.3);
  await capture("response");
  await page.setViewportSize({ width: 844, height: 390 });
  const scene = await advance(6);
  expect(scene.call).toBe("assessing");
  expect(scene.backup).toBeTruthy();
  await capture("scene");
  await page.evaluate(() => (window as any).__strip.walk.standNear(106, 2, 3));
  await advance(15);
  await page.evaluate(() => (window as any).__strip.walk.standNear(6, 2, 3));
  const end = await advance(37);
  expect(end).toMatchObject({
    id: beat.id,
    source: responding.source,
    call: "closed",
    status: "patrol",
    count: 1,
    player: "active",
  });
  expect(errors).toEqual([]);
});
