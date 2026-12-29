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
