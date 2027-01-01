# @underglass/react

## 1.2.3

### Patch Changes

- Updated dependencies [a897c15]
- Updated dependencies [05cb891]
- Updated dependencies [4e416d5]
  - @underglass/core@1.2.3

## 1.2.2

### Patch Changes

- Updated dependencies [7e31858]
- Updated dependencies [688978b]
- Updated dependencies [d1e95f5]
- Updated dependencies [7f9f91e]
  - @underglass/core@1.2.2

## 1.2.1

### Patch Changes

- a339165: Ship the `underglass` agent skill inside the packages, so an AI coding agent reads the documentation of the version a project installed. Run `npx skills sync` in a project that depends on `@underglass/react`, `@underglass/vue` or `@underglass/core`: the `skills` CLI links the skill from `node_modules`, and it is updated with the package. `@underglass/core` carries the files (`skills/underglass`: a `SKILL.md` and the Guide and Reference pages, about 260 KB unpacked, never imported by an entry), and the adapters name it in the `skills` field of their manifests.
- Updated dependencies [a339165]
- Updated dependencies [6788cbd]
  - @underglass/core@1.2.1

## 1.2.0

### Patch Changes

- Updated dependencies [4720ec1]
  - @underglass/core@1.2.0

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

- 88f247f: Fix one frame of the old content after an exit through an effect. `Presence` removes its children in a commit after
  the exit effect has taken them away, and released the layer in that commit, while the layer's texture still held the
  children until the browser had painted the layer without them: for one frame they were shown again, whole. Cancelling
  the handle of a layer that has gone (a completed `out` of `effectTransition` or `effectHandover`) now takes effect
  with the capture of content that changed in the same task, so the layer is released in the first frame that shows the
  new content. With the content unchanged it is released when the task ends, and a running transition is cancelled at
  once, as before.
- Updated dependencies [c0f8d3c]
- Updated dependencies [268b670]
- Updated dependencies [88f247f]
- Updated dependencies [bcea39c]
- Updated dependencies [21d65a2]
  - @underglass/core@1.1.0

## 1.0.0

### Major Changes

- 6e2f66a: Underglass is stable. From this release on, a breaking change to the public API comes only in a major version.
  
  Nothing has to change in an application that runs on 0.9. The worker and build entries and Strata's reference and conformance entries are advanced and may still change in a minor release. Diagnostics, exact pixels and the lowest browser version for GPU are not part of the promise. [Versioning and stability](https://github.com/RaananW/underglass/blob/main/docs/api.md#versioning-and-stability) has the details.

### Patch Changes

- Updated dependencies [6e2f66a]
  - @underglass/core@1.0.0

## 0.9.3

### Patch Changes

- 5d7bd1a: `controller.state()` now has a named type, `CanvasState`, exported with `CanvasAdmissionState` and `CanvasLayerState`. Its documented fields (mode, reason, admission, layers and a few flags) are the stable part. The counters and renderer details are typed as `CanvasDiagnostics`: they are for tests and bug reports, and may change in any release. Nothing changes at runtime.
- 8451c40: `CompiledProgramSet` and `WorkerProgram` are now described by Underglass's own types, `ShaderProgram` and `ShaderBinding`, instead of types from Babylon Lite. An engine update can no longer change them. `bindings` is now a required field, as the runtime has always required it. Programs made by the CSS compiler and `workerCompositorProgram` are unaffected.
- Updated dependencies [5d7bd1a]
- Updated dependencies [8451c40]
- Updated dependencies [a77b384]
- Updated dependencies [00dd465]
- Updated dependencies [75fe26b]
  - @underglass/core@0.9.3

## 0.9.2

### Patch Changes

- Updated dependencies [df953cc]
- Updated dependencies [30275c0]
- Updated dependencies [dabfc79]
- Updated dependencies [f8ef532]
- Updated dependencies [3a84a36]
  - @underglass/core@0.9.2

## 0.9.1

### Patch Changes

- Updated dependencies [865e701]
- Updated dependencies [79605db]
  - @underglass/core@0.9.1

## 0.9.0

### Patch Changes

- Updated dependencies [1eb6dcc]
- Updated dependencies [dc1f311]
- Updated dependencies [7cda87d]
- Updated dependencies [887473d]
  - @underglass/core@0.9.0

## 0.8.0

### Minor Changes

