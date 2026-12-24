<!-- Generated from docs/guide/getting-started.md by `npm run build:skills`. Do not edit: change the source and run it again. -->
# HTML-in-Canvas in React: a practical guide

Online: https://underglass.dev/docs/guide/getting-started

Sections:

- Install
- Your first layer
- How does React stay interactive?
- Do I need WebGPU or Underglass?
- Requirements
- What to read next

Use HTML-in-Canvas in React to animate a form with WebGPU. Keep the original input, its focus and React state, with ordinary DOM fallback.

[Try the full-page form](https://underglass.dev/#dom) to switch between GPU and DOM
on a wide screen with GPU support. Your name and the press count stay put.

Give `@underglass/react` a place to mount, wrap the controls you want to move together
in a `Surface`, then call `enable()`. You don't draw inputs or forward pointer events
yourself. Without native support, use ordinary DOM or the [optional polyfill](guide-polyfill.md).

## Install

In a project with matching `react` and `react-dom` versions (`^18.3.1` or `^19.0.0`):

```sh
npm install @underglass/react
```

The adapter brings `@underglass/core` with it. Starting from scratch?
[Open the React starter in StackBlitz](https://stackblitz.com/github/RaananW/underglass/tree/main/examples/starter)
or copy it with `npx degit RaananW/underglass/examples/starter my-app`. The starter
adds a ripple shader behind the controls. For Vue, use [the Vue 3 adapter](guide-frameworks.md#vue).

<details>
<summary>Try the React starter here (StackBlitz)</summary>

Type into the card and press its button. The count changes while the card moves.
Check the status below it: the background ripples only in GPU mode.

<iframe title="Interactive Underglass React starter on StackBlitz" loading="lazy" width="100%" height="620" src="https://stackblitz.com/github/RaananW/underglass/tree/main/examples/starter?embed=1&amp;ctl=1&amp;view=preview"></iframe>
</details>

## Your first layer

Put a sized element **outside every React root** in `index.html`. In an existing app,
make it a sibling of the app's root, not a child rendered by that app. For a shadow
root, put the app's styles in the same shadow root as the stage.

```html
<div id="stage" style="position: relative; width: 320px; height: 220px"></div>
```

In your client entry (`main.tsx`), mount once. Edit the name, then press **Wiggle**:
the whole card rotates, but the value still belongs to `Profile`.

```tsx
import { useState } from "react";
import { createCanvasHosts, mountCanvasApp, Surface, useGPUHost } from "@underglass/react";

function Profile() {
  const gpu = useGPUHost();
  const [name, setName] = useState("Ada");
  return (
    <Surface id="profile" origin="center" className="profile"
      layout={{ x: 20, y: 30, width: 280, height: 160, padding: 16, direction: "column", gap: 8 }}
      appearance={{ background: "white", color: "#1d1b26", radius: 16 }}>
      <label htmlFor="name">Name</label>
      <input id="name" value={name} onChange={event => setName(event.target.value)} />
      <output>Hello, {name}!</output>
      <button onClick={() => gpu.transition("profile", {
        keyframes: [{ offset: 0 }, { offset: 0.5, rotation: 8, scaleX: 1.05, scaleY: 1.05 }, { offset: 1 }],
        timing: { duration: 600 },
      })}>Wiggle</button>
    </Surface>
  );
}

const hosts = createCanvasHosts(document.getElementById("stage")!);
const controller = mountCanvasApp({
  ...hosts,
  onStatusChange: status => console.log(status.mode, status.reason),
}, <Profile />);

const state = await controller.enable();
if (state.mode !== "gpu") console.info("Staying in DOM:", state.reason);
```

`createCanvasHosts` adds the canvas, ordinary DOM host and overlay host. The app starts
in ordinary DOM. `enable()` checks that the browser can draw and hit a real element
before switching to WebGPU. Missing support returns `mode: "dom"` with a reason, not
an exception. Call `controller.disable()` to return to DOM and `controller.dispose()`
when you remove the app.

## How does React stay interactive?

Typing calls the same `onChange` in either mode. React commits the new value and
greeting to the DOM. In GPU mode the browser records the changed layer at paint time
and Underglass refreshes its texture. A rotation alone can reuse that texture: one
matrix moves both the picture and the browser's hit region. React doesn't need a
state update on each animation frame.

Switching modes moves the same root; it doesn't remount `Profile`. Changing its React
`key` or removing it still resets state as usual. See [how clicks follow a moving
control](https://underglass.dev/docs/articles/real-controls-drawn-by-webgpu) for the geometry and its limits.

## Do I need WebGPU or Underglass?

No, not for [HTML-in-Canvas itself](guide-html-in-canvas.md). Choose the smallest tool that
does the job:

| Goal | Approach |
| --- | --- |
| Move or fade a form | Start with CSS transforms and opacity. No canvas needed. |
| Draw one React subtree into a 2D scene | Use refs and `drawElementImage()` in the canvas's `paint` event. The browser updates hit geometry by default. |
| Combine live layers and shaders | With raw WebGPU, manage textures and call `updateElementGeometry()` yourself. Underglass handles both and keeps the DOM fallback. |

### How do I call drawElementImage() from React?

In a browser with native support, this **JSX** example draws a button 24 pixels
from the canvas edge. React handles the click. `drawable=""` sets the HTML attribute
on the child; `paint` is a browser event, so subscribe through a ref, not a React
render callback.

```jsx
import { useEffect, useRef, useState } from "react";

function Counter() {
  const canvas = useRef(null);
  const button = useRef(null);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const node = canvas.current;
    const ctx = node.getContext("2d");
    function draw() {
      ctx.reset();
      ctx.drawElementImage(button.current, 24, 12);
    }
    node.addEventListener("paint", draw);
    node.requestPaint();
    return () => node.removeEventListener("paint", draw);
  }, []);
  return (
    <canvas ref={canvas} content="drawable" width={240} height={64}>
      <button ref={button} drawable="" onClick={() => setCount(n => n + 1)}>
        Pressed {count} times
      </button>
    </canvas>
  );
}
```

This fixed-size example assumes a working API. Don't put the only copy of a control
inside an unsupported canvas: render ordinary DOM instead. See the [2D example](guide-html-in-canvas.md#a-first-example)
for sizing the backing store on high-DPI displays.

## Requirements

- **React:** matching React and React DOM `^18.3.1` or `^19.0.0`.
- **Native GPU mode:** WebGPU and HTML-in-Canvas. Chrome and Edge ship HTML-in-Canvas
  without flags from version 157. On older builds that implement the proposal, try
  `chrome://flags/#canvas-draw-element` and
  `chrome://flags/#enable-experimental-web-platform-features`, or launch with:

  ```sh
  --enable-blink-features=CanvasDrawElement,ElementCanvasTransform --enable-experimental-web-platform-features
  ```
- **No native HTML-in-Canvas:** keep ordinary DOM, or opt into the
  [HTML-in-Canvas polyfill](guide-polyfill.md) if the browser has WebGPU and `Element.moveBefore`.
  Install `@underglass/html-in-canvas-polyfill` separately and add
  `import "@underglass/html-in-canvas-polyfill/auto";` to the client entry before enabling
  GPU mode. Expect extra capture latency; check `controller.state().htmlInCanvas`
  to tell which implementation was tested.

### Why am I still in DOM mode?

The canvas must be **visible on screen** for admission: the check draws and clicks a tiny
probe. Enable from a button near the stage or use `enable({ whenVisible: true })` to
wait for enough of the stage to enter the viewport. It waits again if the stage leaves
while the probe runs. `disable()` and `dispose()` end the wait.

Check `controller.state().reason` against [the troubleshooting table](guide-troubleshooting.md).
The wiggle works in both modes, so seeing motion alone doesn't prove GPU presentation.

### Trying an unreleased build

From the repository root, build the tarballs and install both in your app:

```sh
npm ci --ignore-scripts
npm run pack:library
cd ../your-app && npm install ../underglass/underglass-core-*.tgz ../underglass/underglass-react-*.tgz
```

## What to read next

- [Concepts](guide-concepts.md): layers, the two modes, and what the GPU adds.
- [Motion](guide-motion.md): transitions, groups, `Presence` and animation ownership.
- [Effects](guide-effects.md): ripple, chromatic, dissolve and your own WGSL.
- [Building components](guide-components.md): the standard for components that work here.
- [Troubleshooting](guide-troubleshooting.md): what each fallback reason means.
- [Prerendering and hydration](guide-server-rendering.md): HTML rendered ahead of time.
- [API reference](reference-api.md) for every option.
- The [live showcase](https://underglass.dev/) and its source in
  `examples/showcase`.
