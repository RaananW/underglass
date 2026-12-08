/**
 * Owned motion pivots about the element's own `transform-origin` (`core-motion-origin.html`, `window.motionOrigin`). A paused,
 * sought animation that rotates, scales and translates is drawn by the GPU, then by the browser once GPU is off, at the same
 * time: the two frames must match except at antialiased edges, and while GPU draws, a click where the browser would put the
 * layer's corner button must reach it. Also after a resize (percentages follow the box, pixels do not) and after a `freeze`
 * release, which must not move the layer, flat or tilted. Origins the canvas matrix cannot follow exactly are refused.
 * `transform-box` chooses the box the origin is measured in: the same has to hold for a padded, bordered element whose origin
 * is in its content box, also when its padding or `transform-box` changes while the GPU draws, and for a typed `Surface`
 * (`paired.html`), whose ordinary DOM must show the pose the GPU draws.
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

/** Uneven padding and borders, so that a wrong corner, side or size shows. */
const padded = "#spinner { box-sizing: border-box; padding: 6px 14px 30px 70px; border: 0 solid rgb(30, 60, 200); border-width: 9px 4px 2px 12px; }";
const boxed = value => `#spinner { transform-box: ${value}; }`;
const style = (page, content) => page.addStyleTag({ content });

for (const [box, origin, dpr] of [
  ...["border-box", "fill-box", "stroke-box", "view-box"].map(box => [box, "", 1]),
  ...["", "0 0", "25% 75%", "30px 20px"].flatMap(origin => [1, 1.5, 2].map(dpr => ["content-box", origin, dpr])),
]) test(`DPR ${dpr}: transform-box ${box}, origin "${origin || "default"}": GPU pixels and hits are where the browser's animation is`, async ({ browser }) => {
  const { context, page } = await open(browser, origin, dpr), twin = await open(browser, origin, dpr);
  try {
    for (const each of [page, twin.page]) await style(each, padded + boxed(box));
    expect(await call(page, "own", 200)).toBeNull();
    expect((await call(page, "enable")).mode).toBe("gpu");
    await call(page, "seek", 600);
    expect(await call(twin.page, "own", 600)).toBeNull();
    expect(displaced(await frame(page), await frame(twin.page)), "displaced pixels").toBeLessThan(40 * dpr);
    expect((await call(page, "state")).mode, "GPU stays on").toBe("gpu");
    const target = await call(twin.page, "corner");
    await page.mouse.click(target.x, target.y);
    expect(await call(page, "presses")).toBe(1);
  } finally { await context.close(); await twin.context.close(); }
});

for (const [name, before, after] of [
  ["padding", padded + boxed("content-box"), "#spinner { padding: 40px 10px 10px 20px; }"],
  ["transform-box", padded + boxed("content-box"), boxed("border-box")],
  ["transform-box", padded, boxed("content-box")],
]) for (const frozen of [false, true]) test(`a ${name} change (${after}) while ${frozen ? "frozen" : "owned and paused"} moves the pivot with it`, async ({ browser }) => {
  const { context, page } = await open(browser, ""), twin = await open(browser, "");
  try {
    for (const each of [page, twin.page]) await style(each, before);
    expect((await call(page, "enable")).mode).toBe("gpu");
    expect(await call(page, "own", 600)).toBeNull();
    if (frozen) await call(page, "freeze");
    await call(page, "settle");
    const first = await frame(page);
    for (const each of [page, twin.page]) await style(each, after);
    await call(page, "settle");
    expect(await call(twin.page, "own", 600)).toBeNull();
    const second = await frame(page);
    expect(displaced(first, second), "the change moves the layer").toBeGreaterThan(500);
    expect(displaced(second, await frame(twin.page)), "displaced pixels").toBeLessThan(40);
    expect((await call(page, "state")).mode, "GPU stays on").toBe("gpu");
    const target = await call(twin.page, "corner");
    await page.mouse.click(target.x, target.y);
    expect(await call(page, "presses")).toBe(1);
  } finally { await context.close(); await twin.context.close(); }
});