- 0f1e4ff: Removed the deprecated APIs, ahead of 1.0. Each had a replacement or no effect:
  
  - The `/experimental-worker` and `/experimental-worker/thread` subpaths of `@underglass/core` and `@underglass/react`: import `/worker` and `/worker/thread`, the same modules.
  - The `captureHost` mount option: native capture happens on `outputCanvas`, and the option was unused. Remove it; the element you passed is no longer removed on `dispose()`.
  - `admissionPolicy: "automatic"`: it behaved exactly like `"explicit"`, the default. It now throws; omit the option. `AdmissionPolicy` is now just `"explicit"`.
  - `state().admission.pending` (always `false`), `state().admission.attempts` (always `0`) and `state().runtimeResources.readmissionFrames` (always `0`): count admission attempts with `state().metrics.admission.attempts`.

### Patch Changes

- Updated dependencies [0f1e4ff]
  - @underglass/core@0.8.0

## 0.7.1

### Patch Changes

- Updated dependencies [7e3da5d]
  - @underglass/core@0.7.1

## 0.7.0

### Minor Changes

- e1cf0f3: The worker compositor is no longer called experimental. `@underglass/core` and `@underglass/react` export it at the new paths `/worker` and `/worker/thread`, which are the documented names from now on. The old `/experimental-worker` and `/experimental-worker/thread` paths are deprecated aliases: they keep working and resolve to the same modules as the new paths (one file each, so a program that imports both gets one `WorkerCanvasController` class, not two). Switch the import path at your convenience; the aliases will go in a later breaking release. The diagnostic reasons of the worker backend lost the word "Experimental": `Worker backend; explicit enable required` and `Worker GPU; fixed native geometry; decorative animation only` replace the old texts, so code that matches the old strings must follow.

### Patch Changes

- f34ee42: Underglass no longer calls itself experimental; the README of each package is updated. The packages stay 0.x, so the API may still change between minor versions.
- b84c7e9: `enable({ whenVisible: true })` waits until enough of the stage is in the viewport for the admission probe (96 CSS pixels per axis, or all of a smaller stage), admits then, and waits again if the stage leaves the viewport while the probe runs. While it waits, `state().admission.waiting` is `"visible"`, and `disable()`, `dispose()` or another `enable()` end the wait. An admission refused because the stage is off screen now carries `state().admission.reasonCode: "offscreen"`, so a page no longer has to match the reason's text. The new `EnableOptions` and `AdmissionReasonCode` types are exported from core and both adapters.
- 47b6eb2: `WorkerCanvasController`, the main-thread controller of the experimental worker compositor, moved from `@underglass/react/experimental-worker` to `@underglass/core/experimental-worker`, which now exports it with its `WorkerControllerOptions`, `WorkerControllerState` and `WorkerSurfaceLayout` types. `@underglass/react/experimental-worker` re-exports it, so React code is unchanged. `state()` now has a declared type. Disabling or a failure no longer sets the ordinary host's inline `display` to `block`: the host gets back the inline value it had before admission hid it.
- Updated dependencies [f0ea56b]
- Updated dependencies [5d07ff0]
- Updated dependencies [f489a7c]
- Updated dependencies [080e759]
- Updated dependencies [f34ee42]
- Updated dependencies [b84c7e9]
- Updated dependencies [24b6ae7]
- Updated dependencies [d74ea00]
- Updated dependencies [56c77d2]
- Updated dependencies [af7d540]
- Updated dependencies [47b6eb2]
- Updated dependencies [e1cf0f3]
  - @underglass/core@0.7.0

## 0.6.2

### Patch Changes

- @underglass/core@0.6.2

## 0.6.1

### Patch Changes

- Updated dependencies [2067b0e]
  - @underglass/core@0.6.1

## 0.6.0

### Minor Changes

- 13204d9: The React and Vue adapters now behave alike where the two had drifted apart. React's `useSurfaceRef` no longer releases and re-enrolls its layer (with a recapture) when `decorative` changes between `undefined` and `false`, which name the same enrollment, as Vue already treated them. React's `useSurfaceRef` and `Presence` no longer write refs while rendering: a new element enrolls with the `origin` of the commit that attached it, and `onComplete` is the handler of the last commit, never of a render React discarded (a transition that suspended, for example). Vue's `Surface`, `Box` and `NativeScroll` take no `style`, as React's prop types already said: a typed template or `h()` call rejects it, a `style` passed anyway is not applied, and Vue warns about it once per component in development. Before, `Surface` dropped it without a word while `Box` and `NativeScroll` applied it; use `class`, or `layout` and `appearance`, instead. Vue's `useSurfaceRef` callback bound to a component now enrolls the component's root element (`$el`); before, it enrolled nothing and reported nothing. A ref that names no single element, or an element of another document or realm, is refused with the usual `EnrollmentError` (`foreign-element`) instead of being ignored. `@underglass/vue` now also exports `mountApplicationModule` and the `LayerDefinition` and `LocalApplicationModule` types, which `@underglass/react` already re-exported from core. `@underglass/react/build` and `@underglass/react/experimental-worker/thread` name their re-exports from core instead of re-exporting everything, so they export exactly what they did, and a later addition to core no longer joins them by itself.

