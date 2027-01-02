# @underglass/core

## 1.2.3

### Patch Changes

- a897c15: A layer that is resized keeps its native hits where its pixels are, in every frame, also when only its padding or border resized it. A layer that grew stayed on screen at its old size and place until its new capture was drawn (two frames, or all of a CSS transition), while its hits already had the new ones, and the draws of all layers waited for it. It is now drawn at its new place from its last capture at once, the part it gained takes hits when it is drawn, and the other layers move on meanwhile. Until then a rotated or tilted layer still takes hits in some or all of the part it gained: the browser cannot clip those exactly (WICG html-in-canvas#186).
  
  Checked with Canary 162.0.8244.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). The Chromium hotlist page loaded without readable rows.
- 05cb891: An Instrument layer's shadow map (64 MB at the default size) is still released with its scene if a Babylon Lite update renames the internal field that holds it.
- 4e416d5: A busy machine no longer ends GPU when a page adds a layer, enlarges one or changes a custom effect. The GPU had 1.5 s to prepare such an update, and a slower one fell back to the ordinary DOM until the next `enable()`. Now `state().reason` reports `GPU update slow` after 1.5 s (with a console warning, counted in `metrics.slowSuccessors`) and the update goes on; only one that is still not ready after 15 s falls back. GPU errors still fall back at once.
  
  When an update is not ready after 250 ms, the layers already on screen go on without it: their content changes, their moves and a resized output are drawn, and their native hits stay where their pixels are. Before, the screen kept its last frame until the update was ready. While a layer shrinks, only the layers that changed are captured, no longer all of them.
  
  Checked with Canary 162.0.8246.0 and 162.0.8247.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04).

## 1.2.2

### Patch Changes

- 7e31858: A page element over the stage's top left corner, such as a fixed header's link, no longer turns tilted layers off. `enable()` now makes its hit-test checks where the stage is free. If no place is free for the tilt check, `metrics.admission.last.projective.result` is the new value `"covered"` instead of `"failed"`: tilt stays refused, and the next tilt checks again. A browser whose hits are wrong on the free stage still reads `"failed"`.
  
  Checked with Canary 162.0.8242.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04).
- 688978b: A frame that changes the DOM and is drawn anyway (motion, a write, a playing effect) is drawn once instead of twice. The browser presents a WebGPU draw made in its native paint event only with the next frame, where core's next draw replaced it. The paint now uploads the new pixels and leaves their draw to the next frame, which makes it only when nothing else is drawn first. What is presented, and when, does not change, with two exceptions. If the GPU rejects such a draw, one blank frame is presented before the ordinary DOM returns, where the DOM came back without one before. And parts of an Instrument layer that finish loading or building between the paint and that draw are shown in it. `settle()` waits for that draw.
  
  Checked with Canary 162.0.8242.0 and 162.0.8243.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). Of the Chromium hotlist only the first rows could be read.
- d1e95f5: Resizing the frame no longer turns GPU off for good when a rotated layer crosses its edge. The presentation check made between the resize and the next layout pass compared the new frame with the output canvas's old size and refused the layer (`Viewport clipping requires positive axis-aligned layer transforms`). It now measures the canvas again before it refuses. A canvas that really does not end where the frame does is still refused.
  
  Checked with Canary 162.0.8242.0 on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). The Chromium hotlist showed only its first rows.
- 7f9f91e: Starting GPU presentation no longer adds to a page's Cumulative Layout Shift. Chrome 158 to 160 recorded a layout shift for the root container when it moved into the output canvas, although nothing moved on screen: up to 0.12 on a page with a wide panel. The ordinary host is now hidden before the move instead of after it, so Chrome records nothing.
  
  Checked with Chrome 159.0.8154.113 and Canary 162.0.8242.0 (which no longer has the bug) on Windows 11; WICG HTML-in-Canvas proposal `dc97a598` (2026-12-04). The Chromium hotlist was not checked.

## 1.2.1

### Patch Changes

- a339165: Ship the `underglass` agent skill inside the packages, so an AI coding agent reads the documentation of the version a project installed. Run `npx skills sync` in a project that depends on `@underglass/react`, `@underglass/vue` or `@underglass/core`: the `skills` CLI links the skill from `node_modules`, and it is updated with the package. `@underglass/core` carries the files (`skills/underglass`: a `SKILL.md` and the Guide and Reference pages, about 260 KB unpacked, never imported by an entry), and the adapters name it in the `skills` field of their manifests.
- 6788cbd: Update `@babylonjs/lite` to 1.48.0 in `@underglass/core` and `magic-string` to 1.5.3 in `@underglass/css-compiler`. The Underglass API and behaviour are unchanged.

## 1.2.0

### Minor Changes

- 4720ec1: Add `@underglass/core/filters` for typed colour matrices, exposure, contrast, saturation and duotone. React and Vue can switch looks and adjust a decorative layer without writing WGSL or recompiling the shader.

## 1.1.0

### Minor Changes

- 268b670: Effect handover: one call takes a layer out through a transition effect while another comes in.
  
  - `controller.effectHandover(from, to, effect, { duration, delay?, easing?, offset? })` runs the two effect
    transitions on one clock and returns one `{ finished, cancel }`. Both layers change in the same frames, a hidden tab
    or a shader that still compiles holds both, and the frames capture and upload nothing, so a page or a card can be
    swapped for another without sequencing two calls by hand.
  - `effect` is one transition effect for both layers, or `{ out, in }` for each its own. `offset` starts the arriving
    layer that many milliseconds after the leaving one (0 by default; negative starts it first).
  - The layer that left ends gone and held, as after `effectTransition` with `direction: "out"`, so removing it when
    `finished` resolves shows no frame of it in between; the layer that arrived ends as it is, interactive.
  - `cancel` ends both runs and leaves each layer as it is. A handover in the other direction with the same effect
    turns both layers round from where they are. A call that is refused for either layer changes neither.
  - New types: `HandoverEffect` and `EffectHandoverOptions`, also exported from `@underglass/react` and
    `@underglass/vue`.
- bcea39c: Effect transitions: a layer with real controls can leave or arrive through an effect.
  
  - `controller.effectTransition(id, effect, { duration, delay?, easing?, direction? })` runs a transition effect on a
    layer over time and returns `{ finished, cancel }`. The content is inert meanwhile and the frames capture and upload
    nothing. `out` (the default) ends with the layer gone and holds it so until it is removed, so removing it when
    `finished` resolves shows no frame of it in between; `in` ends with the layer as it is, interactive. A run of the
    same effect continues a running one from where it is. Reduced motion completes at once, and a hidden tab pauses it.
  - Eight transitions, each a separate export that a bundler drops when it is not imported: `dissolveTransition`,
    `burnTransition`, `irisTransition`, `scanTransition`, `mosaicTransition`, `exposureTransition`,
    `blindsTransition` and `waterTransition`. They size themselves from the layer.
  - `defineTransitionEffect` defines your own from 1 to 3 operations and a function of the progress.
  - `Presence` (React and Vue) takes `{ effect, duration, delay?, easing? }` as its `enter` or `exit`.
