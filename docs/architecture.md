# Architecture

This page explains how Underglass works: which packages exist, how a React update becomes pixels on the canvas,
how the runtime moves between DOM and GPU, and the rules it never breaks. To use the framework, start with the
[guide](guide/getting-started.md). For every export and option, see the [API reference](api.md).

The evidence behind these statements (what was tested, on which browser build, with which limits) is not here.
It is in the [verification record](archive/verification.md), which also holds the sections this page used to
contain. Known limits are in [open issues](open-issues.md).

## Packages

| Package | Role |
| --- | --- |
| `@underglass/core` | The framework-neutral runtime: the shared engine, renderer, mount boundary, enrollment, motion, effects, the typed style compiler, build generators and the worker protocol. It imports no UI framework. |
| `@underglass/react` | The React adapter: `Surface`, `useSurfaceRef`, `GPUHost`, `Presence`, `NativeOverlay`, and `WorkerSurface` and `mountWorkerCanvasApp` over core's worker compositor. |
| `@underglass/vue` | The Vue 3 adapter over the same core. |
| `@underglass/css-compiler` | The opt-in, build-time CSS compiler: a Vite and webpack integration that turns configured CSS into WGSL and bindings. It is not a UI runtime. |
| `@underglass/ui` | Strata, the 3D design language: tokens, CSS and components. It imports no other Underglass package: its GPU layer (`attachStrataGpu`) takes a running controller through a structural interface. |

The dependency direction is one way:

```text
@underglass/react        ──┐
@underglass/vue          ──┼──> @underglass/core   (imports no UI framework)
@underglass/css-compiler ──┘    (build time, through @underglass/core/build)

@underglass/ui                  (no Underglass dependency; drives any controller)
```

- An adapter depends on core and never bundles it. Every adapter on a page therefore shares one copy of core and
  one engine. The React adapter re-exports core's public root, build and worker-thread entries unchanged.
- Every adapter must pass the shared framework contract in `tests/helpers/framework-contract.mjs`.
- No library package depends on the playground or on tests.
- The root npm workspace and the examples are private. All five packages are published ([releasing](releasing.md)).

`examples/playground` holds engineering pages and probes, `examples/showcase` is the public gallery and
`examples/docs` is this documentation site.

## From a React commit to a frame

One shared WebGPU engine (Babylon Lite) draws every enrolled layer. A layer is an original DOM element of the
application, enrolled through `Surface` or `useSurfaceRef`. The path of one update:

```text
React commit
  -> adapter calls runtime.register / update, then requestReconcile()   (one microtask per commit)
  -> runtime checks policy, reads current geometry, marks layers dirty
  -> browser paint event on the owning canvas (the layer's native pixels now exist)
  -> GPUQueue.drawElementImageToTexture  -> per-layer DynamicTexture2D.texture   (capture and upload)
  -> one blended pass per layer on the shared engine                            (composite)
  -> the output canvas presents the frame
```