### Patch Changes

- @underglass/core@0.6.0

## 0.5.0

### Minor Changes

- edc754a: `frameWorkMs` now times the whole draw, the policy check included, where it started after that check and reported less than half of a frame's cost on an animated page. Reported values grow for the same work: if you chart `frameWorkMs` (from `onMeasure` or `state().metrics`), expect a step up at this version, not a regression. A new kind, `frameTickMs`, reports the work of the runtime's own frame callbacks apart from the frames they draw: the clock that advances owned animations and playing effects, the frame callback the running transitions share, and each `animate()` or `advance()` step. It reaches `onMeasure` and `state().metrics.timings` like the other kinds, and never overlaps `frameWorkMs`. The API reference now says what each kind covers and leaves out; neither covers the browser's style, layout and paint, or GPU execution.
- 967461b: The presentation policy check runs once per frame where it ran several times with the same inputs. A frame of owned playback or playing effects ran it twice and now runs it once, and each owned animation's source check (its computed style, keyframes and timing) runs once a frame, not three times. Running transitions share one frame callback: a group of N layers runs one check for all of them plus the draw's, not N + 1. The same things are checked, in the same frame, with the same recovery; when a transition's own motion breaks the contract it is still the one cancelled with the reason. On a test page with eight owned animations, with the CPU slowed four times, the main thread's JavaScript per frame fell by about a quarter.
  
  Two new counters, `state().metrics.policyPasses` and `state().metrics.ownershipChecks`, make the checks countable. `state().runtimeResources.controllerFrames` now counts the shared transition callback once, however many transitions run, where it counted one per transition.
- 64a8357: A layer that is detached from the document or has no size no longer turns GPU mode off the moment it is seen. A React commit passes through such states for a task: it removes an element before a passive effect's cleanup releases its enrollment, hides a layer that a later effect shows again, or swaps a `key` that removes one element and enrolls another under the same id. On the GPU these are now decided at the next frame boundary, before that frame is presented: until then no GPU frame is drawn and no hit geometry changes, so the screen keeps the frame it already shows. A layer that was released by then simply leaves, and one that is back is drawn with its current pixels. A layer that is still detached or zero-sized falls back to ordinary DOM in that first frame, with the same reason as before (`Detached enrolled layer`, `Zero-sized layer`). Admission, and every other structural check, still decide at once; content that overflows a layer and `z-index` on a layer still leave GPU mode immediately. Two new counters, `state().metrics.deferredStructure` and `state().metrics.heldDraws`, count the layers held for a frame boundary and the draws withheld meanwhile. A fallback with a layer whose element was already removed no longer fails while it restores ordinary DOM.

### Patch Changes

- e06aad1: With React 19, a first render that throws now makes `mountCanvasApp` throw without `hydrate` too, as it already did when hydrating and as it did with React 18. Before, React 19 only reported the error (as an uncaught error on the page), and the mount returned a working controller over an empty root, with the runtime's observers and listeners attached. Now the root is unmounted, the container removed and the runtime released before the error reaches the caller, so the same hosts can take another mount. An error boundary in the application that catches the error still leaves an ordinary mount, and errors after the mount are reported as React does by default. A `createRoot` passed to `mountCanvasApp` keeps React's own behaviour, as a passed `hydrateRoot` already did. `mountWorkerCanvasApp` (experimental) throws the same way: with React 19 it used to return a controller over an empty root, and with React 18 it threw but left the controller's observers and listeners to an asynchronous disposal. Now they are released before the error reaches the caller, also when `createRoot` itself throws.
- bbd5ac6: `Presence` ends its running enter or exit transition inside the commit that unmounts it, before React removes its DOM, where it waited for the passive effects after that commit. `onComplete` is no longer called after an unmount: before, removing a `Presence` together with the layer it animates (in an ordinary update, not `flushSync`) reported that layer's `cancelled` / `Unenrolled` result to the unmounted component. When Suspense hides a `Presence` mid-transition, the transition now stops while it is hidden and plays again from the start when it is shown, so an interrupted exit still ends by unmounting the children.
- Updated dependencies [edc754a]
- Updated dependencies [967461b]
- Updated dependencies [64a8357]
  - @underglass/core@0.5.0