- 21d65a2: Four more built-in transition effects for `controller.effectTransition` and `Presence`, each a separate export that a
  bundler drops when it is not imported:
  
  - `pixelateTransition`: the layer breaks into blocks that grow, then drop out one after the other.
  - `glitchTransition`: horizontal slices tear sideways, the colour channels part, and bands drop out.
  - `genieTransition`: the layer is drawn into a funnel and poured through a point at the middle of its bottom edge.
  - `foldTransition`: the layer folds up like a sheet of paper, into four panels that close on its top edge.
  
  Like the others they size themselves from the layer and need WebGPU.

### Patch Changes

- c0f8d3c: Update the rendering engine, Babylon Lite, to 1.45.0. Nothing changes for apps.
- 88f247f: Fix one frame of the old content after an exit through an effect. `Presence` removes its children in a commit after
  the exit effect has taken them away, and released the layer in that commit, while the layer's texture still held the
  children until the browser had painted the layer without them: for one frame they were shown again, whole. Cancelling
  the handle of a layer that has gone (a completed `out` of `effectTransition` or `effectHandover`) now takes effect
  with the capture of content that changed in the same task, so the layer is released in the first frame that shows the
  new content. With the content unchanged it is released when the task ends, and a running transition is cancelled at
  once, as before.

## 1.0.0

### Major Changes

- 6e2f66a: Underglass is stable. From this release on, a breaking change to the public API comes only in a major version.
  
  Nothing has to change in an application that runs on 0.9. The worker and build entries and Strata's reference and conformance entries are advanced and may still change in a minor release. Diagnostics, exact pixels and the lowest browser version for GPU are not part of the promise. [Versioning and stability](https://github.com/RaananW/underglass/blob/main/docs/api.md#versioning-and-stability) has the details.

## 0.9.3

### Patch Changes

- 5d7bd1a: `controller.state()` now has a named type, `CanvasState`, exported with `CanvasAdmissionState` and `CanvasLayerState`. Its documented fields (mode, reason, admission, layers and a few flags) are the stable part. The counters and renderer details are typed as `CanvasDiagnostics`: they are for tests and bug reports, and may change in any release. Nothing changes at runtime.
- 8451c40: `CompiledProgramSet` and `WorkerProgram` are now described by Underglass's own types, `ShaderProgram` and `ShaderBinding`, instead of types from Babylon Lite. An engine update can no longer change them. `bindings` is now a required field, as the runtime has always required it. Programs made by the CSS compiler and `workerCompositorProgram` are unaffected.
- a77b384: A slow GPU no longer leaves the page in DOM mode. Starting GPU gave up when its check or its first shaders took over 1.5 seconds, as they can on a busy machine or a slow device. Now `state().reason` reports "GPU admission slow", the ordinary DOM stays presented and GPU starts when the work is done; only a GPU that gives no answer for 15 seconds still fails. `state().metrics.admission.slowSteps` counts the slow steps.
- 00dd465: Fix custom Instrument parts refusing a glB or glTF with more than 4,096 nodes. The limit now grows with the number of nodes in the file.
- 75fe26b: Fix the worker compositor staying in `restoring` mode when its worker reports a failure while the controller is stopping, after the original DOM is already back.

## 0.9.2

### Patch Changes

- df953cc: Harden `@underglass/core` and `@underglass/css-compiler` safety:
  - Cap glTF node hierarchy visits against DAG fanout and validate GLB headers/chunks, buffer views, strides, and byte alignment.
  - Clean up partially allocated pass renderers, background wrappers, and textures when pass creation, presentation, or reconciliation throws.
  - Use `WeakMap` interning for `passShaders` to avoid retaining dropped effects and guard projective `w <= 1e-6` near/behind the horizon.
  - Make `enable({ whenVisible: true })` thresholds probe-aware and layout-responsive so compact or boundary-positioned stages do not stall.
  - Replace cross-realm `instanceof` checks in `createCanvasHosts` and `createMountBoundary` with realm-safe HTML element checks.
  - Hoist a single compiled IIFE per chunk in the Vite CSS compiler plugin and remove deprecated `css.devSourcemap` overrides.
- 30275c0: Lazily code-split the 3D Instrument stack (`instrument-pass.js`) out of the initial `@underglass/core` entry bundle so 2D, Relief, and Objects consumers only download and parse it on demand, and strip comments and redundant whitespace from embedded WGSL shaders at build time.
- dabfc79: Fix worker compositor teardown deadlocks on hidden tabs and faulted workers, close snapshots and reply cleanly when `waitForGpuIdle()` rejects in the worker thread, close untransferred admission-probe snapshots on error, and reset the `paintRequested` latch after failed or suspended paints.
- f8ef532: Optimize `@underglass/core` 2D compositor GPU sampling, uniform staging, shader caching, and animation `seek()`:
  - Add a 1-tap fast path in WGSL `filtered()` for pixel-aligned texels and deduplicate RGB sampling in `layerBody()` when chromatic aberration is inactive (reducing 12 texture taps per pixel to 1 tap on aligned layers and 4 taps on rotated/scaled layers), plus early exits for zero-amplitude `warp()` and empty effect slots.
  - Compute tight conservative projected bounding boxes (`pad = 4`) for compiled-motion passes using `writeProjectedBounds()` with a full-frame horizon fallback (`w <= 1e-6`), and replace per-frame `DOMMatrix` / temporary array allocations with direct 2D affine inversion and reusable per-pass `Float32Array` uniform buffers (`layerUniforms` / `compositionUniforms` `out` parameter).
  - Cache generated WGSL per `PassShaders` key and per-`GPUDevice` shader validation promises in `WeakMap`s in `createSurfaceRenderer()`, avoiding repeated `layerShader()` / `createShaderModule()` work without retaining disposed definitions or devices.
  - Eliminate duplicate `timeline.sample()` and ownership `check()` calls during `prepareAnimation()` initialization and `playback.seek()`.
  
  Upstream and browser verification record:
  - WICG HTML-in-Canvas proposal (`WICG/html-in-canvas` `main`): `dc97a5982adc7df0e09ac96323198abc21d485f0` (`2026-12-04T01:15:57Z`).
  - Chromium hotlist `https://issues.chromium.org/hotlists/6783002`: Google Issue Tracker returned a client-side JS shell over plain HTTP fetch; issue list and statuses could not be inspected from this environment.
  - Tested browser build: `Google Chrome 159.0.8152.0 canary` (headless and `--headed` on macOS).
- 3a84a36: Optimize `@underglass/core` worker frame throughput and memory by replacing per-frame stats history cloning with bounded `Float64Array` ring buffers and incremental frame ACK deltas, deferring mailbox `ImageBitmap` capture until the in-flight worker slot opens, and batching multi-layer texture resize replacements behind a single `waitForGpuIdle()` fence.

## 0.9.1

### Patch Changes

