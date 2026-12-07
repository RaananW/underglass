/**
 * Owned motion pivots about the element's own `transform-origin` (`core-motion-origin.html`, `window.motionOrigin`). A paused,
 * sought animation that rotates, scales and translates is drawn by the GPU, then by the browser once GPU is off, at the same
 * time: the two frames must match except at antialiased edges, and while GPU draws, a click where the browser would put the
 * layer's corner button must reach it. Also after a resize (percentages follow the box, pixels do not) and after a `freeze`
 * release, which must not move the layer. Origins the canvas matrix cannot follow exactly are refused.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";

const call = (page, name, ...args) => page.evaluate(({ name, args }) => window.motionOrigin[name](...args), { name, args });
async function open(browser, origin, dpr = 1) {
  const context = await browser.newContext({ viewport: { width: 900, height: 800 }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  await page.goto(`/core-motion-origin.html?origin=${encodeURIComponent(origin)}`);
  await page.waitForFunction(() => window.motionOrigin);
  return { context, page };
}
const frame = async page => PNG.sync.read(await page.screenshot());
/** Pixels whose colour differs by more than half the range: a displaced layer, not an antialiased edge. */
function displaced(a, b) {
  let count = 0;
  for (let offset = 0; offset < a.data.length; offset += 4) if ([0, 1, 2].some(channel => Math.abs(a.data[offset + channel] - b.data[offset + channel]) > 100)) count++;
  return count;
}

for (const dpr of [1, 2]) for (const origin of ["", "0 0", "25% 75%", "30px 90px", "right bottom"]) for (const resized of [false, true]) {
  test(`DPR ${dpr}: origin "${origin || "default"}"${resized ? ", resized while owned" : ""}: GPU pixels and hits are where the browser's animation is`, async ({ browser }) => {
    const { context, page } = await open(browser, origin, dpr);
    try {
      expect(await call(page, "own", 200)).toBeNull();
      expect((await call(page, "enable")).mode).toBe("gpu");
      if (resized) await call(page, "resize", 180, 160);
      await call(page, "seek", 600);
      const gpu = await frame(page);
      expect((await call(page, "state")).mode, "GPU stays on").toBe("gpu");
      // The browser's own answer, at the same time, with GPU off.
      const twin = await open(browser, origin, dpr);
      let target;
      try {
        expect(await call(twin.page, "own", 600)).toBeNull();
        if (resized) await call(twin.page, "resize", 180, 160);
        target = await call(twin.page, "corner");
        const dom = await frame(twin.page);
        expect(displaced(gpu, dom), "displaced pixels").toBeLessThan(40 * dpr);
      } finally { await twin.context.close(); }
      expect(await call(page, "hit", target.x, target.y)).toBe("corner");
      await page.mouse.click(target.x, target.y);
      expect(await call(page, "presses")).toBe(1);
    } finally { await context.close(); }
  });
}

test("a freeze release leaves the layer where the GPU drew it, with its hits", async ({ browser }) => {
  const { context, page } = await open(browser, "");
  try {
    expect((await call(page, "enable")).mode).toBe("gpu");
    expect(await call(page, "own", 600)).toBeNull();
    await call(page, "settle");
    const owned = await frame(page);
    await call(page, "freeze");
    expect((await call(page, "state")).mode).toBe("gpu");
    expect(displaced(owned, await frame(page))).toBe(0);
    const twin = await open(browser, "");
    let target;
    try { expect(await call(twin.page, "own", 600)).toBeNull(); target = await call(twin.page, "corner"); }
    finally { await twin.context.close(); }
    await page.mouse.click(target.x, target.y);
    expect(await call(page, "presses")).toBe(1);
  } finally { await context.close(); }
});

for (const origin of ["50% 50% 5px", "calc(50% + 10px) 50%"]) test(`origin "${origin}" is refused`, async ({ browser }) => {
  const { context, page } = await open(browser, origin);
  try { expect(await call(page, "own", 600)).toMatch(/2D transform origin in pixels or percentages/); }
  finally { await context.close(); }
});