## 0.4.1

### Patch Changes

- @underglass/core@0.4.1

## 0.4.0

### Minor Changes

- cfac7eb: Custom displacement effects: `defineEffect` takes `geometry: "displacement"`, a WGSL function that returns the position in the layer each pixel is drawn from. It is a sampling operation of an effect chain (`kind: "custom"`), so it can move, stretch, split or take away a layer's pixels during a transition, and one chain may hold a displacement and a colour function. A position outside the layer draws nothing, and nothing is drawn outside the layer's box. Materials refuse it.
- 0c21def: Writes are drawn once per frame. `setTransform`, `setOrigin` and a `Surface`'s committed layout or transform used to draw at once; they now change state in the call (hits and `getBoundingClientRect()` follow in the same task) and are drawn with the frame, like effect and material updates. Every write made in one task appears in the same frame, in the state the task left, so a pose written and replaced in one task is never shown, also when a layer is enrolled between the two. A frame loop is drawn in the frame it wrote in, whichever way it asks for its frames.
  
  Changed timing: code that wrote a transform and read the canvas's pixels in the same task now reads the previous frame. Wait for a frame, or `await controller.settle()`.

### Patch Changes

- 4054e2f: The npm pages of all five packages link https://underglass.dev as their homepage.
- Updated dependencies [cfac7eb]
- Updated dependencies [0c21def]
- Updated dependencies [4054e2f]
  - @underglass/core@0.4.0

## 0.3.0

### Minor Changes

- 29e1c82: Prerendering and hydration for the React adapter. `prerenderCanvasApp(children, renderToString)` renders an application to HTML without a DOM (a server or a build), and `mountCanvasApp({ ...hosts, hydrate: true }, children)` hydrates it in place: React attaches to the served elements, and those same elements are what GPU presentation draws. `createCanvasHosts(frame)` now adopts prerendered hosts, and core gains the framework-neutral `canvasHostsMarkup(content)` and the `hydrate` runtime option (also for `mountApplicationModule`). `NativeOverlay` renders nothing while prerendering and hydrating and mounts right after. `compileStyle` no longer needs the browser's CSS parser to run: without one it refuses only values that hold something no colour does. See the new guide, "Prerendering and hydration".

### Patch Changes

- Updated dependencies [29e1c82]
  - @underglass/core@0.3.0

## 0.2.5

### Patch Changes

- Updated dependencies [e487884]
  - @underglass/core@0.2.5

## 0.2.4

### Patch Changes

- @underglass/core@0.2.4

## 0.2.3

### Patch Changes

- Updated dependencies [d920425]
- Updated dependencies [55f7c0b]
  - @underglass/core@0.2.3

## 0.2.2

### Patch Changes

- 73fa6e1: Package READMEs: no stale version in the first line, install commands, links to underglass.dev and the repository, and absolute documentation links that work on npm. The Strata README describes everything the package ships, not only its first tier.
- Updated dependencies [73fa6e1]
  - @underglass/core@0.2.2

## 0.2.1

### Patch Changes

- Updated dependencies [4631168]
  - @underglass/core@0.2.1

## 0.2.0

### Minor Changes