- 865e701: Babylon Lite 1.43.0. Lite now fits shadow maps to instanced parts itself, so core no longer does. A browser that exposes WebGPU but has no adapter is still reported as "WebGPU adapter unavailable": Lite renumbered that error from `#54` to `#70`.
- 79605db: Brushed and rough Instrument parts reflect the studio the right way up. Babylon Lite 1.44.0 fixes a 180° turn in its blurred reflections. You can see the difference on layers that don't reflect the page: every Instrument layer after the first four on a stage, and layers with `environment.page` off. Their brushed metal is mostly brighter, and looks more like the layers that do reflect the page. Polished parts and glass look the same.
  
  The Rendering Model's draft version 4 drops the turn too, so the expected colours in `instrument-4.json` change. `environmentTurn` in `@underglass/ui/reference` is deprecated and no longer used.

## 0.9.0

### Minor Changes

- dc1f311: GPU-owned motion follows the element's own `transform-origin`. `ownAnimation`, `ownCSSAnimation` and `createMotion(...).own()` used to refuse an element unless its origin was `0 0`, so an ordinary rotating or scaling animation, with the CSS default `50% 50%`, could not move to the GPU. Any 2D origin in pixels or percentages now works, and pixels and hits pivot where the browser's own animation does. Compiled motion still needs `0 0`.

### Patch Changes

- 1eb6dcc: Core compiles ahead of time with fewer changes. A few patterns a static compiler cannot type or a non-browser host cannot run are written another way: objects handed to Babylon Lite name their fields instead of spreading, `state()` copies its metrics without `structuredClone`, and matrices are compared by their fields instead of through `toFloat64Array()`. Nothing changes in a browser.
- 7cda87d: Transforms follow the element's `transform-box`. With `transform-box: content-box` (or `fill-box`) on an element with padding or borders, GPU-owned motion turned and scaled about the wrong point, and so did ordinary DOM for a layer with a rotation, scale or tilt, so it jumped when GPU turned on or off. Both now pivot where the browser does. Compiled motion on such an element, whose shader can only turn about the top left corner, is refused instead of drawn in the wrong place.
- 887473d: A frame that moves one layer no longer recomputes and reads back the native geometry of the others. A layer's matrix, clip and applied transform are checked again after any change to the page, the frame or the layer, and after every native paint; in between, the browser still holds what was read back. Nothing visible changes.

## 0.8.0

### Minor Changes

- 0f1e4ff: Removed the deprecated APIs, ahead of 1.0. Each had a replacement or no effect:
  
  - The `/experimental-worker` and `/experimental-worker/thread` subpaths of `@underglass/core` and `@underglass/react`: import `/worker` and `/worker/thread`, the same modules.
  - The `captureHost` mount option: native capture happens on `outputCanvas`, and the option was unused. Remove it; the element you passed is no longer removed on `dispose()`.
  - `admissionPolicy: "automatic"`: it behaved exactly like `"explicit"`, the default. It now throws; omit the option. `AdmissionPolicy` is now just `"explicit"`.
  - `state().admission.pending` (always `false`), `state().admission.attempts` (always `0`) and `state().runtimeResources.readmissionFrames` (always `0`): count admission attempts with `state().metrics.admission.attempts`.

## 0.7.1

### Patch Changes

- 7e3da5d: GPU-owned motion works in Chrome as it ships. Chrome exposes `KeyframeEffect.iterationComposite` only with `--enable-experimental-web-platform-features`, and Underglass required it to read `"replace"`, so in Chrome 157 and later without that flag every animation handed to the GPU (`createMotion`, owned CSS and Web Animations) was refused. A missing `iterationComposite` now counts as the spec default, `"replace"`.

## 0.7.0

### Minor Changes

- e1cf0f3: The worker compositor is no longer called experimental. `@underglass/core` and `@underglass/react` export it at the new paths `/worker` and `/worker/thread`, which are the documented names from now on. The old `/experimental-worker` and `/experimental-worker/thread` paths are deprecated aliases: they keep working and resolve to the same modules as the new paths (one file each, so a program that imports both gets one `WorkerCanvasController` class, not two). Switch the import path at your convenience; the aliases will go in a later breaking release. The diagnostic reasons of the worker backend lost the word "Experimental": `Worker backend; explicit enable required` and `Worker GPU; fixed native geometry; decorative animation only` replace the old texts, so code that matches the old strings must follow.

### Patch Changes

- f0ea56b: A React commit that changes only content inside a layer is now drawn once instead of twice. The commit's reconcile used to ask for
  a draw of the pixels already on screen, and the paint that uploads the new capture then drew again. The reconcile now asks for a
  draw only when it applied or cleared native geometry, so typing into a native input costs one draw per character.
- 5d07ff0: `admissionPolicy: "automatic"` is deprecated: it behaves exactly like `"explicit"`, the default, so omit the option.
  `state().admission.pending`, `state().admission.attempts` and `state().runtimeResources.readmissionFrames` are
  deprecated with it (always `false`, `0` and `0`); admission attempts are counted in `state().metrics.admission.attempts`.
  Under either policy, a diagnosed fallback from GPU now reports `state().admission.intent` as `"blocked"` with its reason,
  as a refused `enable()` already did; before, only `"automatic"` did. The dead readmission hooks are removed.
- f489a7c: At fractional display scaling (125%, 150%, 175%), the GPU output canvas's bitmap now matches the canvas's real device pixels (`devicePixelContentBoxSize`), so the browser no longer stretches it by up to a device pixel. Browsers without that box, and emulated DPR, keep the previous rounded size.
- 080e759: A GPU frame now measures the frame size and each layer's matrix and clip once, rather than in every step that asks
  for them (the presentation policy, the native hit geometry, the uniforms, the lights and the instrument pass). The
  measurement lives for one frame's policy pass and draw only, and a reconcile, a resize, a scroll or a transform
  write in between measures again. On a page of 8 layers at 2 device pixels per pixel, the frame's size is read 2
  times a frame instead of 86, and a frame's work costs about 13% less (mean 1.6 ms instead of 1.85 ms at a 4x CPU
  slowdown).
- f34ee42: Underglass no longer calls itself experimental; the README of each package is updated. The packages stay 0.x, so the API may still change between minor versions.
- b84c7e9: `enable({ whenVisible: true })` waits until enough of the stage is in the viewport for the admission probe (96 CSS pixels per axis, or all of a smaller stage), admits then, and waits again if the stage leaves the viewport while the probe runs. While it waits, `state().admission.waiting` is `"visible"`, and `disable()`, `dispose()` or another `enable()` end the wait. An admission refused because the stage is off screen now carries `state().admission.reasonCode: "offscreen"`, so a page no longer has to match the reason's text. The new `EnableOptions` and `AdmissionReasonCode` types are exported from core and both adapters.
- 24b6ae7: GPU admission no longer fails at 125%, 150% and 175% display scaling. The output bitmap is the frame size times the
  device pixel ratio, rounded, so on an axis where that rounds up the browser draws an element slightly larger than its
  size times the ratio (at 150% and 721 CSS pixels, 1082 device pixels instead of 1081.5). The admission probe sized its
  texture by the ratio alone, found the browser's image one pixel larger and fell back to ordinary DOM: every odd window
  width or height at 150%, and about half of all window sizes at 125% and 175%. The probe texture now follows the
  canvas's own bitmap-to-CSS scale.
