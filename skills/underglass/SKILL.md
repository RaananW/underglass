---
name: underglass
description: Build, change and debug apps that use Underglass (@underglass/react, @underglass/vue, @underglass/core), the framework that draws an app's real React, Vue or plain DOM controls through WebGPU with the browser's HTML-in-Canvas API while clicks, focus and typing stay native. Use when code imports an @underglass package, or the task mentions Underglass, HTML-in-Canvas, Surface layers, mountCanvasApp, GPU presentation of DOM, shader effects or transitions on live HTML, or an app that stays in or falls back to ordinary DOM mode.
license: Apache-2.0
---

# Underglass

Underglass presents one application tree in two ways. It starts as **ordinary DOM**. After an explicit
`enable()`, in a browser with WebGPU and HTML-in-Canvas, the **GPU** draws the same elements from live
captures. Parts of the tree are **layers** that the GPU moves, fades and runs shaders on. Clicks, focus,
typing and the accessibility tree stay on the original elements in both modes, and nothing is cloned.

## Before you write code

- **Do not write this API from memory.** It is newer than most training data and changes with the browser
  API under it. Read the reference file for the task (the table at the end) and use only the exports it names.
- The reference files are copies of the documentation. When `skills-lock.json` gives this skill's source as
  `@underglass/core`, it came with the installed package and describes that version. Otherwise it describes
  the repository at the time it was installed and may be ahead: the installed version is in
  `node_modules/@underglass/core/package.json`, and when an export described here is missing, read
  `CHANGELOG.md` in the installed package before working around it.
- Install the adapter, which brings the runtime `@underglass/core` with it:

| Package | For |
| --- | --- |
| `@underglass/react` | React and React DOM `^18.3.1` or `^19.0.0` |
| `@underglass/vue` | Vue `^3.5.0` |
| `@underglass/core` | Plain DOM, and writing an adapter for another framework |
| `@underglass/html-in-canvas-polyfill` | Optional: GPU mode in browsers without native HTML-in-Canvas |

The Strata components (`@underglass/ui`) are not in these files. Their pages are listed in
<https://underglass.dev/llms.txt>, each with a Markdown copy.

## A minimal React app

The stage is one sized element **outside every framework root**, in the page's HTML:

```html
<div id="stage" style="position: relative; width: 320px; height: 220px"></div>
```

