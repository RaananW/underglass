<!-- Generated from docs/guide/troubleshooting.md by `npm run build:skills`. Do not edit: change the source and run it again. -->
# Troubleshooting

Online: https://underglass.dev/docs/guide/troubleshooting

When GPU mode is refused or ends, Underglass keeps the app usable in ordinary DOM and
says why. Read it from `controller.state().reason`, from `onStatusChange`, or from
the showcase's **Status** line. Then call `enable()` again once the cause is gone.

## `enable()` stays in DOM

| Reason contains | Meaning | What to do |
| --- | --- | --- |
| `canvas.content` / `requestPaint` / `drawElementImageToTexture` unavailable | The browser lacks HTML-in-Canvas | Use Chrome or Edge 157 or later (older builds need the flags in [Getting started](guide-getting-started.md#requirements)), or the [polyfill](guide-polyfill.md) |
| `State-preserving Element.moveBefore unavailable` | The browser can't move the controls into the canvas without resetting them (Safari today) | Stay in ordinary DOM; the polyfill doesn't add `moveBefore` |
| `WebGPU unavailable` / `WebGPU adapter unavailable` | The browser has no usable WebGPU adapter (`navigator.gpu` is missing, or `requestAdapter()` found nothing, as in Firefox without a GPU adapter) | Check `chrome://gpu` or `about:support`; enable hardware acceleration |
| `inside the viewport; explicitly enable again when visible` (`state().admission.reasonCode` is `"offscreen"`) | The output canvas was off screen during admission | Scroll the stage into view, then `enable()` again, or start with `enable({ whenVisible: true })`, which waits for the stage |
| `a page element covers the stage wherever the probe could be placed` | An overlay of the page takes the pointer over the whole visible stage | Call `enable()` when the overlay is gone, or give it `pointer-events: none` |
| `Tilt requires proven projective native hit testing` | The browser's hits on a tilted layer are not proven. If the message says that a page element covers the stage, the check could not be made | Tilt again when the element is gone; otherwise report it with your browser build |
| `probe failed interior/clipped hit testing (possibly occluded)`, with nothing after it | Hit testing disagrees with drawing | Report it with your browser build. Up to 0.2.0 a stage inside a shadow root also failed here: update |
| `Layer-count admission budget exceeded` | More layers than `budgets.layers` | Merge layers or raise the budget (up to 64) |

## GPU switches back to DOM

| Reason contains | Rule | Fix |
| --- | --- | --- |
| `Editable/top-layer boundaries` | `contenteditable`, `<dialog>` or `popover` inside a layer | Render it through `NativeOverlay` or `useNativeOverlayHost()` |
| `Unowned/overlapping CSS/WAAPI animation` | An animation of the layer's own transform or opacity | Use `transition` or `createMotion`, or `ownAnimation`; animate descendants instead |
| `Exclusive GPU presentation declarations were changed` | Code wrote `transform`/`opacity` on a layer root | Use the controller (`setTransform`, `transition`) |
| `Custom stacking/clipping` | `z-index` on a layer | Remove it; order layers in the DOM |
| `Content extends beyond enrolled capture bounds` | Visible overflow outside the layer | Clip or scroll the content, or enlarge the layer |
| `Nested enrollment` | A layer inside a layer | Make them siblings |
| `Zero-sized layer` / `Detached enrolled layer` | A layer was still collapsed or out of the DOM at the next frame (a state that lasts only until then is held, not a fallback) | Give it a size; unmount its `Surface` instead of hiding the element; release a ref enrollment before React removes its element (a layout effect or a callback ref, not a passive effect's cleanup) |
| `Transformed viewport ancestors` | A CSS-transformed ancestor around the stage or a layer | Keep transforms on layers, not their containers |
| `Viewport clipping requires positive axis-aligned layer transforms` | A rotated or mirrored layer inside a scrolling or clipping container | Move it out of the container, or keep it axis-aligned there |
| `Rotated layers with clipped overflowing content` | A rotated layer with `overflow: hidden` hiding overflow | Fit the content, or avoid hidden overflow while rotated |
| `Effects are decorative/inert only` | An effect on a layer that became interactive | Keep effects on decorative layers only |
| `compilation failed` | A custom WGSL effect did not compile | Fix the WGSL; the message has line and column |
| `GPU device lost` | The GPU process reset | `enable()` again; this is usually transient |
| `WebGPU initialization slow` | The GPU process took over 5 s to hand out an adapter or device (for example right after a large teardown). Not an error: the page stays ordinary DOM and GPU starts when the engine arrives | Nothing; `disable()` cancels the wait |
| `GPU admission slow` | The GPU took over 1.5 s for a step of starting up (a busy machine, a cold GPU process, a slow device). Not an error: the page stays ordinary DOM and GPU starts when the step is done | Nothing; `disable()` cancels the wait |
| `GPU update slow` | The GPU took over 1.5 s to prepare an update (a new layer, a larger one, a new effect). Not an error: the layers on screen stay live on the GPU and the update shows when it is ready | Nothing |
| `GPU paint slow` | The browser rendered no frame for over 1.5 s (a busy machine, a stalled GPU process), so it has not painted the canvas. Not an error: the screen keeps the last frame, and the next one shows the change | Nothing |
| `GPU admission failed: … timed out` | The GPU gave no answer for 15 s while starting up | `enable()` again |
| `native paint timed out` | The browser went on rendering frames but did not paint the canvas: 1.5 s and then 30 frames without a paint. A time without any frame does not cause this | `enable()` again |

## Things that look wrong but are not errors

- **Ordinary DOM after page load.** By design: GPU mode always starts from an explicit
  `enable()`.
- **A cut-off shadow around a layer.** The layer is captured at its own size. Move
  the shadow inside it (see [Building components](guide-components.md#4-keep-everything-inside-the-box)).
- **Effects missing in DOM mode.** Effects are GPU-only; DOM mode shows the
  original artwork.
- **Nothing moves with reduced motion.** Transitions jump to their end, effects hold
  still.

## Reporting a problem

Open an issue with the browser build from `chrome://version`, the mode, the full
`reason`, and a minimal component. The bug report template asks for exactly these.