- e2e3f58: Add `setMaterial(id, descriptor)`: a persistent, colour-only material on any enrolled layer, interactive or decorative (`interaction: "material"`). The layer's controls keep taking input. The runtime evaluates the material on a neutral grey, never on the captured pixels, and scales the layer by one brightness factor limited to `interior.max` (at most 0.1), so text and its background change together and contrast holds. A material runs before the effect chain in the same pass, persists across ordinary DOM and readmission, and is reported in `runtimeResources.materials` and `state().materials`. The per-layer uniform block grows from 44 to 52 floats (`LAYER_BLOCK_FLOATS`), and compiled program sets are now version 3: rebuild them with the matching CSS compiler.
- b333aca: Add the `objects` material: `setMaterial(id, { kind: "objects", scene })` takes a Strata scene in version 2 of the rendering model, whose back-to-front list also holds objects (keys, slabs, bezels, wells, rails, marks, knobs, pucks) seen through a perspective camera. Their tops keep the captured content in place and nothing is drawn outside a control; an object that would be is drawn at the Relief level and listed in `state().materials[].degraded`. Relief scenes also gain shadow occlusion by later primitives, which changes no conformance colour.
- b849f12: Add the built-in `relief` material: `setMaterial(id, { kind: "relief", scene })` shades a Strata Rendering Model scene (bevels, wells, finishes, cast shadows, focus edges and ring arcs for up to 256 relief primitives) on any enrolled layer, with face interiors held to the model's contrast guard. `MaterialHandle.update(scene)` changes states and geometry without recompiling. New exported types: `CustomMaterial`, `ReliefMaterial`, `ReliefScene`, `ReliefPrimitive` and `ReliefSceneMaterial`.
- c3a1d47: Add the `stage` material: `setMaterial(id, { kind: "stage", scene })` draws a Strata stage scene on a decorative layer, a lit backdrop and up to 256 particles moved by scene updates with no recompile. The `objects` material now also takes version 3 scenes, whose environment may be a 32 × 16 brightness map instead of the studio.
- dc94e5b: Add tilted layers: `Transform` gains `tiltX`, `tiltY` (at most ±60 degrees, as CSS `rotateX`/`rotateY`) and `perspective` (default 1600 px), in `setTransform`, `animate` and typed motion. On the GPU, pixels and native hits follow the projection; in ordinary DOM the same matrix is applied as `matrix3d`. Admission proves projective hit testing on the installed browser before tilt is allowed on the GPU. A tilted layer must not be clipped by a viewport or its own overflow (crbug.com/573454036, WICG html-in-canvas#186). The per-layer uniform block grows to 56 floats and compiled program sets move to version 4: rebuild them with the matching CSS compiler.

### Patch Changes

- 5e867f3: Prepare the packages for their first npm release: the five library packages are no longer marked `"private"` (they still publish nothing until the Release workflow is enabled), and their READMEs no longer describe them as private or unpublished. `@underglass/css-compiler`'s README no longer names a stale `0.0.0` version. `@underglass/ui` no longer ships TypeScript source: its `./astro` export is now `dist/astro/astro/index.js` with declarations, with the `.astro` components copied beside the JavaScript they import (your Astro build still compiles the `.astro` files), and the tarball carries only `dist`, the stylesheets, the scene schema and the conformance JSON, plus `dist/shared/*.d.ts` that the published declarations import.
- 1ee5716: Shallower bevels for narrow bands in the `relief` material: a primitive whose bevel band is narrower than `bevel.width` now has its slope scaled by the ratio, so a 2 px groove (a divider, a tab rail) is a shallow groove instead of a near-black line. Primitives at least two bevel widths across are unchanged.
- 38eca1d: Soften cast shadows in the `relief` and `objects` materials. On a face interior held by the contrast guard, a cast shadow is now scaled to darken by at most `interior.max` instead of being cut off there, so a tall caster's shadow fades smoothly instead of standing as a flat grey plateau. In `objects` scenes, hover now raises an object's cap by a quarter of its height (it no longer multiplies the height by `state.hoverHeight`), and hit safety checks that hovered geometry.
- Updated dependencies [2bd3b69]
- Updated dependencies [9af1bff]
- Updated dependencies [6e53ffc]
- Updated dependencies [942a333]
- Updated dependencies [26c2aac]
- Updated dependencies [e4075a9]
- Updated dependencies [ac51e29]
- Updated dependencies [d8e22cc]
- Updated dependencies [eb867b1]
- Updated dependencies [6a258dc]
- Updated dependencies [e2e3f58]
- Updated dependencies [b333aca]
- Updated dependencies [b849f12]
- Updated dependencies [bac6bf3]
- Updated dependencies [af9921c]
- Updated dependencies [672d0b2]
- Updated dependencies [d44dbc5]
- Updated dependencies [1cefae6]
- Updated dependencies [c3a1d47]
- Updated dependencies [dc94e5b]
- Updated dependencies [bd6af09]
- Updated dependencies [aac065c]
- Updated dependencies [5e867f3]
- Updated dependencies [1ee5716]
- Updated dependencies [38eca1d]
  - @underglass/core@0.2.0

## 0.1.0

Baseline development version. Never published; recorded here so the first published release has a
starting point.

- React 18.3.1 and 19 adapter over `@underglass/core`: `mountCanvasApp`, `GPUHost`, `Surface`,
  `Box`, `NativeScroll`, `NativeOverlay`, `Presence`, `useSurfaceRef`, `useGPUHost` and
  `useNativeOverlayHost`, with React state and the original controls kept across GPU admission,
  recovery and disposal.
- Re-exports the framework-neutral helpers and types of `@underglass/core`, plus its `./build` and
  `./experimental-worker/thread` entries; `./experimental-worker` adds the React worker controller.
