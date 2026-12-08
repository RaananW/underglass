/**
 * Owned motion pivots about the element's own `transform-origin` (`core-motion-origin.html`, `window.motionOrigin`). A paused,
 * sought animation that rotates, scales and translates is drawn by the GPU, then by the browser once GPU is off, at the same
 * time: the two frames must match except at antialiased edges, and while GPU draws, a click where the browser would put the
 * layer's corner button must reach it. Also after a resize (percentages follow the box, pixels do not) and after a `freeze`
 * release, which must not move the layer, flat or tilted. Origins the canvas matrix cannot follow exactly are refused.
 */
import { test, expect } from "../helpers/current-browser.mjs";
import { PNG } from "pngjs";

const call = (page, name, ...args) => page.evaluate(({ name, args }) => window.motionOrigin[name](...args), { name, args });
async function open(browser, origin, dpr = 1, tilt = false) {
  const context = await browser.newContext({ viewport: { width: 900, height: 800 }, deviceScaleFactor: dpr });
  const page = await context.newPage();
  await page.goto(`/core-motion-origin.html?origin=${encodeURIComponent(origin)}${tilt ? "&tilt" : ""}`);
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

for (const origin of ["", "30px 90px"]) for (const tilt of [false, true]) {
  test(`a freeze release leaves a ${tilt ? "tilted" : "flat"} layer with origin "${origin || "default"}" where the GPU drew it, with its hits`, async ({ browser }) => {
    const time = tilt ? 1000 : 600;
    const { context, page } = await open(browser, origin, 1, tilt);
    try {
      expect((await call(page, "enable")).mode).toBe("gpu");
      // Owned while it is still flat, then sought.
      expect(await call(page, "own", 0)).toBeNull();
      const start = await frame(page);
      await call(page, "seek", time);
      const owned = await frame(page);
      expect(displaced(start, owned), "the animation moves the layer").toBeGreaterThan(1000);
      await call(page, "freeze");
      expect((await call(page, "state")).mode).toBe("gpu");
      expect(displaced(owned, await frame(page)), "displaced by the release").toBe(0);
      const twin = await open(browser, origin, 1, tilt);
      let target;
      try { expect(await call(twin.page, "own", 0)).toBeNull(); await call(twin.page, "seek", time); target = await call(twin.page, "corner"); }
      finally { await twin.context.close(); }
      await page.mouse.click(target.x, target.y);
      expect(await call(page, "presses")).toBe(1);
      // Neutral again, the layer is where it started, and the same motion can be owned again.
      await call(page, "set", {});
      expect(displaced(start, await frame(page)), "displaced once neutral").toBe(0);
      expect(await call(page, "own", 0)).toBeNull();
      await call(page, "seek", time);
      expect((await call(page, "state")).mode).toBe("gpu");
      expect(displaced(owned, await frame(page)), "displaced when owned again").toBe(0);
    } finally { await context.close(); }
  });
}

test("a frozen layer keeps the animation's pivot until `setOrigin`", async ({ browser }) => {
  const turned = { rotation: 90 };
  const { context, page } = await open(browser, "");
  const twin = await open(browser, "");
  try {
    for (const each of [page, twin.page]) expect((await call(each, "enable")).mode).toBe("gpu");
    expect(await call(page, "own", 600)).toBeNull();
    await call(page, "freeze");
    await call(page, "set", turned);
    await call(twin.page, "set", turned);
    await call(twin.page, "setOrigin", "center");
    expect(displaced(await frame(page), await frame(twin.page)), "about the centre").toBe(0);
    // The layer never had an `origin` of its own, so this sets the value it already has.
    await call(page, "setOrigin", "top-left");
    await call(twin.page, "setOrigin", "top-left");
    expect(displaced(await frame(page), await frame(twin.page)), "about the top left").toBe(0);
    expect((await call(page, "state")).mode).toBe("gpu");
  } finally { await context.close(); await twin.context.close(); }
});

for (const origin of ["50% 50% 5px", "calc(50% + 10px) 50%"]) test(`origin "${origin}" is refused`, async ({ browser }) => {
  const { context, page } = await open(browser, origin);
  try { expect(await call(page, "own", 600)).toMatch(/2D transform origin in pixels or percentages/); }
  finally { await context.close(); }
});