- d74ea00: The Instrument pass does less work per frame: the shader materials' uniforms are written only when the values they come from change, the placement, hidden-object and composite checks compare numbers instead of building strings, the world matrix and the effect and material uniforms are written into reused arrays, and the budget checks moved into two pure, unit-tested functions. Nothing visible changes.
- 56c77d2: `controller.invalidate(layerId)` now recaptures only the layer it names. Its paint can name no changed element, and core used to read
  that as "anything may have changed" and recapture every layer. Core now remembers that it asked only for the layers it marked. A paint
  core did not ask for still refreshes every layer it cannot attribute.
- af7d540: A React commit that updates several Surfaces now reconciles and checks the presentation policy once, not once per Surface. Each
  `update()` used to run its own reconcile and a policy pass over every layer inside the commit; they now share the commit's
  `requestReconcile()` microtask, which still runs before the browser renders or dispatches the next input event. Comparing transforms
  no longer serializes them to JSON. Measured on a commit that moves four Surfaces, its median cost halves (about 3 ms to 1.5 ms, and
  6.5 ms to 3 ms at a 4x CPU slowdown).
- 47b6eb2: `WorkerCanvasController`, the main-thread controller of the experimental worker compositor, moved from `@underglass/react/experimental-worker` to `@underglass/core/experimental-worker`, which now exports it with its `WorkerControllerOptions`, `WorkerControllerState` and `WorkerSurfaceLayout` types. `@underglass/react/experimental-worker` re-exports it, so React code is unchanged. `state()` now has a declared type. Disabling or a failure no longer sets the ordinary host's inline `display` to `block`: the host gets back the inline value it had before admission hid it.

## 0.6.2

No changes in this release.

## 0.6.1

### Patch Changes

- 2067b0e: A timeline's `cubic-bezier(...)` easing is now parsed in linear time, so a long run of spaces in it can no longer stall the parse, and the Select's reading of a server-rendered `<option>` run checks the markup between options in one pass. Both accept and reject the same inputs as before.

## 0.6.0

No changes in this release.

## 0.5.0

### Minor Changes

- edc754a: `frameWorkMs` now times the whole draw, the policy check included, where it started after that check and reported less than half of a frame's cost on an animated page. Reported values grow for the same work: if you chart `frameWorkMs` (from `onMeasure` or `state().metrics`), expect a step up at this version, not a regression. A new kind, `frameTickMs`, reports the work of the runtime's own frame callbacks apart from the frames they draw: the clock that advances owned animations and playing effects, the frame callback the running transitions share, and each `animate()` or `advance()` step. It reaches `onMeasure` and `state().metrics.timings` like the other kinds, and never overlaps `frameWorkMs`. The API reference now says what each kind covers and leaves out; neither covers the browser's style, layout and paint, or GPU execution.
- 967461b: The presentation policy check runs once per frame where it ran several times with the same inputs. A frame of owned playback or playing effects ran it twice and now runs it once, and each owned animation's source check (its computed style, keyframes and timing) runs once a frame, not three times. Running transitions share one frame callback: a group of N layers runs one check for all of them plus the draw's, not N + 1. The same things are checked, in the same frame, with the same recovery; when a transition's own motion breaks the contract it is still the one cancelled with the reason. On a test page with eight owned animations, with the CPU slowed four times, the main thread's JavaScript per frame fell by about a quarter.
  
  Two new counters, `state().metrics.policyPasses` and `state().metrics.ownershipChecks`, make the checks countable. `state().runtimeResources.controllerFrames` now counts the shared transition callback once, however many transitions run, where it counted one per transition.
- 64a8357: A layer that is detached from the document or has no size no longer turns GPU mode off the moment it is seen. A React commit passes through such states for a task: it removes an element before a passive effect's cleanup releases its enrollment, hides a layer that a later effect shows again, or swaps a `key` that removes one element and enrolls another under the same id. On the GPU these are now decided at the next frame boundary, before that frame is presented: until then no GPU frame is drawn and no hit geometry changes, so the screen keeps the frame it already shows. A layer that was released by then simply leaves, and one that is back is drawn with its current pixels. A layer that is still detached or zero-sized falls back to ordinary DOM in that first frame, with the same reason as before (`Detached enrolled layer`, `Zero-sized layer`). Admission, and every other structural check, still decide at once; content that overflows a layer and `z-index` on a layer still leave GPU mode immediately. Two new counters, `state().metrics.deferredStructure` and `state().metrics.heldDraws`, count the layers held for a frame boundary and the draws withheld meanwhile. A fallback with a layer whose element was already removed no longer fails while it restores ordinary DOM.

## 0.4.1

No changes in this release.

## 0.4.0

### Minor Changes

- cfac7eb: Custom displacement effects: `defineEffect` takes `geometry: "displacement"`, a WGSL function that returns the position in the layer each pixel is drawn from. It is a sampling operation of an effect chain (`kind: "custom"`), so it can move, stretch, split or take away a layer's pixels during a transition, and one chain may hold a displacement and a colour function. A position outside the layer draws nothing, and nothing is drawn outside the layer's box. Materials refuse it.
- 0c21def: Writes are drawn once per frame. `setTransform`, `setOrigin` and a `Surface`'s committed layout or transform used to draw at once; they now change state in the call (hits and `getBoundingClientRect()` follow in the same task) and are drawn with the frame, like effect and material updates. Every write made in one task appears in the same frame, in the state the task left, so a pose written and replaced in one task is never shown, also when a layer is enrolled between the two. A frame loop is drawn in the frame it wrote in, whichever way it asks for its frames.
  
  Changed timing: code that wrote a transform and read the canvas's pixels in the same task now reads the previous frame. Wait for a frame, or `await controller.settle()`.

### Patch Changes

- 4054e2f: The npm pages of all five packages link https://underglass.dev as their homepage.

## 0.3.0

### Minor Changes

- 29e1c82: Prerendering and hydration for the React adapter. `prerenderCanvasApp(children, renderToString)` renders an application to HTML without a DOM (a server or a build), and `mountCanvasApp({ ...hosts, hydrate: true }, children)` hydrates it in place: React attaches to the served elements, and those same elements are what GPU presentation draws. `createCanvasHosts(frame)` now adopts prerendered hosts, and core gains the framework-neutral `canvasHostsMarkup(content)` and the `hydrate` runtime option (also for `mountApplicationModule`). `NativeOverlay` renders nothing while prerendering and hydrating and mounts right after. `compileStyle` no longer needs the browser's CSS parser to run: without one it refuses only values that hold something no colour does. See the new guide, "Prerendering and hydration".

## 0.2.5

### Patch Changes

