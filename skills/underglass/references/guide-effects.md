<!-- Generated from docs/guide/effects.md by `npm run build:skills`. Do not edit: change the source and run it again. -->
# Effects

Online: https://underglass.dev/docs/guide/effects

Sections:

- Colour filters without WGSL
- How to apply WGSL to HTML
- Live media
- Materials on interactive layers
- Effect transitions

Effects are per-pixel GPU programs applied to a **decorative** layer, one that is
inert, `aria-hidden` and has no interactive elements. Keep artwork in its own
decorative `Surface` next to the interactive one. In ordinary DOM the layer simply
shows its original content.

```tsx
<Surface id="art" decorative layout={{ x: 360, y: 20, width: 400, height: 300, overflow: "hidden" }}>
  <Illustration />
</Surface>
```

```tsx
const handle = gpu.setEffects("art", [
  { kind: "ripple", parameters: { amplitude: 6 }, time: { seconds: 0, playing: true },
    bounds: "layer", interaction: "decorative", media: "identity", fallback: "static" },
]);
handle.pause(); handle.seek(1.5); handle.play(); handle.cancel();
```

`bounds`, `interaction`, `media` and `fallback` are explicit on purpose: they state
that the effect stays inside the layer, never touches interactive content, keeps
the media as is, and falls back to the static original. A chain has 1–3 effects,
each kind once. Sampling effects (ripple, chromatic, a custom displacement) come
before colour effects (dissolve, a custom colour function).

| Effect | Parameters | What it does |
| --- | --- | --- |
| `ripple` | `amplitude` 0–12 px | Radial wave that displaces where pixels sample from (refraction) |
| `chromatic` | `displacement` 0–12 px | Shifts the red and blue channels apart |
| `dissolve` | `amount` 0–1, `speed` 0–4 | Animated noise mask over alpha |
| `custom` | your own, up to 4 | Your WGSL: a colour function, or a displacement (below) |

`gpu.setRipple(id, { amplitude, seconds, playing })` is a shortcut for a single
ripple; `setRipple(id, null)` clears it.

## Colour filters without WGSL

For React or Vue, install `@underglass/core` at the same version as your adapter.
Import the helpers from `@underglass/core/filters`, not the adapter. Define a
set once outside the component, then use the controller from `useGPUHost()`:

```ts
import { defineColorFilters, duotone, saturation } from "@underglass/core/filters";

const grades = defineColorFilters([
  duotone([4, 16, 84], [61, 255, 240]), // deep blue shadows, aqua highlights
  saturation(0),                       // greyscale
  [[0, 0, 1, 0], [1, 0, 0, 0], [0, 1, 0, 0]], // cycle the channels
]);

const handle = gpu.setEffects("art", [grades.effect(0, { strength: 0.8 })]);
// In a slider or preset handler, while the effect is active:
const settings = { exposure: 0.5, contrast: 1.1 };
handle.update([grades.effect(1, settings).parameters]);
const rows = grades.matrix(1, settings);
```

Each row multiplies red, green and blue and adds an offset. Alpha stays unchanged.
The GPU blends the selected look with the original, adjusts exposure in stops,
then adjusts contrast around mid-grey. These four parameters share one shader.
`exposure(1)` and `contrast(1.2)` can also be looks of their own.

