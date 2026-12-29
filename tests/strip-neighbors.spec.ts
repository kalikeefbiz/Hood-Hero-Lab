import { test, expect } from "@playwright/test";

// Everybody on the street with only a name tag (living.ts BYSTANDERS) can be talked to, and it costs nothing.
test("stop and talk to people on the street: Tone says something new each time", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&stock&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  const stand = (x: number, z: number) => page.evaluate(([x, z]) => (window as any).__strip.walk.standNear(x, z, 1.2, 0), [x, z]);
  const prompt = page.locator("#prompt"), said = page.locator(".story-say");
  const ap = () => page.evaluate(() => (window as any).__strip.session.state.ap);
  const before = await ap();

  await stand(-4.3, -94);
  await expect(prompt).toHaveText("Talk · Tone");
  await prompt.click();
  await expect(said).toContainText("Tone");
  const first = await said.textContent();
  await prompt.click();
  await expect(said).not.toHaveText(first!);

  await stand(125, 146.6);
  await expect(prompt).toHaveText("Talk · Lamont");
  await prompt.click();
  await expect(said).toContainText("Lamont");
  expect(await ap()).toBe(before);
});

// Officers walk their beats (src/sim/police.ts), so stand in front of one and keep up until the prompt is theirs.
test("an officer on the beat has something to say, and keeps walking", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&stock&meet=okafor&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing", null, { timeout: 180_000 });
  await page.waitForFunction(() => {
    const { living, walk } = (window as any).__strip, o = living.officer("okafor"), prompt = document.querySelector<HTMLElement>("#prompt");
    if (prompt?.textContent === "Talk · Officer Okafor") { prompt.click(); return true; }
    walk.standNear(o.x, o.z, 1.2, o.facing);
    return false;
  }, null, { timeout: 60_000 });
  await expect(page.locator(".story-say")).toContainText("Officer Okafor");
});
