/**
 * Starting and stopping GPU presentation moves the root container between the ordinary host and the output canvas, but
 * nothing moves on screen, so no layout shift may be recorded: it would count towards the page's CLS. Chrome 158 to 160
 * report one when a layout runs after the move into the canvas while the ordinary host still has a box (SCOPE-010 in
 * docs/open-issues.md). Canary 162 does not, so run this on a current stable Chrome too, with
 * `CANVAS_BROWSER_EXECUTABLE`. The page is `core-admission-shift.html`.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";

/** The shifts recorded since the last call. Entries are delivered after the frame they belong to. */
const shifts = page => page.evaluate(async () => {
  for (let frame = 0; frame < 3; frame++) await new Promise(requestAnimationFrame);
  await new Promise(resolve => setTimeout(resolve, 200));
  return window.layoutShifts.splice(0);
});
const box = (page, selector) => page.evaluate(selector => { const { x, y, width, height } = document.querySelector(selector).getBoundingClientRect(); return { x, y, width, height }; }, selector);
const pixel = async (page, x, y) => { const { data } = PNG.sync.read(await page.screenshot({ clip: { x, y, width: 1, height: 1 } })); return [...data.subarray(0, 3)]; };

test("no layout shift is recorded when GPU presentation starts and stops", async ({ page }) => {
  const errors = [];
  page.on("pageerror", error => errors.push(String(error)));
  await page.goto("/core-admission-shift.html");
  await page.waitForFunction(() => window.admissionShift);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    window.layoutShifts = [];
    new PerformanceObserver(list => {
      for (const entry of list.getEntries()) if (!entry.hadRecentInput) window.layoutShifts.push({ value: entry.value,
        moved: entry.sources.map(({ node, previousRect, currentRect }) => ({ node: node?.id || node?.className || node?.nodeName, from: previousRect.toJSON(), to: currentRect.toJSON() })) });
    }).observe({ type: "layout-shift" });
  });
  const container = await box(page, ".app-container"), card = await box(page, "#card");

  const state = await page.evaluate(() => window.admissionShift.enable());
  expect(state.mode, state.reason).toBe("gpu");
  expect(await box(page, ".app-container")).toEqual(container);
  expect(await box(page, "#card")).toEqual(card);
  expect(await shifts(page), "layout shifts when GPU presentation starts").toEqual([]);

  // The observer does see a real shift.
  await page.evaluate(() => { document.getElementById("frame").style.marginTop = "140px"; });
  expect((await shifts(page)).length, "a real shift is recorded").toBeGreaterThan(0);

  // GPU stays on, a native click reaches the original control where it is drawn, and its update reaches the pixels.
  expect(await pixel(page, card.x + 300, card.y + 280)).toEqual([200, 40, 40]);
  await page.locator("#press").click();
  await expect.poll(() => pixel(page, card.x + 300, card.y + 280)).toEqual([40, 160, 60]);
  expect((await page.evaluate(() => window.admissionShift.state())).mode).toBe("gpu");

  await page.waitForTimeout(700); // Past the click's window, in which shifts are not counted.
  await shifts(page);
  await page.evaluate(() => window.admissionShift.disable());
  expect((await page.evaluate(() => window.admissionShift.state())).mode).toBe("dom");
  expect(await shifts(page), "layout shifts when the ordinary DOM is presented again").toEqual([]);
  expect(errors).toEqual([]);
});