In ordinary DOM the runtime still shows the original. To keep the edit visible,
use `rows` in an SVG `feColorMatrix` with `colorInterpolationFilters="sRGB"`:
insert a zero before each offset and append the alpha row `0 0 0 1 0`.
The [photo editor](https://underglass.dev/examples/photo) also uses these rows
for its local PNG export. See [ranges and limits](reference-api.md#colour-filters).

## How to apply WGSL to HTML

WGSL runs on a WebGPU texture, not on a DOM node or a CSS selector. Mount your app as in
[Getting started](guide-getting-started.md), put the artwork you want to shade inside the decorative `Surface`
above, and leave the controls that change it in a separate layer. HTML-in-Canvas records the artwork's
browser paint; Underglass feeds it to your [WGSL](https://www.w3.org/TR/WGSL/) function and draws the result.
For example, wire an ordinary slider to the sepia amount below. With GPU off, the slider still works and
the original artwork is visible without sepia.

```ts
import { defineEffect } from "@underglass/react";

export const sepia = defineEffect({
  name: "sepia-glow",
  parameters: { amount: { min: 0, max: 1 } },
  geometry: "color", bounds: "layer", capabilities: ["webgpu"],
  wgsl: `
    let tone = vec3f(dot(color.rgb, vec3f(0.393, 0.769, 0.189)),
                     dot(color.rgb, vec3f(0.349, 0.686, 0.168)),
                     dot(color.rgb, vec3f(0.272, 0.534, 0.131)));
    return vec4f(mix(color.rgb, tone, parameters.x), color.a);`,
});

gpu.setEffects("art", [{ kind: "custom", definition: sepia, parameters: { amount: 0.8 },
  time: { seconds: 0 }, bounds: "layer", interaction: "decorative", media: "identity", fallback: "static" }]);
```

The body is the inside of
`fn(color: vec4f, local: vec2f, extent: vec2f, seconds: f32, parameters: vec4f) -> vec4f`:

- `color` is the layer's pixel.
- `local` is its position in CSS pixels; `extent` is the layer size.
- `parameters` holds your values in declaration order.

It may change colour and alpha but not where a pixel is drawn. For that, define a
displacement.

### Moving pixels

A definition with `geometry: "displacement"` says where each pixel comes from. Its
body is the inside of
`fn(local: vec2f, extent: vec2f, seconds: f32, parameters: vec4f) -> vec2f`: for the
pixel drawn at `local`, it returns the position in the layer (CSS pixels) to draw
there. Returning `local` changes nothing.

```ts
// Venetian blinds: 24 px slats, each sliding out to the right in turn.
export const blinds = defineEffect({
  name: "blinds",
  parameters: { amount: { min: 0, max: 1 } },
  geometry: "displacement", bounds: "layer", capabilities: ["webgpu"],
  wgsl: `
    let slat = floor(local.y / 24.0);
    let turn = fract(slat * 0.37);
    let gone = clamp(parameters.x * 2.0 - turn, 0.0, 1.0);
    return local - vec2f(gone * extent.x, 0.0);`,
});
```

- A position outside the layer draws nothing, so a displacement can also take pixels
  away (the slats above leave gaps). Nothing is ever drawn outside the layer's box.
- It is a sampling effect: it goes before colour effects, and a chain may hold one
  displacement and one colour function.
- Displaced pixels no longer sit where their controls are. Use it on a decorative
  layer, or on any layer with `interaction: "inert"` for the length of a transition:
  the layer's content takes no input until the effect ends.
- Sampling is bilinear with no mipmaps: magnifying is smooth, strong minification
  can shimmer.
- A material cannot use a displacement.

Both kinds share the rest:

- Definitions are **trusted application code**: up to 4 parameters and 4096
  characters. Never build WGSL from user input.
- A new definition can be applied while GPU is on. It compiles in the background and
  appears when ready; the previous frame stays meanwhile. A compile error returns the
  app to DOM with the compiler message as the reason.
- Changing parameters or time never recompiles.

## Live media

Anything that paints inside the decorative layer is captured, including CSS
animations and `<video>` (a camera stream works too). The showcase's webcam pond
refracts a camera image together with HTML text and CSS-animated fish.

## Materials on interactive layers

**Can you shade a button?** Yes, if the shader is a material that only changes bounded brightness and
leaves the button's pixels where they were. Put the real button in an interactive `Surface` and call
`setMaterial` on that surface's ID, as below. Use CSS for the button's usual states and focus styles so
they also work in ordinary DOM. See the [Instrument gallery](https://underglass.dev/examples/instrument)
for a more elaborate use of materials on live controls.

Don't use a displacement chain on a live button: refraction or a dissolve can make a control look like
it's somewhere it isn't, or make it vanish while still focusable. Put that effect on separate decorative
artwork (see the [Shader lab](https://underglass.dev/examples/effects)), or use a transition that deliberately
makes the affected layer inert while its appearance and hit geometry don't agree.

A **material** relights a layer without moving any pixel, so it can sit on a layer
with real controls, permanently. It is a second slot next to the effect chain,
applied first:

```tsx
const sheen = defineEffect({
  name: "sheen", geometry: "color", bounds: "layer", capabilities: ["webgpu"],
  parameters: { strength: { min: 0, max: 1 } },
  wgsl: "return vec4f(color.rgb * (1.0 + parameters.x * (1.0 - local.y / extent.y)), color.a);",
});
const material = gpu.setMaterial("card-7", {
  kind: "custom", definition: sheen, parameters: { strength: 0.5 },
  interior: { max: 0.04 },
  bounds: "layer", interaction: "material", media: "identity", fallback: "static",
});
material.update({ strength: 0.2 }); // no recompile
material.cancel();
```

- The layer's controls keep taking clicks, focus and typing. Nothing is made inert.
- **Contrast is protected.** The runtime calls your WGSL with a neutral grey, not
  the layer's pixels, and turns the result into one brightness factor per point,
  limited to `interior.max` (0 to 0.1). Text and the background behind it change
  by the same factor, so a material can shade a card but cannot wash out its text.
- A material stays on the layer when the page returns to ordinary DOM (which shows
  the original) and applies again when GPU comes back. It ends when you cancel or
  dispose it, set another material on the layer, or remove the layer.
- Custom materials need WebGPU and cannot be combined with build-time compiled
  programs, like custom effects.

The built-in `relief` material is the other kind. Instead of WGSL it takes a scene in
the [Strata Rendering Model](https://github.com/RaananW/underglass/blob/main/docs/ui-library/rendering-model.md)'s format: relief
primitives (raised keys, wells, grooves, knobs, rings) lit from one light, with bevels,
shadows, finishes and focus edges. Strata's GPU presentation builds these scenes for
you; `handle.update(scene)` changes states such as hover and press without
recompiling.

The `objects` material takes a version 2 scene: the same, plus real 3D objects (keys
that travel when pressed, wells, bezels, spherical knobs) seen through a perspective
camera. Their tops stay exactly on the captured labels, and nothing is ever drawn
outside the control it belongs to, so clicks still land on the real elements.

The `instrument` material takes a version 4 scene: each control becomes real hardware
(knob caps, fader carriages, key caps, switch levers) built from profiles and drawn as
lit meshes after its layer. Set each object's `t` from the control's native value with
`handle.update(scene)`: the parts move with no capture and no change to hit testing.
A part that could leave its control's box at any point of its travel is drawn flat
instead, and `state().materials` says which and by how much
([API](reference-api.md#the-instrument-material)).

## Effect transitions

A layer with real controls can leave or arrive **through an effect**: it burns away
when it is removed, or opens like an iris when it appears. `effectTransition` runs a
transition effect on a layer over time:

```tsx
import { burnTransition, irisTransition } from "@underglass/react";

const gpu = useGPUHost();
await gpu.effectTransition("card-7", burnTransition, { duration: 600, easing: "ease-in" }).finished;
removeCard(7); // the card is gone from the screen: now take it out of the app

gpu.effectTransition("card-8", irisTransition, { duration: 500, direction: "in" });
```

- `direction: "out"` (the default) takes the layer away. Afterwards it **stays gone**,
  with its content inert, until you remove the layer, start another transition on it,
  or call `handle.cancel()`. So remove it when `finished` resolves, and nothing
  flashes back in between.
- To keep the layer and take out only what is in it, remove the content and call
  `handle.cancel()` in the same task, in either order. The layer then stays empty: it
  is released in the frame that first shows it without the content. (`Presence` does
  this for you.) Cancelled with its content unchanged, the layer shows again at once.
- `direction: "in"` brings the layer in and ends with the layer as it is, interactive.
- While it runs, the layer's content is inert, as for every effect on an interactive
  layer (below). The frames are GPU-only work: no capture, no upload, no recompile.
- `duration` and `delay` are milliseconds (at most 60000 together). `easing` is
  `linear`, a named CSS easing or `cubic-bezier(...)`.
- Starting a transition with the same effect on a layer that is mid-transition
  continues from where it is, so a card that is leaving can turn round.
- `finished` resolves with `{ status: "completed" | "cancelled", reason }`. It is
  cancelled when you cancel it, when another effect takes the layer, when the layer
  is released, and when the page returns to ordinary DOM.
- In ordinary DOM, and with reduced motion, nothing of the effect is drawn and the
  layer shows as it is; the content is inert just the same. Reduced motion completes
  at once. A hidden tab pauses the transition.

| Transition | What it does |
| --- | --- |
| `dissolveTransition` | A noise mask eats the layer (the built-in `dissolve`; needs no custom shader) |
| `burnTransition` | Burns away along a noise front, with a glowing rim and charring ahead of it |
| `irisTransition` | An aperture opens from the centre, behind a shock wave that bends the layer round its rim |
| `scanTransition` | A bar of light crosses from the top; the bar is a glass rod that magnifies what it crosses |
| `mosaicTransition` | Tiles turn edge on, one after the other along a diagonal, and are gone |
| `exposureTransition` | Overexposed until nothing is left: the type burns out first |
| `blindsTransition` | Venetian blinds: slats slide out one after the other |
| `waterTransition` | Goes under water: it ripples and its colours part as it fades |
| `pixelateTransition` | Breaks into blocks that grow, then drop out one after the other |
| `glitchTransition` | A broken signal: horizontal slices tear sideways, the colour channels part, and bands drop out |
| `genieTransition` | Drawn into a funnel and poured through a point at the middle of its bottom edge |
| `foldTransition` | Folds up like a sheet of paper: four panels close on its top edge, shaded as they tilt |

Each one sizes itself from the layer, so the same transition serves a toast and a
whole page. They are separate exports, and a bundler drops the ones you do not import.
All but `dissolveTransition` are custom effects and need WebGPU.

`Presence` takes one as its `enter` or `exit` ([motion](guide-motion.md#enter-and-exit-with-presence)):

```tsx
<Presence id="toast" present={open} enter={slideIn} exit={{ effect: burnTransition, duration: 600 }}>
  <Toast />
</Presence>
```

### From one layer to another

`effectHandover` takes one layer out while another comes in, as one call with one
handle. Use it to swap a page for the next one, or one card for another:

```tsx
import { burnTransition, irisTransition } from "@underglass/react";

// "page-home" is on screen and "page-settings" is mounted: hand over, then remove the old page
await gpu.effectHandover("page-home", "page-settings", burnTransition, { duration: 600 }).finished;
removePage("home");

// each layer its own transition, the new card 150 ms after the old one starts to go
gpu.effectHandover("card-1", "card-2", { out: burnTransition, in: irisTransition }, { duration: 500, offset: 150 });
```

- Both layers run on **one clock**. They change in the same frames, each drawn once,
  and a hidden tab or a shader that still compiles holds both, so they cannot drift
  apart. The frames are the same GPU-only work as for one transition.
- The effect is one transition for both layers, or `{ out, in }` for each its own.
- Each layer takes `duration`. `offset` starts the arriving layer that many
  milliseconds after the leaving one: `0` (the default) moves them together,
  `offset: duration` brings the one in when the other has gone, and anything in
  between overlaps them. A negative offset starts the arriving layer first. The
  arriving layer is not drawn before its start. `duration`, `delay` and the size of
  `offset` are at most 60000 together; `easing` applies to both.
- Each layer ends as after its own transition. The one that left **stays gone**, with
  its content inert, until you remove it, so remove it when `finished` resolves. The
  one that arrived is as it is, interactive. Until it is removed, the layer that left
  still takes the clicks on its own area, which matters when it lies over the other.
- `handle.cancel()` ends both: each layer shows as it is, interactive, including one
  that had already gone. If one of them ends by itself (you removed it, or gave it
  another effect), the other goes on to its own end.
- `finished` resolves when both have ended: `completed` when both completed,
  otherwise `cancelled` with the reason of the first that was.
- Handing over in the other direction with the same effect while a handover runs
  turns both layers round from where they are.
- Both layers must be enrolled when you call it, and they must be two layers. A call
  that is refused for either layer changes neither.
- Ordinary DOM, reduced motion and a hidden tab behave as for one transition: with
  reduced motion the handover completes at once, with the one layer inert and the
  other interactive.

### Your own transition

A transition effect is a chain of 1–3 operations and a function that gives their
parameters for a progress from 0 (the layer exactly as it is) to 1 (nothing left of
it):

```ts
import { defineEffect, defineTransitionEffect } from "@underglass/react";

const slideAway = defineTransitionEffect({
  name: "slide-away",
  operations: [{ kind: "custom", definition: defineEffect({
    name: "slide-away", parameters: { amount: { min: 0, max: 1 } },
    geometry: "displacement", bounds: "layer", capabilities: ["webgpu"],
    wgsl: "return local + vec2f(parameters.x * extent.x, 0.0);",
  }) }],
  parameters: progress => [{ amount: progress }],
});
```

- An operation is a built-in (`{ kind: "ripple" }`, `"chromatic"`, `"dissolve"`) or a
  custom effect, in the order of every chain: sampling effects before colour effects.
  `playing: true` runs the operation's own clock during the transition (a ripple that
  keeps moving).
- `parameters(progress)` returns one parameter set per operation and is called every
  frame. The definition is checked at progress 0, 0.5 and 1 when you define it.
- Make the chain an exact identity at 0 and draw nothing at 1: the layer must not
  jump when the transition starts, and must be gone when it ends.

### By hand

`effectTransition` is built on `setEffects`. Use that directly when the effect is not
a function of time, such as a shockwave you drive from a drag or from scrolling.
Declare `interaction: "inert"` instead of `"decorative"`:

```tsx
const inert = { bounds: "layer", interaction: "inert", media: "identity", fallback: "static" } as const;
const handle = gpu.setEffects("card-7", [
  { kind: "ripple", parameters: { amplitude: 8 }, time: { seconds: 0, playing: true }, ...inert },
  { kind: "dissolve", parameters: { amount: 0, speed: 0 }, time: { seconds: 0 }, ...inert },
]);
// Every frame of the transition:
handle.update([{ amplitude: 8 * (1 - t) }, { amount: t, speed: 0 }]);
// When it ends (or remove the layer):
handle.cancel();
```

- While the handle is active, the layer's content is `inert`: no clicks, focus or
  typing reach it, and focus inside it is lost. The layer's own box still catches
  clicks, so a click on distorted pixels never reaches a control inside or under it.
- Ending the handle (`cancel`, `dispose`, a new `setEffects`, removing the layer or
  returning to ordinary DOM) makes the content interactive again.
- `update` changes parameters every frame without recompiling anything.
- The layer's boundary element must not itself be a control. `Surface` renders a
  `<section>`, which is fine.
- In ordinary DOM nothing is drawn, but the content is still inert until the handle
  ends, so a transition behaves the same in both modes. With reduced motion the
  effect shows its original pixels.
