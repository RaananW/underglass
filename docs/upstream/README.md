# Upstream reports

Babylon Lite findings (defects, missing APIs and behaviours found by the Instrument work, not yet filed upstream) are
collected in [babylon-lite.md](babylon-lite.md). A nested `<canvas>` captured blank (#184) and the missing
`paint` for `OffscreenCanvas` commits, filed as Chromium 576333009 and 576333010 and raised in WICG #187, are in
[canvas-in-drawable.md](canvas-in-drawable.md). 576333010 is fixed in Chromium main #1748781 (Canary 160.0.8172.0); 576333009 is open.

## Upstream check, 2026-11-14

The dated checks elsewhere in these docs record the proposal as it was when that work was done; this is the most recent one.

- **WICG proposal:** `main` at [`5d9d970ebc06d1903aa0f4b99ac78655b9922804`](https://github.com/WICG/html-in-canvas/commit/5d9d970ebc06d1903aa0f4b99ac78655b9922804)
  (committed 2026-10-30T21:30:20Z, "Remove dev trail information from explainer"), read through `gh api`. The only commit since
  `5fb3df86` (2026-10-09); it deletes the "behind a flag" sentence and the "Developer Trial Information" section and changes
  no API.
- **Breaking-change announcements closed:** [#174](https://github.com/WICG/html-in-canvas/issues/174)
  (`drawElementImageToTexture`, `texElementSubImage2D`, `drawable`, geometry updates) and
  [#179](https://github.com/WICG/html-in-canvas/issues/179) (`layoutsubtree` to `content=drawable`) were closed as completed on
  2026-11-05. Underglass already uses the new names.
- **Shipping:** [Chrome Platform Status](https://chromestatus.com/feature/5172548013916160) lists the ship stage at Chrome 157
  (desktop, Android, WebView), with an Intent to Ship that has three API-owner LGTMs; its status field still reads "In
  development" (last updated 2026-10-30). Chrome 157 is the current stable release.
- **Open issues to watch:** [#186](https://github.com/WICG/html-in-canvas/issues/186) (below) and
  [#187](https://github.com/WICG/html-in-canvas/issues/187) have no reply yet.
  [#188](https://github.com/WICG/html-in-canvas/issues/188) asks for backdrop sampling; the Chromium reply notes that CSS
  `backdrop-filter` on a `drawable` element already uses the canvas content as its backdrop.
- **Tracker access:** Chromium hotlist 6783002 shows only a sign-in page without a login; not read.
- **Browsers:** installed Chrome 157.0.8103.52 (stable) and Canary 160.0.8160.0 on Windows 11. No probes were run for this check,
  so neither build is qualified by it.

## canvasClip hit testing uses the bounding box on rotated drawable children

**Filed 2026-10-14:**
- Chromium: [573454036](https://issues.chromium.org/issues/573454036), "HTML-in-Canvas: canvasClip hit test on rotated drawable element uses axis-aligned bounding box".
- WICG: [html-in-canvas#186](https://github.com/WICG/html-in-canvas/issues/186), the explainer clarification.

Reproduces on Chrome Canary 157.0.8102.0 and 158.0.8104.0. Related: Chromium 556756510 (the
`canvasClip` feature), 532229486 (HTML-in-Canvas implementation), WICG #148 (precise hit testing).
When the bug is fixed, the probe margins in `admission.ts` can stay, but the overflow refusal in
`runtime.ts` (`Rotated layers with clipped overflowing content`) can be lifted after verifying the fix.

The text below is what was submitted.

Reproduction: [`canvasclip-rotated-hit-test.html`](canvasclip-rotated-hit-test.html)
(self-contained; serve it from `localhost` or any https origin).

### Chromium bug ([573454036](https://issues.chromium.org/issues/573454036))

Component: Chromium > Blink > HitTesting (the tag used by 556756510). Type: Bug.

**Title**

```
HTML-in-Canvas: canvasClip hit test on rotated drawable element uses axis-aligned bounding box
```

**Steps to reproduce**

```
1. Launch Chrome Canary 158.0.8104.0 (also reproduces on 157.0.8102.0) with:
   --enable-blink-features=CanvasDrawElement,ElementCanvasTransform --enable-experimental-web-platform-features
2. Save the attached canvasclip-rotated-hit-test.html and serve it over HTTP from localhost
   (for example run "npx http-server" in its folder), then open
   http://localhost:8080/canvasclip-rotated-hit-test.html
3. The page creates <canvas content="drawable"> containing one 200x120 drawable child and calls
   canvas.updateElementGeometry(child, {
     canvasTransform: new DOMMatrix().translate(120, 40).rotate(20),
     canvasClip: { x: 0, y: 0, width: 100, height: 120 }   // left half of the child
   })
4. It then calls document.elementFromPoint() at four child-local points mapped through the same
   transform and lists the hit element in a table. It also draws the clipped child, the rotated clip
   (blue), the clip's canvas-space bounding box (red dashes) and each point (green = expected,
   red = wrong).
5. Compare the "Expected" and "elementFromPoint" columns.
```

**Description**

```
When a drawable canvas child has a non-axis-aligned canvasTransform (rotation) and a canvasClip,
hit testing does not respect the transformed clip rectangle. Points outside the clip but inside the
axis-aligned bounding box of the transformed clip still hit the child. Painting is clipped
correctly, so these points look empty on screen yet receive clicks.

Results (child-local point -> hit element):
  (50, 60)   inside the clip                                   -> child   (correct)
  (104, 110) 4 px past the clip edge, inside its bounding box   -> child   (expected: canvas)
  (120, 100) 20 px past the clip edge, inside its bounding box  -> child   (expected: canvas)
  (180, 10)  outside the clip's bounding box                    -> canvas  (correct)

The clip is applied to hit testing, but as the axis-aligned bounding box of the transformed clip
rect instead of the transformed rect itself. The result is the same headless and in a normal
window, and on Canary 157.0.8102.0 and 158.0.8104.0 (Windows 11, NVIDIA GPU).

Expected: canvasClip is a rectangle in the element's local coordinate space, as the HTML-in-Canvas
explainer describes. Hit testing should use the same transformed clip shape that painting uses,
so points outside it fall through to the canvas.

Impact: any rotated or skewed drawable element with a clip gets invisible but clickable regions
near its clip edges. Hits land on content that is not drawn there. Libraries that present real
DOM controls through HTML-in-Canvas must avoid clipping rotated elements, or keep hit-sensitive
content away from clip edges. We hit this in an open-source React library while verifying hit
geometry; our functional self-test rotates a probe by 11 degrees and failed whenever the canvas
sat on a fractional pixel offset, because the test point was only 0.04 px outside the bounding box.

Related: 556756510 (Need a canvas clip for update element geometry), 532229486 (HTML-in-Canvas:
Implement drawing of canvas descendants).
```

### WICG html-in-canvas ([#186](https://github.com/WICG/html-in-canvas/issues/186))

Repository: <https://github.com/WICG/html-in-canvas/issues>

- **Title:** Clarify that `canvasClip` applies in element-local space for hit testing under a
  non-axis-aligned `canvasTransform`.
- **Body:** The explainer describes `canvasClip` as a rectangle in the element's coordinate space.
  Chromium 157 clips painting by the transformed rectangle, but clips hit testing by its
  axis-aligned bounding box. Reproduction and measurements are in the Chromium bug above. Could
  the explainer state that hit testing uses the same transformed clip shape as painting?

Checked against WICG html-in-canvas at `5fb3df86` (2026-10-09).

## Captured text differs from on-screen paint at DPR 1 (observed, not filed in Chromium)

Recorded with the #159 work (2026-10-20): WICG html-in-canvas `main` at `5fb3df86d84de598c7f0fcfc5ee53de1df067e7d` (committed 2026-10-09T22:49:17Z), Chrome Canary 158.0.8112.0, Windows 11, RTX 3080. See [open issues](../open-issues.md).
Raised as an observation (finding 3) in WICG [html-in-canvas#187](https://github.com/WICG/html-in-canvas/issues/187) on 2026-10-21. A
Chromium bug needs a raw repro that reads the snapshot back directly (`drawElementImage` into a 2D canvas, then `getImageData`) and
compares it with on-screen text; the measurement above compares composited output, not the capture.

## moveBefore into a drawable canvas reports a layout shift (observed, not filed in Chromium)

Recorded 2026-11-28 with the showcase home page's CLS fix: WICG html-in-canvas `main` at `5d9d970ebc06d1903aa0f4b99ac78655b9922804`
(committed 2026-10-30T21:30:20Z), Chrome 158.0.8127.88 and Canary 160.0.8188.0, Windows 11, headless. Chromium hotlist 6783002 was not checked
for this note. In [movebefore-layout-shift.html](movebefore-layout-shift.html) a box moved with `moveBefore` into a `content="drawable"`
canvas keeps its `getBoundingClientRect` (200,40), yet a `layout-shift` entry of 0.075 reports it moved from (400,80): the old rect is offset
a second time by the canvas's place on the page, and with the canvas at the page's origin nothing is reported. `append` into the canvas
and `moveBefore` into a plain `div` report nothing. See SCOPE-010 in [open issues](../open-issues.md).

Update 2026-12-27 (WICG html-in-canvas `main` at `dc97a5982adc7df0e09ac96323198abc21d485f0`, committed 2026-12-04T01:15:57Z; Chromium
hotlist not checked; Windows 11, headless): Chrome 159.0.8154.113 still reports it, Canary 162.0.8242.0 does not. On 159 it is reported only when a
layout runs after the move while the box's old parent is still displayed. Hiding the old parent before the move avoids it, and focus, text
selection, scroll position and running CSS animations survive the move all the same. Core does that since this note.