- e487884: Babylon Lite 1.39.2. A browser that exposes WebGPU but has no adapter is still reported as "WebGPU adapter unavailable": Lite 1.39 renumbered that error from `#47` to `#54`.

## 0.2.4

No changes in this release.

## 0.2.3

### Patch Changes

- d920425: `state().htmlInCanvas` names the HTML-in-Canvas implementation the latest admission tested: `"native"` for the browser's own, `"polyfill"` when `@underglass/html-in-canvas-polyfill` stands in for it (read from the global it publishes; core does not import it), or `null` before the first admission. Diagnoses and bug reports from a polyfilled page no longer look like native ones.
- 55f7c0b: When the browser exposes WebGPU but has no usable adapter (for example Firefox on a machine without a WebGPU adapter), `enable()` now stays in DOM mode with the reason `GPU admission failed: WebGPU adapter unavailable (navigator.gpu.requestAdapter() resolved no adapter): ...` instead of the opaque `GPU admission failed: Error: #47` from the underlying engine. Behaviour is unchanged: this is a factual lack of browser support, so the surface remains ordinary DOM.

## 0.2.2

### Patch Changes

- 73fa6e1: Package READMEs: no stale version in the first line, install commands, links to underglass.dev and the repository, and absolute documentation links that work on npm. The Strata README describes everything the package ships, not only its first tier.

## 0.2.1

### Patch Changes

