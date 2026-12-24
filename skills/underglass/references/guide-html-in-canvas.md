<!-- Generated from docs/guide/html-in-canvas.md by `npm run build:skills`. Do not edit: change the source and run it again. -->
# What is HTML-in-Canvas?

Online: https://underglass.dev/docs/guide/html-in-canvas

Sections:

- Why it exists
- HTML-in-Canvas vs html2canvas
- How it works
- A first example
- Drawing into WebGPU
- What the browser leaves out
- Accessibility
- Browser support
- What it leaves to you
- Where Underglass fits
- Further reading

HTML-in-Canvas is a web API that lets a canvas draw browser-rendered HTML while keeping the original elements.
When drawing and geometry agree, pointer hits and focus can follow the drawing, and the original elements retain
their accessibility semantics.

It is a [WICG proposal](https://github.com/WICG/html-in-canvas) that Chrome and Edge ship without flags from
version 157. This page explains what the API does, shows it in a few lines of 2D and WebGPU code, lists what it
leaves out and what it leaves to you, and shows where Underglass, a React and Vue framework built on it, fits in. It
uses the native examples written against proposal commit
[`5d9d970`](https://github.com/WICG/html-in-canvas/commit/5d9d970ebc06d1903aa0f4b99ac78655b9922804)
(2026-10-30). I tested the examples on Chrome 158.0.8127.88 and Canary 160.0.8195.8, headless and in a window:
both draw their pixels, and a click on the drawn input focuses the real one. The
[December 4 draft](https://github.com/WICG/html-in-canvas/tree/dc97a5982adc7df0e09ac96323198abc21d485f0)
still describes automatic geometry for 2D drawing and explicit geometry for 3D drawing; that draft is not
a new browser test result.

## Why it exists

Before HTML-in-Canvas, a canvas could not draw HTML. An app that renders with a canvas (a chart, an editor, a game,
a 3D scene) had to lay out its own text, and keep a hidden copy of its content in the DOM for screen readers. A page
that wanted a WebGL or WebGPU shader on its HTML had nothing to run it on: CSS filters are a fixed menu.

The proposal names these use cases:

- **Styled, laid-out text in a canvas:** chart legends and axes, rich text boxes in creative tools, in-game menus.
- **Accessibility:** the content the canvas draws is the real DOM, so there is no second copy to keep in sync.
- **Effects on HTML:** any WebGL or WebGPU shader, beyond what `filter`, `backdrop-filter` and `mix-blend-mode`
  offer.
- **HTML in a 3D scene:** rich 2D content on surfaces of a 3D world.
- **Media export:** HTML content as images or video.

## HTML-in-Canvas vs html2canvas

Use [html2canvas](https://html2canvas.hertzen.com/documentation) when you need a one-off image, such as a
downloadable receipt. It reads the DOM and reconstructs its appearance using the CSS properties it supports;
it does not take a native screenshot. For example, `const canvas = await html2canvas(receipt)` gives you a
bitmap to export with `canvas.toBlob()`. The receipt stays interactive in the page, not in the exported bitmap.
Check the library's CSS and cross-origin image limits before promising that the image matches the page.

Use HTML-in-Canvas when the drawn content itself needs to stay live. A form in a canvas-based editor should
still take input after it moves, without maintaining a second form. The browser records updated paint for the
original form, and its geometry tells the browser where to send pointer input. You manage redraws and geometry
as shown below. The API can also produce stills, but it does not bypass the
[read-back restrictions](#what-the-browser-leaves-out) or make native drawing available in every browser.

## How it works

The API has five parts.

1. **`<canvas content="drawable">`** lays out its children instead of treating them as fallback content. They are in
   the accessibility tree like any other DOM, and the canvas shows them only where you draw them. Until you give them
   geometry, they cannot be hit by the pointer.
2. **The `drawable` attribute** marks a child that you can draw. The browser records a snapshot of how it and its
   subtree paint, isolated from the rest of the page.
3. **The `paint` event** fires on the canvas when a snapshot changed, with the changed elements in
   `changedElements`. What you draw during the event appears in the same frame. `canvas.requestPaint()` asks for one
   more `paint` event even when nothing changed, the way `requestAnimationFrame()` does for animation.
4. **Drawing** takes the latest snapshot: `drawElementImage()` on a 2D context, `texElementSubImage2D()` for WebGL and
   `GPUQueue.drawElementImageToTexture()` for WebGPU. `canvas.captureElementImage()` returns the snapshot as an
   `ElementImage` that you can transfer to a worker and draw on an `OffscreenCanvas`.
5. **Geometry** goes the other way: `canvas.updateElementGeometry(element, { canvasTransform, canvasClip })` tells
   the browser where on the canvas you drew the element. Hit testing, focus and accessibility geometry then follow the
   picture. The 2D `drawElementImage()` does this for you; with WebGL and WebGPU you call it yourself.
   `clearElementGeometry()` removes it.

## A first example

A form drawn rotated into a 2D canvas. The input is a real `<input>`: click where it is drawn and it gets focus,
type and the text appears in the next frame.

```html
<canvas id="canvas" content="drawable" style="width: 400px; height: 200px">
  <form drawable id="form">
    <label for="name">Name</label>
    <input id="name">
  </form>
</canvas>

<script>
  const ctx = canvas.getContext("2d");

  canvas.onpaint = () => {
    ctx.reset();
    ctx.translate(canvas.width / 4, canvas.height / 3);
    ctx.rotate(-0.1);
    // Draws the form's latest snapshot and moves its hit geometry to match.
    ctx.drawElementImage(form, 0, 0);
  };

  // Size the canvas grid in device pixels, so the drawing stays sharp.
  new ResizeObserver(([entry]) => {
    canvas.width = entry.devicePixelContentBoxSize[0].inlineSize;
    canvas.height = entry.devicePixelContentBoxSize[0].blockSize;
  }).observe(canvas, { box: "device-pixel-content-box" });
</script>
```

The 2D drawing coordinates are canvas pixels, which this example makes device pixels.

Start with this path if all you need is native HTML drawing, for example to position multi-line labels in a
[canvas pie chart](https://wicg.github.io/html-in-canvas/Examples/pie-chart.html). You don't need WebGPU or a
framework for that. Before adopting it, check that changing the input updates the canvas and that clicking
the *drawn* input focuses the original `form.querySelector("input")`. A bitmap check alone won't detect a
broken hit target. Keep a working ordinary DOM path for browsers that cannot draw the element.

## Drawing into WebGPU

With WebGPU, the snapshot goes into a texture, and you draw that texture with your own pipeline and shader. You also
set the geometry yourself, because the browser cannot know where your shader put the pixels.

```js
const adapter = await navigator.gpu.requestAdapter();
const device = await adapter.requestDevice();
// The canvas needs its own WebGPU context, or Chrome refuses the capture.
const context = canvas.getContext("webgpu");
context.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() });

let texture;
canvas.onpaint = () => {
  // The snapshot's size in device pixels.
  const { width, height } = canvas.getElementImageDefaultSize(form);
  if (!texture || texture.width !== Math.ceil(width) || texture.height !== Math.ceil(height)) {
    texture?.destroy();
    texture = device.createTexture({
      size: [Math.ceil(width), Math.ceil(height)],
      format: "rgba8unorm",
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.RENDER_ATTACHMENT,
    });
  }
  device.queue.drawElementImageToTexture({ source: form }, { texture });

  // Draw `texture` into context.getCurrentTexture() with your render pipeline here.

  // Where the form now appears: CSS pixels from the canvas's top-left corner.
  canvas.updateElementGeometry(form, { canvasTransform: new DOMMatrix().translate(100, 60).rotate(-6) });
};
canvas.requestPaint();
```

Three details that the proposal text does not spell out, as Chrome 158 and Canary 160 behave:

- Without a WebGPU context on the canvas, `drawElementImageToTexture` throws "containing canvas does not have a
  rendering context".
- The snapshot is in device pixels: at a device pixel ratio of 2, the form above is about twice as many pixels wide
  and high.
- `canvasTransform` is in CSS pixels: the same matrix puts the input in the same place at a device pixel ratio of 1
  and of 2.

The transform can be any `DOMMatrix`, including a perspective tilt, and `canvasClip` limits the hit area to the part
of the element you drew.

## What the browser leaves out

A WebGL or WebGPU page can always read its pixels back, so the snapshots must not show anything that page script could
not already find out. The proposal calls this read-back-allowed rendering. Snapshots leave out:

- cross-origin content: images, iframes, CSS `url()` references and tainted canvases
- system colours, themes and preferences
- spelling and grammar markers, and which links were visited
- pending form autofill
- subpixel text antialiasing
- video controls and captions
- IME pop-ups and their text formatting

Scrollbars, form controls, the caret blink, find-in-page and text fragment highlights, and `forced-colors` are not
considered sensitive, so they draw.

## Accessibility

Content under a `content="drawable"` canvas is in the accessibility tree like regular DOM, and `aria-hidden` and
`inert` work as usual. An element whose geometry was never set is reported without a position. Focus rings and carets
are part of the snapshot, so they draw with the element. Remove or hide content you no longer draw; it is still in
the document.

Preserving the original DOM does not make an application accessible by itself. In the
[Postcard studio](https://underglass.dev/examples/layers), try editing the postcard with the keyboard in DOM and GPU
mode. For your own form, check that each input has a name, Tab order makes sense, the
[focus indicator](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html) stays visible after moving or
clipping a layer, and a pointer click on the drawing focuses the same control that Tab reaches. Test zoom and
forced colors, and use an actual screen reader to check announcements and focus return from dialogs.

Underglass's [verification record](https://github.com/RaananW/underglass/blob/main/docs/archive/verification.md) covers bounded automated checks for original-control
interaction, keyboard use and accessible names. Those results are not a screen-reader audit or evidence about
real OS IME candidate windows; both checks remain [open](https://github.com/RaananW/underglass/blob/main/docs/open-issues.md#unperformed-validation).

## Browser support

- **Chrome and Edge 157 and later** ship the API without flags. [Chrome Platform
  Status](https://chromestatus.com/feature/5172548013916160) lists desktop, Android and WebView.
- **Older Chrome and Edge builds** turn it on with flags; [Getting started](guide-getting-started.md#requirements) lists
  them.
- **Without native support**, keep ordinary DOM as the baseline. The optional
  [`@underglass/html-in-canvas-polyfill`](guide-polyfill.md) can stand in on compatible older Chromium builds, with
  different capture costs and limitations. It does not provide blanket browser support.

A property check tells you the API exists, not that it works in this window:

```js
const hasApi = "requestPaint" in HTMLCanvasElement.prototype
  && "drawElementImage" in CanvasRenderingContext2D.prototype;
```

Underglass goes further before it turns GPU mode on: it captures and clicks a probe element to prove that pixels and
hit testing are correct (see [admission](guide-concepts.md#admission-and-fallback)).

## What it leaves to you

The API draws and maps; it decides nothing for you. Three things go wrong unless your code prevents them:

- **Mismatched hits:** draw an element in a new place without updating its geometry, and the user sees a button in
  one place and clicks in another.
- **Stale pixels:** keep a texture after the control changed, and the user sees the old state.
- **Copied state:** clone a control to draw it, and you own a second copy of its value, focus and selection.

Each upload also costs time per frame, so redraw only the snapshots in `changedElements`.

## Where Underglass fits

[Underglass](https://underglass.dev/) is a React framework, with a Vue 3 adapter, that does this bookkeeping for you.
Your original component tree stays in the DOM, unchanged and uncloned. You mark parts of it as **layers**, and one
shared WebGPU compositor draws them with motion and shader effects. One matrix per layer drives the pixels, the
native hit geometry and, without the GPU, a CSS transform, so they never disagree. When the browser lacks the API or a
GPU error occurs, the app keeps running as ordinary DOM and reports why.

- [Getting started](guide-getting-started.md): install, your first layer, turning on GPU mode.
- [Concepts](guide-concepts.md): the two modes, layers and admission.
- [Real React controls, drawn by WebGPU](https://underglass.dev/docs/articles/real-controls-drawn-by-webgpu): how Underglass keeps every
  click on the right element, what broke and what it costs.
- [Live examples](https://underglass.dev/examples): each with a switch between GPU and ordinary DOM.

## Further reading

- [The WICG proposal](https://github.com/WICG/html-in-canvas), with live demos such as
  [rotated complex text](https://wicg.github.io/html-in-canvas/Examples/complex-text.html) and a
  [WebGPU jelly slider](https://wicg.github.io/html-in-canvas/Examples/webgpu-jelly-slider/).
- [HTML-in-Canvas overview](https://developer.chrome.com/docs/web-platform/html-in-canvas) on Chrome for Developers.
- [html-in-canvas.dev](https://html-in-canvas.dev/), a community site with demos, API notes and a
  [list of libraries](https://html-in-canvas.dev/docs/libraries/).
- [Awesome HTML-in-Canvas](https://github.com/RaananW/awesome-html-in-canvas), a list of libraries, demos and articles
  that I maintain.