```tsx
import { useState } from "react";
import { createCanvasHosts, mountCanvasApp, Surface, useGPUHost } from "@underglass/react";

function Profile() {
  const gpu = useGPUHost();
  const [name, setName] = useState("Ada");
  return (
    <Surface id="profile" origin="center"
      layout={{ x: 20, y: 30, width: 280, height: 160, padding: 16, direction: "column", gap: 8 }}
      appearance={{ background: "white", color: "#1d1b26", radius: 16 }}>
      <label htmlFor="name">Name</label>
      <input id="name" value={name} onChange={event => setName(event.target.value)} />
      <button onClick={() => gpu.transition("profile", {
        keyframes: [{ offset: 0 }, { offset: 0.5, rotation: 8 }, { offset: 1 }],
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

Vue has the same shape with `@underglass/vue` (`mountCanvasApp(options, App)`, composables), and plain DOM
uses `mountApplicationModule` from `@underglass/core`: see [other frameworks](references/guide-frameworks.md).

## Rules that keep GPU mode on

Breaking one of these does not break the app. Underglass returns to ordinary DOM and says why, which is
exactly the failure to avoid.

1. **Mount once.** `mountCanvasApp` owns the one persistent root. Do not create a second root for the
   stage, and never move or clone its container.
2. **GPU is an explicit `await controller.enable()`.** It resolves to a state and never throws for missing
   support. The stage must be visible on screen while it runs; use `enable({ whenVisible: true })` when it
   may not be.
3. **A layer is one element:** a `<Surface>`, or your own element enrolled with `useSurfaceRef({ id })`,
   which must be a direct child of the Underglass root. Layers do not nest. `<Box>` is layout inside a
   layer, not a layer.
4. **The runtime owns a layer root's `transform`, `translate`, `rotate`, `scale`, `opacity` and
   `transform-origin`.** Never set or animate them with CSS, a style binding or `element.animate()`. Use
   the `transform` prop, `setTransform`, `transition`, `Presence` or `createMotion`. Everything inside the
   layer may animate freely.
5. **`Surface`, `Box` and `NativeScroll` take no `style`.** Their inline style comes from `layout` and
   `appearance`; use `className` (`class` in Vue) for the rest.
6. **No `z-index` on a layer.** Layers paint in DOM order.
7. **Keep every painted pixel inside the layer's box.** Shadows, outlines and overflowing content are cut
   off or cause a fallback: put shadows on an inner element, and clip or scroll content.
8. **Rotated or tilted layers** must not sit inside a scrolling or clipping ancestor, and must not hide
   their own overflow. No CSS-transformed ancestor around the stage or a layer.
9. **`<dialog>`, `popover` and `contenteditable` need ordinary DOM.** Render them through `<NativeOverlay>`,
   or give a library's portal `container` prop `useNativeOverlayHost()`. Text inputs and textareas are fine
   inside layers.
10. **Shader effects go on decorative layers** (`decorative`: inert, `aria-hidden`, no controls). A layer
    with controls takes a material, or an effect transition that holds its content inert while it runs.
    Never mark interactive content `aria-hidden` to make it eligible.
11. **Never render a display copy of a control** or position a duplicate where the GPU drew something.
12. **Unmount a `Surface` instead of hiding or collapsing it.** A zero-sized or detached layer falls back.
13. **Custom WGSL is trusted application code.** Never build it from user input.

## Motion and effects in short

- `gpu.transition(id, { keyframes, timing })`: numeric keyframes (`x`, `y`, `rotation` in degrees, `scaleX`,
  `scaleY`, `opacity`, `tiltX`, `tiltY`), durations in milliseconds. An omitted channel means its identity
  value, not "keep the previous one". The handle's `finished` resolves with a status.
- `gpu.setTransform(id, transform)` is safe to call every frame (drag, springs). It does not re-render.
- `<Presence>` keeps its children mounted through an exit motion or effect.
- `gpu.setEffects(id, [...])` on a decorative layer: `ripple`, `chromatic`, `dissolve`, or `custom` WGSL
  from `defineEffect`. Each descriptor states `bounds`, `interaction`, `media` and `fallback` explicitly.
- `gpu.effectTransition(id, burnTransition, { duration })` takes a layer with real controls out or in
  through an effect; `effectHandover` swaps two layers.
- All motion works in both modes. Effects are GPU-only: ordinary DOM shows the original content.

Details: [motion](references/guide-motion.md), [effects](references/guide-effects.md).

## When the app is in DOM mode

Ordinary DOM after page load is by design. After `enable()`, read why from the state:

```ts
const { mode, reason, reasonCode } = controller.state();
```

- Look the reason up in [troubleshooting](references/guide-troubleshooting.md), which maps each one to its
  rule and fix. Compare `reasonCode` in code; the wording of `reason` may change.
- A reason that names WebGPU, HTML-in-Canvas or `moveBefore` as unavailable is about the browser, not the
  app. Native support is Chrome and Edge 157 or later; see [the polyfill](references/guide-polyfill.md) for
  the others.
- Fix the cause, then call `enable()` again. Do not hide a fallback by removing `enable()`, retrying in a
  loop or cloning content.

## Checking your work

Motion runs in both modes, so seeing it move does not prove GPU presentation. In Chrome or Edge 157 or
later: enable, use every control, move or rotate the layer, click the controls where they now appear, and
check that `controller.state().mode` is still `"gpu"`.

## Reference files

Read the one the task needs. `reference-api.md` is long: search it for the export's name.

| File | Read it when |
| --- | --- |
| [guide-getting-started.md](references/guide-getting-started.md) | Starting an app; install, requirements, browser flags |
| [guide-concepts.md](references/guide-concepts.md) | The two modes, layers, admission, limits and budgets |
| [guide-motion.md](references/guide-motion.md) | Transitions, groups, `Presence`, taking over CSS or Web Animations |
| [guide-effects.md](references/guide-effects.md) | Effects, colour filters, custom WGSL, materials, effect transitions |
| [guide-components.md](references/guide-components.md) | Writing or adapting a component, or using a UI library inside a layer |
| [guide-troubleshooting.md](references/guide-troubleshooting.md) | `enable()` stays in DOM, or GPU mode ends |
| [guide-polyfill.md](references/guide-polyfill.md) | GPU mode in browsers without native HTML-in-Canvas |
| [guide-frameworks.md](references/guide-frameworks.md) | Vue, plain DOM, or writing an adapter |
| [guide-server-rendering.md](references/guide-server-rendering.md) | Prerendering and hydrating a React app |
| [guide-astro.md](references/guide-astro.md) | An Underglass app in an Astro island |
| [guide-html-in-canvas.md](references/guide-html-in-canvas.md) | The browser API itself, without Underglass |
| [reference-api.md](references/reference-api.md) | Any export, option, `state()` field, budget or versioning rule |
| [reference-effects.md](references/reference-effects.md) | The exact validation, time and fallback rules of effects |
| [reference-worker.md](references/reference-worker.md) | The opt-in worker compositor |
| [reference-distribution.md](references/reference-distribution.md) | Package entries, peers and the browser contract |