for (const tilt of [false, true]) test(`a freeze release leaves a ${tilt ? "tilted" : "flat"} layer with its origin in the content box in place`, async ({ browser }) => {
  const { context, page } = await open(browser, "", 1, tilt);
  try {
    await style(page, padded + boxed("content-box"));
    expect((await call(page, "enable")).mode).toBe("gpu");
    expect(await call(page, "own", 0)).toBeNull();
    await call(page, "seek", tilt ? 1000 : 600);
    const owned = await frame(page);
    await call(page, "freeze");
    expect(displaced(owned, await frame(page)), "displaced by the release").toBe(0);
    expect((await call(page, "state")).mode).toBe("gpu");
  } finally { await context.close(); }
});

/** `paired.html`: a typed `Surface`, whose ordinary DOM pose the runtime writes as a CSS matrix. */
async function typed(browser, css) {
  const context = await browser.newContext({ viewport: { width: 900, height: 800 } }), page = await context.newPage();
  await page.goto("/paired.html?example=typed");
  await page.waitForFunction(() => window.pairedProbe && document.querySelector("#counter"));
  await style(page, css);
  const shot = async () => {
    await page.evaluate(async () => {
      await window.pairedProbe.controller().settle();
      for (let index = 0; index < 4; index++) await new Promise(resolve => requestAnimationFrame(resolve));
    });
    return PNG.sync.read(await page.locator("#frame").screenshot());
  };
  return { context, page, shot };
}
const content = "#authored { transform-box: content-box; border: 0 solid blue; border-width: 10px 0 0 20px; font-size: 11px; } #authored input { width: 90px; }";

for (const origin of ["top-left", "center"]) test(`a typed layer with transform-box content-box and the layer origin "${origin}" has the same pose in DOM and on the GPU`, async ({ browser }) => {
  const { context, page, shot } = await typed(browser, content);
  try {
    await page.evaluate(async origin => {
      await window.pairedProbe.motion().dispose();
      const controller = window.pairedProbe.controller();
      controller.setOrigin("authored", origin);
      controller.setTransform("authored", { x: 60, y: 40, rotation: 30, scaleX: 0.8, scaleY: 0.8 });
    }, origin);
    await shot();
    // The padding changes in ordinary DOM: the matrix has to follow it.
    await style(page, "#authored { padding: 5px 5px 5px 35px !important; }");
    const dom = await shot();
    const enabled = await page.evaluate(() => window.pairedProbe.controller().enable());
    expect(enabled.mode, enabled.reason).toBe("gpu");
    const moved = displaced(dom, await shot());
    // Rotated text is antialiased differently in the DOM and in a texture (about 115 pixels).
    expect(moved, "displaced by enabling GPU").toBeLessThan(400);
  } finally { await context.close(); }
});

test("a frozen typed layer with its origin in the content box stays in place when GPU is turned off", async ({ browser }) => {
  const { context, page, shot } = await typed(browser, content);
  try {
    expect((await page.evaluate(() => window.pairedProbe.enable())).mode).toBe("gpu");
    // The ripple on the other layer is GPU only; without it the frames differ in the frozen layer alone.
    await page.evaluate(() => window.pairedProbe.controller().setRipple("authored-art", { amplitude: 0, seconds: 0 }));
    await page.evaluate(() => window.pairedProbe.seek(1100));
    const owned = await shot();
    await page.evaluate(() => window.pairedProbe.playback().release({ freeze: true }));
    const frozen = await shot();
    expect(displaced(owned, frozen), "displaced by the release").toBe(0);
    expect((await page.evaluate(() => window.pairedProbe.controller().state())).mode).toBe("gpu");
    await page.evaluate(() => window.pairedProbe.controller().disable());
    expect(displaced(frozen, await shot()), "displaced by turning GPU off").toBeLessThan(400);
  } finally { await context.close(); }
});
