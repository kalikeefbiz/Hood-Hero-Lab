import { test, expect } from "@playwright/test";

// On a computer: a key whose release never reaches the page must not leave the player walking in circles
// (owner, issues #329 and #341), and a right click on the city must not open the browser's menu.
test.use({ viewport: { width: 900, height: 750 }, isMobile: false, hasTouch: false });

test("a movement key whose release went missing lets go by itself", async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto("strip.html?sandbox&crowd=0");
  await page.waitForFunction(() => (window as any).__app?.phase === "playing" && (window as any).__strip?.walk?.avatarLoaded(), null, { timeout: 200_000 });
  const motion = () => page.evaluate(() => (window as any).__strip.walk.player().motion);
  const press = (type: string, repeat = false) => page.evaluate(([t, r]) => window.dispatchEvent(new KeyboardEvent(t as string, { key: "a", code: "KeyA", repeat: r as boolean, bubbles: true })), [type, repeat] as const);

  // Held: it walks for as long as the keyboard keeps saying so.
  await press("keydown");
  await expect.poll(motion, { timeout: 20_000 }).toBe("walk");
  await press("keyup");
  await expect.poll(motion, { timeout: 20_000 }).toBe("idle");

  // The release is lost to something else; the repeats just stop.
  await press("keydown");
  await press("keydown", true);
  await expect.poll(motion, { timeout: 20_000 }).toBe("idle");

  // A menu over a button takes the keyboard at once.
  await press("keydown");
  await expect.poll(motion, { timeout: 20_000 }).toBe("walk");
  await page.evaluate(() => document.querySelector("#jump")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  await expect.poll(motion, { timeout: 20_000 }).toBe("idle");

  // No menu over the city itself.
  const opened = await page.evaluate(() => document.querySelector("canvas")!.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true })));
  expect(opened).toBe(false);
});