- 4631168: A stage inside a shadow root now gets GPU. Before, `enable()` always stayed in DOM there with "Functional native geometry/clip probe failed interior/clipped hit testing (possibly occluded)": admission proved native hit geometry with `document.elementFromPoint`, which retargets every hit inside a shadow tree to the shadow host, so the probe was never found. Admission's three hit proofs (probe geometry, frame bounds, projective hits) now ask the output canvas's own root, its shadow root when it is in one. The `!important` pre-scan (animation ownership, and declarative transitions in ordinary DOM) now also reads the shadow root's `styleSheets` and `adoptedStyleSheets`, so a matching important transform/opacity rule there is refused like one in the document (before, it was missed and ownership was accepted). New browser test `core-shadow-root.test.mjs` (page `core-shadow-root.html`): inside an open shadow root GPU is admitted with the healthy reason, a recoloured swatch shows fresh pixels, clicks and typing reach the original button and field, and after `setTransform` the pixels and native hits move with the layer while the old place no longer hits it, at DPR 1 and 2, headless and headed.
  
  Upstream check (AGENTS.md): WICG html-in-canvas default-branch HEAD 5fb3df86d84de598c7f0fcfc5ee53de1df067e7d (2026-10-09T22:49:17Z), checked 2026-10-30; the proposal's shadow DOM issues (#52, #116) are closed. The Chromium hotlist 6783002 shows only a sign-in page to a script (tracker access limit). Tested build: Chrome Canary 159.0.8133.0 on Windows 11, headless and headed. `ShadowRoot.elementFromPoint` finds the drawable probe and the layers' controls at their `canvasTransform` positions on that build (the new test's hit checks).

## 0.2.0

### Minor Changes

- 9af1bff: Add emitters and the pointer light: version 4 scenes of the `relief`, `objects` and `instrument` materials take `emitters` (point lights in layer px: `position`, `colour`, `strength`, `radius`, `reach: "outset" | "layer"`, `face`), `protected` (the layer's text runs, or `"extent"`) and `feather`. Each lit layer gets a face pool pass right after its own pass that multiplies what is on the canvas by `1 + E` over its box and outset, so a lamp lights its faceplate and the page or panel past its edge; the relief shading adds each emitter's highlight on bevels, object sides and domes; Instrument parts are lit by Babylon Lite clustered lights with the same values. Inside protected rects (or each cell of a protected box) on a relief face, the face's whole change (relief, part shadows and light) stays within `interior.max`, and a layer adds no light to lower layers' text under its outset; text on bare ground, inside no relief entry, still takes the relief's cast shadows at full strength, as before. A layer draws the 64 emitters with the most reach into it and reports the rest in `state().emitters` (never a validation error). The new `MaterialHandle.setEmitters(emitters)` moves lights every frame (the pointer light) with uniform writes only: no capture, upload, hit-geometry change or rebuild, and core draws every frame a light was written. For `instrument` scenes the format limits change: `emitters` up to 1,024 (was 64), `protected` up to 4,096 rects (was 64; more than 64 protect the whole box), `feather` 0..16 (was 0..1,000: an Instrument scene with a larger feather now fails validation). `state().emitters` reports each layer's emitters, drops, guard and face pass, with `emitterGpuMs` measurement samples and `resources.lightPasses`. New exported types: `SceneEmitter` and `ProtectedRects`.
- 942a333: Ignore mutation records that change nothing: the runtime observes attribute and character-data old values, and a record whose old value equals the node's current value (a same-value `setAttribute`, `style`, `class` or `Text.data` write) no longer invalidates and recaptures its layers, nor requests a policy refresh or reconcile. A batch is ignored only if every record is, so A to B to A and A to B to C still capture; child-list records and added or removed attributes always capture. New metric `state().metrics.mutationsIgnored` and `perLayer[id].mutationsIgnored`. A component that wrote the same value every frame (#165) recaptured every layer every frame; 300 same-value writes now cost 0 captures (299 before).
- 26c2aac: An `input` event no longer queues a capture when its target carries `data-underglass-gpu-value` (`GPU_VALUE_ATTRIBUTE`): the mark of a presenter that draws the value itself and hides the native paint. Elements without it capture on `input` exactly as before, and DOM that a handler writes is still captured by the mutation observer. The mark is a promise that the element's paint and state-keyed CSS do not depend on its value (api.md lists the conditions). Skipped events are counted in `state().metrics.inputCapturesSkipped` and per layer (layers containing the element or contained by it, as `queueCapture` attributes) in `state().metrics.perLayer[id].inputCapturesSkipped`.
- e4075a9: Draw custom parts in the Instrument level: the `instrument` material's scene takes `mesh` profiles (inline triangles, or a reference to a glB/glTF by URL or bytes, with `scale`, `offset` and a declared `bounds`) and the `custom` part kind, with every property of the parametric parts (`material`, `at`, `pose`, `caster`, `emitter`, `state`, and `glass`: the glass shader draws the mesh). A mesh is validated with the path and the reason of the first problem (non-finite values, a degenerate triangle, indices out of range, missing normals unless `"compute"`, more than 16,384 vertices or 32,768 triangles, a declared box that does not hold it) and every triangle is wound against its normals, so no top is lit as if it faced inward. Containment (the box rule over the whole travel) runs on the mesh's own vertices: a part that cannot stay in its box steps its object down to Relief with the `containment` diagnostic naming it, never clipped. A reference is loaded by core, outside any frame, into a per-engine cache under a 32 MiB budget with a small glB reader (positions, normals, `TEXCOORD_0` and indices; no Draco, meshopt, quantization, sparse accessors, external buffers or skins): while it loads, and if it fails, the part is not drawn and every other part of the layer is, no object steps down for the load itself (the real triangles are then checked like any part's, and can push a layer over the triangle budget) and no scene is rebuilt; a custom part may carry a `fallback` of parametric parts that core draws while it loads and after it fails, swapped for the mesh in the frame it arrives; the triangles replace the kind's placeholder mesh in place when they arrive. `state().instrument.layers[].customParts` reports each part as `loading`, `ready` or `failed` with its reason, and `state().instrument.assets` the store. A mesh's face caster is the footprint of its posed convex hull, its height capped so that the shadow stays inside the object's box; custom triangles (the base meshes) over 1,000,000 per layer step the last objects down (`budget`). New modules `instrument-mesh`, `instrument-gltf` and `instrument-assets`; `InstrumentMeshProfile` and `InstrumentMeshSource` are exported types. GPU stays on in every case.
- ac51e29: Draw glass and the page probe in the `instrument` material. Parts with `glass: "lens"` or `"window"` (validated and left out until now) are drawn by a shader of their own that loads the layer's capture and traces Rendering Model 2D.6: a lens refracts the capture in at its dome and out at its flat bottom, one index per colour channel (`dispersion`), a window shifts the capture against a flat pane, and both add the Fresnel reflection of the studio, of the lens's `stand` and of the face, tinted and absorbed through the glass. Text under a window (inside the scene's `protected` rects) and a window's flat region are the capture texel: exact against SMAA for opaque capture texels, which an exact-only twin of the window draws in the caps target; translucent texels (alpha below 1) are drawn by neither shader and follow the face pass (measured within 1 level of the layer without objects, with the default chain on); a lit lens glows through its glass. Glass is drawn in the same target as the other parts (the chain, the clip and the opacity apply), casts on the face like any part unless its `caster` is `null`, and neither casts into nor receives from the shadow map. Every Instrument layer now also holds a page probe unless its scene says `environment.page: { enabled: false }`: a cube texture (512² by default, 16.8 MB) filled on the GPU from the layer's capture and the studio and bound as the specular environment of its PBR parts, so metals and coats reflect the faceplate print and neighbouring controls. It is refreshed at once when the capture is uploaded again or its texture is replaced, and when the layer moves (its placement quantised to a quarter of the cube's texel footprint) at most once per 100 ms while it keeps moving (a resize or a DPR change goes through the same throttle unless it replaces the capture texture), with one more when it settles; never otherwise (poses, emitters and idle frames refresh nothing). At most four layers per stage hold one, and a probe whose refresh throws is dropped by rebuilding the layer without it. A probe or glass that cannot be built is left out (the studio alone, or the face showing through), diagnosed, GPU on. `state().instrument.layers[]` gains `probe` and `glass`, and `state().instrument` gains `probes`. `finish: true` on a window is the zone with its defaults (band 0.3, horizon 0.25), in core and in the Rendering Model's reference (`@underglass/ui`); the conformance suite's glass checks are now asserted at DPR 1 and 2.
- d8e22cc: Add the `instrument` material: `setMaterial(id, { kind: "instrument", scene })` takes a Strata scene in version 4 of the rendering model (`kind: "instrument"`, part 2D) and draws each object's parts (lathe, prism and extrude profiles posed by native state through `t`) as Babylon Lite meshes right after the layer's own pass, lit by the key light and a studio generated in code, with captured caps that keep the layer's labels texel for texel, analytic face shadows, the layer's clip and opacity, and no capture, upload or hit-geometry change for poses. Every part is checked over its whole travel; an object that would draw outside its `bounds`, a layer over the part budget (2,048 per layer, 6,000 per stage) and a scene still building are drawn at the Relief level, GPU stays on, and `state().instrument` and `state().materials[].degraded` report them, with per-layer GPU timings (also as `instrumentGpuMs` measurement samples). New exported types: `InstrumentMaterial`, `InstrumentScene`, `InstrumentObject`, `InstrumentPart`, `InstrumentProfile`, `InstrumentPose`, `InstrumentRecipe`, `InstrumentEmitter` and `InstrumentCaster`.
- eb867b1: Draw the Instrument level's shadows and post chain: every `instrument` layer now draws its parts into an offscreen target, runs SMAA and an emitter bloom on it (lenses flagged `emitter` glow while their emitter gives light) and composites the result over its face multiplied by a mask of its objects' `bounds`, so no stage draws outside a control's box or the layer's clip; captured caps are drawn after the chain, so text is never filtered. The scene's `post` flags now draw (`smaa` and `bloom` on by default; `taa`, `contact` and `ssgi` as options), and `shadow.map` draws a PCF shadow map from the key light for parts on parts (4,096, bias 1.95 px, darkness 0.1 by default; `darkness: 1` for none), re-rendered only when parts move; the face never receives it. At a fractional layer opacity the meshes now blend as one group over the layer's already faded face (`α · P + (1 − α) · (α · F + (1 − α) · B)` under an opaque part), so parts no longer show through each other; true group opacity of the whole layer is not drawn yet. Core sets the parts' exposure (0.8) and contrast (1.2) explicitly after the environment loads, the values Babylon Lite's loader set before, so the look does not change. `state().instrument.post` reports each layer's stages (`on`, `off`, `idle`, `failed` with the error), its map and the GPU time per stage, and a layer whose chain cannot be built (its target, mask or composite, or the registration of the chain without its optional stages) is drawn at the Relief level with the new step-down reason `post`; any other build error stays `compile`, and both name the cause. GPU stays on.
- e2e3f58: Add `setMaterial(id, descriptor)`: a persistent, colour-only material on any enrolled layer, interactive or decorative (`interaction: "material"`). The layer's controls keep taking input. The runtime evaluates the material on a neutral grey, never on the captured pixels, and scales the layer by one brightness factor limited to `interior.max` (at most 0.1), so text and its background change together and contrast holds. A material runs before the effect chain in the same pass, persists across ordinary DOM and readmission, and is reported in `runtimeResources.materials` and `state().materials`. The per-layer uniform block grows from 44 to 52 floats (`LAYER_BLOCK_FLOATS`), and compiled program sets are now version 3: rebuild them with the matching CSS compiler.
- b333aca: Add the `objects` material: `setMaterial(id, { kind: "objects", scene })` takes a Strata scene in version 2 of the rendering model, whose back-to-front list also holds objects (keys, slabs, bezels, wells, rails, marks, knobs, pucks) seen through a perspective camera. Their tops keep the captured content in place and nothing is drawn outside a control; an object that would be is drawn at the Relief level and listed in `state().materials[].degraded`. Relief scenes also gain shadow occlusion by later primitives, which changes no conformance colour.
- b849f12: Add the built-in `relief` material: `setMaterial(id, { kind: "relief", scene })` shades a Strata Rendering Model scene (bevels, wells, finishes, cast shadows, focus edges and ring arcs for up to 256 relief primitives) on any enrolled layer, with face interiors held to the model's contrast guard. `MaterialHandle.update(scene)` changes states and geometry without recompiling. New exported types: `CustomMaterial`, `ReliefMaterial`, `ReliefScene`, `ReliefPrimitive` and `ReliefSceneMaterial`.
- bac6bf3: Relief materials draw their scene's shadow `outset` (up to 128 px per side) beyond the layer's box: shadows only, on every side the layer's clip does not cut. Native hits keep the border box, so the outset never takes a hit.
- c3a1d47: Add the `stage` material: `setMaterial(id, { kind: "stage", scene })` draws a Strata stage scene on a decorative layer, a lit backdrop and up to 256 particles moved by scene updates with no recompile. The `objects` material now also takes version 3 scenes, whose environment may be a 32 × 16 brightness map instead of the studio.
- dc94e5b: Add tilted layers: `Transform` gains `tiltX`, `tiltY` (at most ±60 degrees, as CSS `rotateX`/`rotateY`) and `perspective` (default 1600 px), in `setTransform`, `animate` and typed motion. On the GPU, pixels and native hits follow the projection; in ordinary DOM the same matrix is applied as `matrix3d`. Admission proves projective hit testing on the installed browser before tilt is allowed on the GPU. A tilted layer must not be clipped by a viewport or its own overflow (crbug.com/573454036, WICG html-in-canvas#186). The per-layer uniform block grows to 56 floats and compiled program sets move to version 4: rebuild them with the matching CSS compiler.
- aac065c: A scene past an Instrument layer's 16 materials is no longer refused: the format accepts up to 64 (`INSTRUMENT_MATERIALS_CEILING`; more is a validation error), and the layer is drawn at the Relief level as a whole, every object stepped down with reason `budget` and the count in its `detail`, a warning, GPU on. `state().instrument.layers[].materials` is `{ count, cap }` and `state().instrument.budgets.materialsPerLayer` is the cap. Past 16 materials the face's Relief binding takes only the materials its primitives use, and if those are more than 16 it draws the first 16 in scene order and the others in the first (the layer is stepped down already; `detail` adds `N face materials, above 16`). Before, `setMaterial` threw and a caller that swallowed the error lost its controls with no diagnostic.

### Patch Changes

- 2bd3b69: Present a `<canvas>` inside a layer instead of capturing it blank (#184). HTML-in-Canvas (Canary 158.0.8112.0) captures a nested canvas only when it is itself `content="drawable"`; core now sets that on every `<canvas>` in an enrolled layer while GPU presents (at admission and for one added later), remembers the author's own `content` value and restores it when GPU ends or the canvas leaves its layer. 2D, WebGL, `bitmaprenderer`, deep and hidden-then-shown canvases are captured with fresh pixels after a redraw or resize; the mark does not change the canvas's layout, context, `toDataURL` or hits. An `OffscreenCanvas`-transferred canvas raises no paint event when it commits, so call `controller.invalidate(layerId)` after drawing it.
- 6e53ffc: Admit GPU presentation under `forced-colors: active` (#133). Functional admission reads two marker colours back from the GPU output, and forced colours recoloured the marker, so admission failed with "Functional GPU capture probe returned missing or incorrect marker pixels" and the page stayed native DOM (Windows High Contrast, or `emulateMedia({ forcedColors: "active" })`). The internal marker now sets `forced-color-adjust: none`; your content does not, so under GPU it is still presented in the forced system colours, with fresh pixels and correct native hits. Upstream check: WICG html-in-canvas `main` at 5fb3df86d84de598c7f0fcfc5ee53de1df067e7d (2026-10-09T22:49:17Z); Chromium hotlist 6783002 not readable (its page is a script-rendered shell, no login); tested on Chrome Canary 158.0.8113.0 (Windows 11, headless, Playwright `forcedColors: "active"`).
- 6a258dc: Fix the `instrument` material drawing the tops and sides of `prism` and `extrude` parts dark: their triangles were wound against Lite's front-face convention, so double-sided PBR shaded them with flipped normals. Every profile's triangles now wind the same way against their outward normals, and prisms and extrudes are lit like lathes.
- af9921c: Keep an Instrument object's parts through the frame a layout change reaches core before its producer (#156). A media preference that changes a border (`prefers-contrast`, `forced-colors`, `prefers-color-scheme`) changes the layer's box in one frame; core's `ResizeObserver` draws it first, so the scene built for the old box was checked against the new one and an edge object was drawn at Relief for two composited frames, GPU on. The check still runs against the layer's current box and placement; an object the same scene already passed at the box it was built for, and that now fails only the bounds check, keeps that verdict until the next scene, which is checked against the new box. Where the layer sits on the stage does not matter; a different scene `extent` or geometry, a changed structure or an object already stepped down does. A box that grows holds nothing. While a verdict is held the layer has a `layout:` warning and `state().instrument.layers[].layoutHeld` (`{ objects, frames }`); the composite is the new box plus 1 px, so held parts are cropped at it. A new scene whose bounds leave the box still steps down with `containment`.
- 672d0b2: The first GPU admission no longer shows blank frames (#202). Before, `enable()` moved the root into the canvas and hid the ordinary DOM before functional admission, so the output was one black and two to four white frames (about 60-85 ms warm, up to about 0.9 s on heavy Instrument pages) before the first GPU frame. Now the ordinary DOM stays presented, and usable, while the canvas is displayed but invisible (`opacity: 0`, inert) for the functional probe and the composition is prepared (mode `dom` with `initializing`, not `admitting`); a failure there leaves the DOM exactly as it was. Then one task moves the root in, under a bounded hold of the last presented DOM frame (a view transition: about three frames, ended at once by any failure or cancellation, hard bound 500 ms) until the first complete GPU frame is presented, and mode becomes `gpu`. While a view transition runs the browser's hit testing returns the document root, so a pointer event wholly inside those frames is not delivered (key presses are); a press in progress delays the swap until it is released. Every frame from `enable()` to `gpu` shows the content, at DPR 1 and 2, headless and headed (both run; also under CPU and GPU load, after `disable()`, `dispose()` and device loss between the swap and the first paint, and with a negative control that sees blank frames without the hold) (browser test with a CDP screencast of every frame, surface page and the heavy `instrument-post-core` page; before, 4-5 blank frames). Your inline `opacity` and `pointer-events` on the canvas are restored; the browser needs `document.startViewTransition` for the held frame (`metrics.admission.cover` is `view-transition`, or `none` when it is missing, cannot report a running one (`document.activeViewTransition`), the document is not visible or your own view transition is running, which is never interrupted; GPU stays on and only the swap frame can then be blank); a tab hidden between the probe and the swap waits for visibility. `mode` is `admitting` only from the swap until the first GPU frame. The heavy page's post chain still settles progressively for about 0.5 s after admission, as before. New metric `metrics.admission.swapMs` (swap to first GPU frame) and `cover`; `admittingMs` now counts from the start of the probe.
  
  Upstream check (AGENTS.md): WICG html-in-canvas default-branch HEAD 5fb3df86d84de598c7f0fcfc5ee53de1df067e7d (2026-10-09T22:49:17Z), checked 2026-10-21; the Chromium hotlist 6783002 is not readable from a script shell (tracker access limit); tested build Chrome Canary 158.0.8114.0 on Windows 11, headless and headed. Functional pixel probes on that build (docs/architecture.md, "Seamless first admission"): a canvas with `opacity: 0` still gets `paint` events and exact captures (`display: none` and `visibility: hidden` capture nothing); a WebGPU draw in the `paint` event is presented one frame later (a draw in `requestAnimationFrame` the same frame), unlike the proposal's text for the current rendering update; a DOM write in `paint` takes effect one frame later; a view transition whose update callback awaits a frame stalls for 4 s, so the callback returns at once.
- d44dbc5: A slow WebGPU initialization no longer sends the surface back to DOM for good. The 5000 ms cap on `requestAdapter`/`requestDevice` made a re-enable shortly after a large GPU teardown fall back with "WebGPU initialization timed out", although a slow initialization is neither a GPU error nor a lack of support. The deadline now only diagnoses: after 5 s `state().reason` reads "WebGPU initialization slow (over 5000 ms); ordinary DOM stays presented and admission continues." (counted in `metrics.admission.slowInits`, with a status update and a `console.warn`), the page stays ordinary DOM, the engine is adopted when it arrives and `enable()` resolves once admission finishes. A rejected adapter or device request still falls back with a diagnosis. `disable()`, `dispose()` and policy recoveries now settle a pending engine wait immediately and dispose the late engine if it arrives, instead of waiting on the GPU; a tab hidden while the engine request is pending keeps ordinary DOM until it is visible again and then continues to GPU (size and policy are re-checked after the wait); a new `enable()` is refused ("Previous engine admission has not settled: ... enable() is accepted again once it settles") only while an abandoned request is outstanding. There is deliberately no hard ceiling: a GPU that never answers leaves the page on DOM with the slow reason and `enable()` pending until `disable()` or `dispose()`. New metrics `metrics.admission.engineMs` (engine creation time) and `admittingMs` (root moved into the canvas to first GPU frame).
  
  Upstream check (AGENTS.md): WICG html-in-canvas default-branch HEAD 5fb3df86d84de598c7f0fcfc5ee53de1df067e7d (2026-10-09), checked 2026-10-20; the Chromium hotlist 6783002 is not readable from a script shell (tracker access limit); tested build Chrome Canary 158.0.8114.0 on Windows 11. This change adds no capture or geometry API use: it only changes how long admission waits for `requestAdapter`/`requestDevice`.
- 1cefae6: The GPU stage now shows the page's own background instead of a hard-coded white one (#134). The output canvas is configured `premultiplied` and cleared to transparent, so whatever no layer covers is the page behind it, the same as in DOM mode: a dark page stays dark when GPU presentation starts, a theme change at runtime shows on the next frame with GPU still on (nothing is read, tracked or recaptured), and a page with no background still shows the browser's white. No new option or API; a dark theme no longer needs a stage layer in its colour. A layer that is not fully opaque now shows the page background through it, as in DOM mode, and light with colour but no coverage (the Instrument level's emitter halo) now adds to the page behind a layer instead of vanishing on white. The output canvas is no longer opaque, so the compositor blends it with the page (a small cost). Measured on lit panels over a bare page against the same scene over a stage layer of the page colour, no edge pixel is more than 1 level brighter at any level, theme or DPR. The admission probe's viewport-clip check expects the transparent clear instead of white. Known limit: a lamp's pool light multiplies what is on the canvas, so it no longer tints a bare page past a panel's edge or the panel's outset shadow (it did over the old white); enrol a plain layer of the page colour beneath the panels for that (docs/open-issues.md). Upstream check: WICG html-in-canvas default branch `5fb3df86d84de598c7f0fcfc5ee53de1df067e7d` (2026-10-09); the Chromium hotlist 6783002 could not be read (the tracker serves a script shell, no issue list, to unauthenticated fetches); tested on Chrome Canary 158.0.8113.0 with decoded pixels and native-hit probes (`tests/browser/core-stage-background.test.mjs`, `core-stage-background-coverage.test.mjs`). The new suites and `runtime.test.mjs` (admission) also ran headful (Playwright `--headed`) on that Canary, 55 passed; the rest of the verification ran headless.
- bd6af09: Fix GPU admission for layers laid out at fractional CSS sizes (for example an auto-height panel at 377.25 px): their native capture grid is fractional, and the renderer kept reallocating a whole-texel texture for it, so admission failed with "Native refresh did not settle". Textures now round the grid up.
- 5e867f3: Prepare the packages for their first npm release: the five library packages are no longer marked `"private"` (they still publish nothing until the Release workflow is enabled), and their READMEs no longer describe them as private or unpublished. `@underglass/css-compiler`'s README no longer names a stale `0.0.0` version. `@underglass/ui` no longer ships TypeScript source: its `./astro` export is now `dist/astro/astro/index.js` with declarations, with the `.astro` components copied beside the JavaScript they import (your Astro build still compiles the `.astro` files), and the tarball carries only `dist`, the stylesheets, the scene schema and the conformance JSON, plus `dist/shared/*.d.ts` that the published declarations import.
- 1ee5716: Shallower bevels for narrow bands in the `relief` material: a primitive whose bevel band is narrower than `bevel.width` now has its slope scaled by the ratio, so a 2 px groove (a divider, a tab rail) is a shallow groove instead of a near-black line. Primitives at least two bevel widths across are unchanged.
- 38eca1d: Soften cast shadows in the `relief` and `objects` materials. On a face interior held by the contrast guard, a cast shadow is now scaled to darken by at most `interior.max` instead of being cut off there, so a tall caster's shadow fades smoothly instead of standing as a flat grey plateau. In `objects` scenes, hover now raises an object's cap by a quarter of its height (it no longer multiplies the height by `state.hoverHeight`), and hit safety checks that hovered geometry.

## 0.1.0

Baseline development version. Never published; recorded here so the first published release has a
starting point.

- The framework-neutral Underglass runtime: one shared WebGPU engine that presents original HTML
  controls through HTML-in-Canvas capture, while native hit testing, focus and input stay on those
  elements. Ordinary DOM is the fallback whenever the browser lacks the required support.
- An adapter-owned mount boundary that moves one persistent framework root between the page and the
  GPU canvas with `moveBefore`, keeping framework state.
- `CanvasRuntime`, `mountApplicationModule` and `createCanvasHosts`; layer registration and
  original-element enrollment; typed transforms with origins; transitions, coordinated motion,
  `Presence` support and ownership of existing CSS/WAAPI animations; decorative ripple and effect
  chains with application WGSL effects.
- `compileStyle` for typed `Layout` and `Appearance`, returning complete string values any
  framework can bind.
- `./build` (compositor and animation generators for build tooling), `./experimental-worker` and
  `./experimental-worker/thread` (the bounded experimental worker compositor).
