# Choosing a renderer: CSS, React Three Fiber, React Konva or Underglass?

Start with what needs to stay editable. If you're adding depth to a settings form, start with CSS and keep the
form in the DOM. If you're building a model viewer or drawing editor, start with the renderer that owns your
scene. Reach for HTML-in-Canvas when the content you want to shade or composite is itself live HTML.

| What you're building | Start with | What you own |
| --- | --- | --- |
| A form with a tilt, filter or animated layout change | CSS and, for snapshot transitions, the View Transition API | Ordinary DOM and all its layout and interaction. No extra capture pipeline. |
| A 3D product viewer with a camera and lights | [React Three Fiber](https://r3f.docs.pmnd.rs/getting-started/introduction) | A Three.js scene described in React. Mesh interactions are scene events, not native HTML controls. |
| A 2D whiteboard with draggable shapes and resize handles | [React Konva](https://konvajs.org/docs/react/index.html) | A Konva scene described in React. Use DOM controls for things like text editing or an accessible toolbar rather than expecting a canvas shape to behave like an input. |
| An editor whose real forms or HTML artwork must be part of a live GPU composition | [Underglass](../guide/getting-started.md) | The original DOM and interaction, plus supported layer boundaries and a DOM baseline for browsers where GPU mode is unavailable. Not a general-purpose 3D scene or 2D drawing editor. |

These are not mutually exclusive. In a product configurator, keep the color selector as a native form next to a
React Three Fiber viewer. In a label editor, draw the selection handles with React Konva and put the typing
surface in the DOM. Keep those boundaries unless the HTML itself needs to be drawn into the same effect.

## CSS vs WebGPU for live HTML

Suppose a postcard preview needs a subtle tilt and desaturation when you press a button. Put the styles on the
preview: `transform: rotate(-3deg)` and `filter: saturate(0.7)` are enough. Keep the form separate, and honor
`prefers-reduced-motion` if you animate the transform. CSS can already be GPU-composited; using WebGPU is not
in itself a performance improvement.

Now suppose the preview needs red and blue sampled from different positions in the rendered artwork, or a
ripple that refracts an image and the HTML text painted over it together. An SVG filter can displace HTML;
choose a texture-based effect when you need to control exactly how and where it samples. Try **Channel split** and **Ripple** in
[GPU or CSS?](https://underglass.dev/examples/compare) to see the difference, then use the
[Shader lab](https://underglass.dev/examples/effects) and [WGSL walkthrough](../guide/effects.md#how-to-apply-wgsl-to-html)
to put an effect on an artwork layer. Leave the postcard form outside the displacement.

WebGPU buys configurable sampling and composition, but CSS still lays out and paints the HTML; there's capture,
texture memory and GPU work on top. Measure your own layers and update rates rather than treating the demo as
a benchmark. [The runtime write-up](real-controls-drawn-by-webgpu.md#what-it-costs-per-frame) explains what's
included in its measurements and what isn't.

## View Transitions vs a live GPU layer

Use the [View Transition API](https://developer.chrome.com/docs/web-platform/view-transitions/same-document)
to animate between two states, for example when changing a catalog from a grid to a list. Set
`view-transition-name` on the item that should carry across. Given a container with `id="catalog"` and
CSS that switches its layout when `.as-list` is present, wire the view toggle to this callback:

```js
function showList(catalog) {
  const update = () => catalog.classList.add("as-list");
  if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    document.startViewTransition(update);
  } else {
    update();
  }
}
```

### React View Transitions

If your React version exports [`<ViewTransition>`](https://react.dev/reference/react/ViewTransition),
let React coordinate the browser transition instead. Wrap the part that changes and schedule the
update with `startTransition`. For example, switch between a summary and a list of the same products:

```jsx
import { startTransition, useState, ViewTransition } from "react";

function Catalog({ products }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <button onClick={() => startTransition(() => setExpanded(value => !value))}>
        {expanded ? "Show summary" : "Show products"}
      </button>
      <ViewTransition>
        {expanded
          ? <ul>{products.map(item => <li key={item.id}>{item.name}</li>)}</ul>
          : <p>{products.length} products</p>}
      </ViewTransition>
    </>
  );
}
```

Don't also call `document.startViewTransition()` for this update. React sets the transition names
and starts the browser transition. A normal synchronous `setExpanded` alone won't trigger it.
React 18 doesn't export this component; the browser example above needs no React import.

### When the control needs to stay live

The browser animates a transition overlay of old/new representations; the old snapshot is not the old live card
you can still edit. This suits a short handoff where the destination takes over. For an editor whose input has to
stay editable *while* its layer moves and whose new text must keep appearing in the drawing, use a live layer
with matching visual and native hit geometry. Try the **Like** buttons on the [Card deck](https://underglass.dev/examples/motion):
the card moves, but the control is still the original button. See [Motion](../guide/motion.md) for what motion
Underglass supports; arbitrary pixel displacement is not a way to move an interactive control.

## Prototype the boundary first

Build one representative control or artwork layer. With GPU on, update its content and test pointer hits and
keyboard focus where it appears. With GPU off, make sure the task still works. For a renderer you control directly,
read the [native drawing example](../guide/html-in-canvas.md#a-first-example) before adding a shader pipeline.
Underglass's native GPU mode needs HTML-in-Canvas and WebGPU; the optional
[`@underglass/html-in-canvas-polyfill`](../guide/polyfill.md) can cover some older Chromium builds, not all browsers.
If the effect is essential and the audience can't use the required browser path, prefer a design you can deliver
in ordinary DOM.