**Commit.** React renders the original controls and owns their state. The adapter does not clone them. After a
commit it passes the layer definitions to the runtime, which coalesces the commit into one reconcile
(`CanvasRuntime.requestReconcile()`). What a commit or a controller call writes is drawn once, with the frame
([when writes are drawn](api.md#when-writes-are-drawn)).

**Capture.** The root of the application sits inside a canvas marked `content="drawable"`, so the browser paints
it into a record that HTML-in-Canvas can read. The capture happens in the canvas's `paint` event. Only layers in the
event's `changedElements`, or stale layers (new slot, changed extent or grid, invalidated, resumed after a hidden
document), are uploaded. A malformed or missing attribution captures every enrolled layer. A native `input` event
also queues a capture of its layer, because a control's value is not a DOM mutation.

**Upload.** `GPUQueue.drawElementImageToTexture` copies the native pixels into a per-layer public dynamic
texture. There is no 2D context, staging canvas or screenshot cover. The native CSS extent, the captured pixel
grid and the allocated texture size stay distinct, and the grid follows the device pixel ratio without CSS
downsampling.

**Composite.** Each layer is its own blended pass, drawn after a transparent clear. A pass emits one triangle
over the layer's canvas-space bounding box and samples the layer's texture through the inverse of its transform.
Membership changes reuse the passes of unchanged layers and prepare new ones on the same engine. Retired
resources are fenced on the GPU queue before they are destroyed.

**Input.** One canonical affine matrix per layer drives both the shader and the native hit geometry
(`canvasTransform`). The browser hit-tests the original element at the position where the GPU draws it, so clicks,
focus, text selection and IME stay native. A tilted layer uses one projective matrix instead, and admission checks
that the browser hit-tests through it.

**Motion.** One requestAnimationFrame clock advances numeric motion, declarative transitions and effects. A frame of
GPU motion updates uniforms and geometry. It needs no React render and no recapture. The clock is reset, not caught
up, after a hidden period. Reduced motion pauses it and leaves GPU on.

### Pixel and input topology

The enrolled root moves once, under the owning output canvas, and React descendants are never relocated or cloned.
Layout, DPR and structure changes reconcile on the same engine. A successor composition is prepared first, and the
presented one stays on screen until the successor is complete. Output size is the canvas's
`devicePixelContentBoxSize` where reported; otherwise the CSS size times DPR, rounded.

What a task writes together with a new layer or effect appears together with it, normally a frame or two later. A successor that is
not prepared after 250 ms no longer holds the rest back: the presented layers go on being captured and drawn at their
current place, with their native hits. A layer that needs a larger texture is drawn from its last capture, one that
left or waits for a new effect or material as the last frame showed it, and a new layer is not drawn yet. A busy machine can
be slow to prepare a successor, which is neither a GPU error nor missing support: after 1.5 s it is only diagnosed
(`GPU update slow`, `metrics.slowSuccessors`). One still unfinished after ten such periods counts as a stuck GPU and ends
in the diagnosed DOM. A validation error, a failed shader compilation or a lost device does so at once.

A requested native paint that has not arrived after 1.5 s is only diagnosed too (`GPU paint slow`, `metrics.slowPaints`), because a
browser that renders no frame owes none. Only one that renders 30 more frames without painting the canvas ends in the diagnosed DOM.

Editing, scrolling and clipping follow the same rule: a caret scroll, an IME composition or a scroll of an enrolled
viewport invalidates the capture and refreshes pixels and hits without revoking GPU. Supported scroll and clip
shapes, and the shapes that remain outside the framework, are listed in [open issues](open-issues.md).

### The mount boundary

The caller provides three empty, distinct, connected, same-document siblings: an ordinary DOM host, a capture canvas
and the owning GPU output canvas (`createCanvasHosts`). The adapter creates its own container, calls
`mount(container)` once and the callback creates one React root there. React owns everything inside the root.
The adapter owns the container and the hosts outside it.

After mounting, only `destination.moveBefore(container, null)` moves the container between the DOM host and the
canvas. No second control tree, no replacement root and no remount exist. Without `moveBefore`, GPU admission is
refused and the ordinary DOM stays usable. Portals mount into `NativeOverlay`, an empty fixed sibling outside the
root, never into moved descendants. Hydration keeps the same boundary
([prerendering](guide/server-rendering.md)).

## Lifecycle

The surface is in one of four modes (`CanvasStatus.mode`):

| Mode | Meaning |
| --- | --- |
| `dom` | The ordinary DOM is presented. This is the initial mode, and the mode after a fallback or `disable()`. |
| `admitting` | Admission is in its final step: the root is moving under the canvas. |
| `gpu` | The GPU presents the content. |
| `disposed` | The roots, canvases and listeners are released. |

```text
dom ──enable()──> dom (initializing: probe) ──> admitting ──> gpu
 ^                                                              │
 └──── disable(), GPU error, capture failure, device loss ──────┘
dispose() from any mode ──> disposed
```

There is no automatic initial enable. `enable()`, `disable()`, automatic recovery and `dispose()` share one
serialized promise chain, so a failed operation does not poison the next one. Every asynchronous step checks the
admission generation, so a stale event cannot tear down a replacement.

### Functional admission, separate from content work

Having the HTML-in-Canvas methods is not enough. Admission proves that the browser works, with a temporary
two-colour probe element under the capture canvas, outside the React root:

1. The probe is captured through the same path as content (native paint, texture upload, shared pass). A public
   screenshot of the GPU output must show both marker colours at the transformed positions.
2. The native geometry (translation, an 11 degree rotation, scale 0.75) must read back within 1e-5 of the matrix
   asked for, and `elementFromPoint` must hit the probe's interior and miss its clipped exterior.
3. A tilt, if used, needs two more witnesses that only the projection satisfies. The probe is first put, untilted, over
   one of the two points; tilting it must change the answer at both. An answer that a page element gave, or that the
   browser kept from before, can therefore never count as a proof.

Hits are only asked where the canvas takes the pointer. If a page element is over the usual place in the corner, the
probe goes where the stage is free. With no free place for the first two checks, admission is refused. With none for the
tilt check, GPU goes on and the result is `covered`: tilt stays refused, and the next tilt makes the check again with
a temporary element, in one task, so nothing of it is presented.

The probe is removed, its resources are released after a confirmed idle, and only then are the real layers captured
and their geometry checked. Only a complete application capture establishes `gpu`. The probe is laid out with
`opacity: 0` and `pointer-events: none`, because a hidden canvas (`display: none`, `visibility: hidden`) produces no
paint record.

### Seamless first admission

From `enable()` to `gpu`, every frame shows the content: the ordinary DOM, then the browser's snapshot of that DOM
frame, then a complete GPU frame. Never black, white or empty.

1. The engine exists. The probe runs while the DOM stays presented (mode `dom`, `initializing`).
2. The successor composition is prepared without drawing.
3. One task, inside a same-document view transition that holds the last DOM frame, moves the root under the canvas,
   hides the ordinary host, applies native geometry and requests a paint.
4. The next `paint` event uploads the fresh pixels and draws the first GPU frame. The transition is then skipped
   and the mode becomes `gpu`.

The hold is bounded: normally about three frames, at most 500 ms, and it ends at once on any failure or
cancellation. It shows an older DOM frame and never draws or invents pixels. Without view-transition support the
swap runs directly and the first frame can be blank, but GPU is not revoked. The upstream check, the pixel probes
that led to this design and its limits are in the
[verification record](archive/verification.md#seamless-first-admission).

Engine creation has no deadline. After 5 s `state().reason` reports a slow initialization, and the ordinary DOM
stays presented until the engine arrives. Only `disable()` or `dispose()` ends a wait that never answers.

The probe and the preparation of the first composition are slow in the same harmless way, so each is also only
diagnosed when it takes over 1.5 s (`GPU admission slow`, `metrics.admission.slowSteps`). A step still unfinished after
ten such periods counts as a stuck GPU and admission fails. `disable()`, `dispose()` and device loss end the wait sooner.

### Leaving GPU, and cleanup

| Event | Result |
| --- | --- |
| Admission failure | The same DOM root stays usable, with a visible reason. |
| `disable()`, capture failure | Cancel refresh, clear owned geometry, move the root back, hide the canvases, wait for GPU idle, then destroy. |
| Confirmed device loss | The same DOM transition. Loss authorizes destruction even if the idle fence cannot complete. |
| Idle timeout or rejection | DOM stays usable. GPU resources are retained and reported as pending cleanup. Timeout is not treated as loss. |
| Re-entry | A fresh engine, observer and textures. The root and its control objects are the same. |
| `dispose()` | Refused while cleanup is pending. Otherwise recover, unmount once, remove owned canvases and listeners. |

Teardown always runs in this order, because destroying an unfenced queue crashed Chrome after focused, transformed
native rendering: cancel, clear geometry, move the root, hide surfaces, confirmed GPU idle, then unregister and
dispose. The idle wait returns after 1500 ms and keeps waiting for safe completion in the background. Device loss is
observed through the configured device's `lost` promise, with no private engine or device access.

Animation ownership is restored before the GPU resources are retired. A pending cleanup therefore holds GPU memory,
never presentation properties or a usable DOM.

## GPU-first contract

Underglass is a GPU-first framework. Supported React layer, ref and content updates must remain GPU-presented with
fresh pixels, current original native interaction geometry and no blank application frames. DOM fallback is
reserved for GPU errors or a factual lack of required GPU, capture or geometry support, never for missing framework
implementation. Explicit disable and disposal are the caller's lifecycle. Structure, layout and DPR updates,
visibility pauses and reduced motion must not themselves revoke GPU. Every implemented transition, component
add, remove or change and undo/redo flow must use continuous GPU presentation.

Components should layer GPU support and a small typed declarative CSS/JS fallback over their standard native React
implementation, sharing the original controls and state ([components](guide/components.md)). Complex GPU visual
apps with HTML semantics and native input are the target. Certification of arbitrary applications and automatic
adaptation of third-party components are not claimed.

React owns the original descendants, controls and state. The adapter owns only the stable external root boundary.
There is one shared renderer, and the public browser and engine APIs stay unchanged. The typed path needs no
handwritten CSS: it compiles browser styles and does not implement a CSS or layout engine. Cloned controls, stale
screenshot covers, wrong native hits and debounced status diagnostics cannot satisfy the contract.

What this rules out in practice:

- A permanent DOM fallback for an update the framework supports is not a fix.
- Missing framework code is not a browser limitation, and a framework boundary must not be reported as one.
- Hit-geometry safety is never weakened to keep GPU on. A layer that cannot be hit-tested exactly is refused with a
  diagnosis.

## Policy

The runtime decides what is safe to present on the GPU. It revokes GPU only for a GPU error or a factual lack of
support, and it names the reason in `state().reason`.

- **Animations.** A CSS or WAAPI animation revokes GPU only when it runs on an enrolled boundary element and
  animates a GPU-owned presentation property (`transform`, `opacity`, `translate`, `rotate`, `scale`,
  `transform-origin`, or `transition-property: all`). Animations on descendants (hover, spinners, focus rings)
  repaint native content that the paint event captures, so GPU stays on. Numeric motion from `createMotion` is
  owned by the runtime and needs none of this.
- **Ownership.** A transferred presentation property is recorded once, with its original declaration and the last
  value the runtime wrote. If the application changes the value, removes the declaration or changes its priority,
  the runtime relinquishes that property and restores nothing it no longer owns.
- **Mutations.** A mutation record becomes a capture of the layers it touches, except a record that changes nothing:
  an attribute or text write whose old value equals the current value is ignored and counted
  (`metrics.mutationsIgnored`). A to B to A is captured, because the observer cannot prove the painted state.
- **Style and layout checks.** Structural checks are cached and re-run after mutations, resize, scroll,
  animation, input, focus, membership and ownership changes. Ownership and transform-dependent geometry run every
  frame.
- **Visibility and reduced motion.** A hidden tab pauses scheduling, aborts paint waits and keeps dirty work. It
  resumes without catching up. Reduced motion uses the endpoint or identity state. Neither revokes GPU.
- **Effects and materials.** An effect that moves pixels never touches a live control: it applies to inert,
  `aria-hidden` decoration, or to content the runtime has made `inert` for the length of a transition. A material
  only relights pixels in place and may sit on live controls. Essential native geometry stays affine and unchanged.
- **Budgets.** Zero-sized, detached, nested, over-budget or out-of-frame layers are rejected at admission. The
  captured pixel budget and a four-times-budget output limit are explicit.

## Related pages

- [API reference](api.md), [effects](effects.md), [worker compositor](worker.md) and
  [distribution](distribution.md).
- [Open issues](open-issues.md): known limits and unperformed validation.
- [Verification record](archive/verification.md): what was tested, on which build, and what the tests prove.
- [Contributing](../CONTRIBUTING.md): commands, the test suites and the pull request workflow.
