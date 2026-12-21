/**
 * The showcase catalog: the copy for each example card, the example page's heading and the "Why the GPU
 * here" panel, the groups the gallery shows them in, plus routing and page metadata (`seo.ts` builds each page's head
 * from it). Pure data with no Underglass imports, so it is shared by `main.tsx` (the page chrome outside the
 * Underglass root), the home page (`home/page.tsx`), `demos.tsx` and the unit tests.
 */

/**
 * Why each example uses the GPU, stated honestly: what the GPU path does here and
 * what CSS alone would do, including where CSS would be just as good.
 */
export interface GPUReason { headline: string; points: readonly string[]; css: string }

/**
 * Every example, in catalog order. `id` names the example's page (`examples/layers`) and selects the demo in
 * `demos.tsx`; `summary` is the card's text and `detail` the example page's. `as const` keeps the ids as literal types
 * for `ExampleId`, and `satisfies` checks that each entry has a complete `gpu` explanation.
 */
export const examples = [
  { id: "layers", number: "01", title: "Postcard studio", topic: "Native React forms in WebGPU", category: "Native controls",
    summary: "Design a postcard with real inputs, radio swatches and stamps. One native React form edits the GPU-presented card, with a riso print effect.",
    detail: "Type, pick a palette and a stamp, then save. Five surfaces share one compositor; the form, the card and the outbox are the original React controls in both DOM and GPU.",
    gpu: {
      headline: "A print effect on live artwork, while the form stays native.",
      points: [
        "Riso print shifts the red, green and blue channels of the rendered landscape apart, like a misregistered print run.",
        "Every surface, the form included, is one texture in one WebGPU frame. Typing re-uploads only the layer whose pixels changed.",
      ],
      css: "CSS filters can blur, tint or rotate hues, but none moves one colour channel independently of the others. An SVG filter chain can approximate it, but it isn't programmable per pixel and gets expensive on large areas that keep changing.",
    } },
  { id: "motion", number: "02", title: "Card deck", topic: "React layer animation in WebGPU", category: "Motion",
    summary: "Deal, stack, fan and shuffle four layer cards with staggered GPU motion. Like a card mid-flight: its button stays native.",
    detail: "Each arrangement is one declarative transition group, pivoted around card centres. React does not re-render to move a card; with reduced motion the cards go straight to their places.",
    gpu: {
      headline: "Cards fly as textures, and the felt table ripples when they land.",
      points: [
        "A moving card only updates a matrix: no style recalculation, layout, repaint or React render per frame.",
        "When an arrangement settles, the table, which is real DOM with text, ripples: its rendered pixels are displaced in a radial wave.",
        "Rotated card edges are antialiased in the shader, and clicks still land on the original Like buttons mid-flight.",
      ],
      css: "Honestly, CSS moves cards just as smoothly: transform and opacity already run on the compositor. What CSS can't do is bend the table's rendered pixels. The nearest equivalent is an animated SVG displacement filter, which is slow across an area this size.",
    } },
  { id: "effects", number: "03", title: "Shader lab", topic: "WGSL effects on live HTML", category: "Effects",
    summary: "Chain ripple, chromatic, dissolve and a custom WGSL aurora on decorative artwork, with native sliders for every parameter.",
    detail: "Effects touch only the inert, aria-hidden artwork layer. Ordinary DOM keeps the static original artwork and every control; GPU mode runs the chain in the shared compositor.",
    gpu: {
      headline: "Per-pixel programs running on a live DOM subtree.",
      points: [
        "Ripple and chromatic move where each pixel samples from; dissolve masks pixels with animated noise.",
        "Aurora is application-written WGSL, compiled at runtime and chained after the built-in effects in one pass.",
        "Sliders change uniforms only. The artwork is captured once, not repainted per frame.",
      ],
      css: "CSS filters are a fixed menu (blur, brightness, hue-rotate…) applied to a whole element. You can't run your own per-pixel code on rendered HTML, and ripple, chromatic split and noise dissolve don't exist as CSS filters.",
    } },
  { id: "presence", number: "04", title: "Notification stack", topic: "React enter and exit animation", category: "Presence",
    summary: "Send notifications that slide in and out with Presence while their Dismiss buttons remain ordinary React buttons, and each arrival ripples the phone.",
    detail: "Each slot is a stable surface whose React subtree is retained through its exit motion, then removed. Completion results land in the log. Nothing is cloned to fake an exit.",
    gpu: {
      headline: "Each arrival sends a pulse through the phone screen.",
      points: [
        "A new notification ripples the phone's wallpaper: a displacement of its rendered pixels, timed to the arrival.",
        "The toasts enter and leave as GPU-presented layers; their Dismiss buttons are the original React buttons throughout.",
      ],
      css: "Sliding toasts in and out is easy in CSS. Presence's job here is keeping a React subtree mounted through its exit without clones. The GPU part is the pulse, which CSS can't do to rendered content.",
    } },
  { id: "tasks", number: "05", title: "Small tasks, real controls", topic: "A React to-do app in WebGPU", category: "Applications",
    summary: "Try the maintained task app: create, search and edit local tasks with native inputs and a detail view, while the poster beside it ripples on each change.",
    detail: "This is the existing task component, not a duplicate. Tasks live in memory only; switching examples resets their local state.",
    gpu: {
      headline: "The app is unchanged; its artwork reacts to every task.",
      points: [
        "Adding, completing or removing a task sends a ripple through the inert poster beside the app.",
        "The task app is the maintained component, unmodified, presented as GPU layers with native inputs, focus, scrolling and dialog.",
      ],
      css: "In ordinary DOM the app works identically, which is the point: GPU presentation is additive. The ripple has no CSS equivalent.",
    } },
  { id: "pond", number: "06", title: "Webcam pond", topic: "WebGPU water refraction on HTML", category: "Experimental",
    summary: "See yourself reflected in a koi pond. The koi are plain HTML spans, refracted by GPU water. Feed them from a native lily pad.",
    detail: "Optional camera, on your device only: nothing is recorded or sent anywhere. The pond floor, your text, the fish and the reflection are ordinary HTML in one decorative layer; ripple refraction and a custom WGSL water shader run over it on the GPU.",
    gpu: {
      headline: "Live HTML and your camera image, refracted and lit as water.",
      points: [
        "The koi are pure HTML: each fish is a <span> drawn with CSS gradients and moved by CSS transitions and animations, no images or canvas. X-ray labels them.",
        "A continuous ripple bends where every pixel samples from, so the text on the floor, the fish and your reflection wobble together like light through water.",
        "A custom WGSL shader adds caustic light, depth tint and glints, compiled while the GPU keeps presenting.",
        "Each camera frame is captured from the original <video> element straight into a GPU texture; the lily pad's buttons stay native while it floats rotated above.",
      ],
      css: "CSS can show a mirrored, semi-transparent video. It can't refract it: there is no way to displace the rendered pixels of video, text and animated elements together in a wave, or to light them with caustics. backdrop-filter offers blur and colour, not distortion.",
    } },
  { id: "fluent", number: "07", title: "Fluent release board", topic: "Fluent UI v9 in WebGPU", category: "Applications",
    summary: "Stock Fluent UI v9 components that burn away, materialise and take a hit on the GPU, and still work as real controls. Throw cards between lanes on springs.",
    detail: "Every control is an unmodified Fluent UI v9 component. Archive a card and the live card burns away; add one and it materialises; open one and its editor, a full Fluent form, grows out of it. During each effect the layer's content is inert, so no click lands on displaced pixels; afterwards it is the same interactive component. Fluent's menus, dropdowns and dialog render in the adapter's overlay host.",
    gpu: {
      headline: "Per-pixel transitions on live components, not on pictures of them.",
      points: [
        "Archiving burns the real Fluent card away along a noise front with an ember rim (custom WGSL); adding one materialises it out of a cyan dissolve while it springs out of the panel.",
        "Opening a card grows a full Fluent editor out of it under ripple, chromatic split and a dissolve. Once formed, its inputs, radio group, dropdown and slider work, and every edit updates the card underneath live.",
        "Throw a card hard: it flies on a spring that keeps your release speed and lands with a shockwave through the card itself. Released cards warp into the poster.",
        "While an effect runs, the layer's content is inert and its box still catches clicks, so input never reaches a control the pixels no longer show.",
      ],
      css: "CSS can fade, scale and move a component, and View Transitions can morph between snapshots, but nothing in CSS burns, refracts or splits the channels of live, rendered controls. An animated mask-image with a noise texture comes closest to a dissolve, without the glowing edge or displacement, and View Transition snapshots are frozen pictures. Here the effect runs on the real component's current pixels.",
    } },
  { id: "compare", number: "08", title: "GPU or CSS?", topic: "Comparing WebGPU and CSS animation", category: "Comparison",
    summary: "Six jobs done twice, side by side: the best CSS technique on the left, Underglass on the right, with a frame meter. One of them is a job where CSS wins.",
    detail: "Pick a comparison, then animate one side at a time and watch the meter. The left pane is CSS: keyframes, SVG filters, color-mix() and backdrop-filter. The right pane is Underglass: one capture of the same HTML and a shader. In ordinary DOM the right pane shows that raw capture.",
    gpu: {
      headline: "The GPU wins when pixels change but content doesn't.",
      points: [
        "Glowing tiles and the 2,052-cell heat map look the same on both sides. CSS re-styles or repaints every element each frame; Underglass captures once and runs one shader pass.",
        "Ripple, channel split and burn are effects CSS can only approximate, with SVG filters re-rendered every frame or with three copies of the content.",
        "Frosted glass is the honest counter-example: backdrop-filter and transform keyframes are already composited by the browser, and Underglass can't blur at all.",
      ],
      css: "Animate transform and opacity with CSS whenever you can: the browser composites them, often off the main thread, with no capture. Reach for Underglass when the effect needs per-pixel work CSS doesn't have, or when many elements change only in how they look.",
    } },
  { id: "strata", number: "09", title: "Strata components", topic: "A 3D React component library", category: "Design system",
    summary: "Every Strata component, from buttons to tables, dialogs and toasts, in one design language that CSS draws flat and the GPU lights in 3D.",
    detail: "Switch tabs to see each group, then pick a level and a theme in the bar. The components are @underglass/ui's React bindings: ordinary DOM with the Strata stylesheet, presented on the GPU by useStrataGpu when GPU mode is on.",
    gpu: {
      headline: "Depth that is lit, not painted on.",
      points: [
        "Relief: one shader lights every raised face, bevel and well from the same light and casts each control's shadow onto its panel, from the tokens CSS reads too.",
        "Objects: buttons become keys that travel into their bezels when pressed, checkboxes, radios and switches wells with a lit mark, dot or knob standing in them, and sliders a metal rail with a puck. The original controls still take every click and key.",
        "Scene: a lit backdrop behind the panels, panels that settle with a spring, and confetti from Celebrate that falls over the UI without catching a click.",
      ],
      css: "Strata's CSS presentation is the honest baseline, and close to Relief: gradients, inset and drop shadows from the same light tokens. It is what you see without Underglass, with forced colours or with GPU off. CSS can't shade a face per pixel, draw a key that travels into a bezel with a contact shadow, or light controls from an environment.",
    } },
  { id: "instrument", number: "10", title: "Instrument gallery", topic: "WebGPU knobs, switches and faders", category: "Design system",
    summary: "Every Instrument component as hardware: knobs, faders, switches, lamps, meters, a jog wheel and a patch bay, plus a synthesiser voice wired like the real thing.",
    detail: "Pick a presentation level, a theme and a character, carry the pointer as a light, and browse the catalogue by group. The Synthesiser tab is a whole panel of real controls wired to each other: the knobs and faders set the meter, a patch jack opens the filter and lights its LED, the wheel loads a patch. The controls are native inputs, selects, meters and buttons.",
    gpu: {
      headline: "Machined parts, lit by one key light and by the lamps themselves.",
      points: [
        "Instrument: knobs, faders, switch levers and the jog wheel are real meshes (a chamfered cap, a carriage, a lever, a bearing collar) that turn, slide and tip on springs; the native control still takes every click and key.",
        "Light: every lamp, LED, lit ring, display backlight and meter segment is an emitter that lights the faceplate, the parts beside it and the wall past the panel's edge, within the contrast guard. The pointer is one more, carried by the visitor.",
        "Characters: studio is the same markup with other proportions, finishes and springs, one attribute away.",
      ],
      css: "The CSS presentation is the honest baseline: the same tokens draw gradients, inset and drop shadows, so a knob still reads as a knob. CSS cannot light a neighbouring face from a lamp, reflect the faceplate in a metal cap, or turn a mesh on a spring.",
    } },
  { id: "transitions", number: "11", title: "Transition effects", topic: "React shader enter and exit effects", category: "Transitions",
    summary: "Twelve built-in transition effects on one live card: burn, iris, genie, fold and more take it away and bring it back, with its controls and what you typed.",
    detail: "Pick an effect and play it. The card is a layer with a text field, a switch and a counting button. Presence runs the effect as the card's exit and as its enter, so the card is unmounted while it is gone and comes back with what you typed. While an effect runs the card takes no input; the controls beside it are another layer and keep working.",
    gpu: {
      headline: "A layer leaves through a shader and comes back as the same controls.",
      points: [
        "Each effect is a chain of one to three per-pixel operations on the card's rendered pixels. Its parameters follow the progress every frame, and the card is not captured again while it runs.",
        "Burn, iris, scan, mosaic, exposure, blinds, water, pixelate, glitch, genie and fold are WGSL that ships in @underglass/react; dissolve is the built-in noise mask. Each sizes itself from the layer, so the same twelve serve a toast and a whole page.",
        "The card is inert only while an effect runs. After its enter it is the original React subtree again, with native hit testing.",
      ],
      css: "CSS can fade, slide, scale and clip a card away, and a gradient mask can wipe it. It cannot burn it along a noise front, pour it through a point or tear it into slices: those mask or move single pixels of rendered HTML. In ordinary DOM, and with reduced motion, nothing of the effect is drawn: the card goes and comes back.",
    } },
  { id: "glass", number: "12", title: "Liquid Glass", topic: "Draggable React windows in WebGPU", category: "Desktop",
    summary: "Drag two translucent React windows across a mountain sunset. WebGPU bends the wallpaper under the glass while your notes and sliders stay native.",
    detail: "Drag either title bar or focus it and use the arrow keys. Write a field note, change the sky and move the sun. The pointer casts a reflection across the desktop.",
    gpu: {
      headline: "Bend the desktop, not the controls.",
      points: [
        "A displacement shader refracts the wallpaper around each rounded window edge. A second operation adds a reflection that follows the pointer.",
        "The windows move as separate layers. Their text, selection and native hit regions move together, outside the distortion.",
      ],
      css: "Translucent panels work in CSS. Here the glass also changes where the compositor samples the wallpaper. In DOM mode and with reduced motion the windows still move, without refraction or the moving light.",
    } },
  { id: "photo", number: "13", title: "Photo editor", topic: "Live React photo filters in WebGPU", category: "Photography",
    summary: "Try 36 live photo filters in React. Adjust strength, exposure and contrast, compare with the original and save a PNG. Your photo stays on this device.",
    detail: "Choose from Film, Colour, Mono, Duo, Light and Prism. Start with St. Mary Lake or open your own photo. Compare the edit with the original and save a local copy.",
    gpu: {
      headline: "One image, 36 colour grades, no round trip to a server.",
      points: [
        "One shader from @underglass/core/filters grades the photo. Changing the look or a slider updates four numbers without compiling another shader or replacing the photo texture.",
        "The original file stays untouched. The native controls and filter thumbnails are a separate layer, and only Save PNG processes the full image for download.",
      ],
      css: "CSS filters can adjust contrast and saturation. These looks also map shadows and highlights to different colours. An SVG colour matrix provides the same grades in DOM mode and with reduced motion.",
    } },
] as const satisfies readonly { id: string; gpu: GPUReason; [key: string]: unknown }[];

/** The id of one catalog example, such as `"layers"` or `"pond"`. */
export type ExampleId = typeof examples[number]["id"];
/**
 * The gallery's groups (`/examples`), in page order, each with its examples in catalog order. Every example is in
 * exactly one (`tests/unit/showcase.unit.test.mjs`). The home page shows the first three of the first group.
 */
export const groups = [
  { id: "start", title: "Start here", note: "What the GPU adds to a live page, and one honest look at where CSS is enough.", ids: ["motion", "effects", "compare"] },
  { id: "apps", title: "Real controls at work", note: "From a text field to a photo editor, the controls are ordinary React.", ids: ["layers", "presence", "tasks", "pond", "transitions", "glass", "photo"] },
  { id: "libraries", title: "Component libraries", note: "Stock Fluent UI components and two faces of Strata, the component library built on Underglass.", ids: ["fluent", "strata", "instrument"] },
] as const satisfies readonly { id: string; title: string; note: string; ids: readonly ExampleId[] }[];
/**
 * Whether an example's stage is fluid (`.stage-fluid`): as wide as the page and as tall as its content, so it reflows to a
 * phone's width. The others share the fixed 1040x700 stage, which scrolls sideways on a small screen.
 */
export const fluidStage = (id: ExampleId) => id === "instrument" || id === "transitions" || id === "glass" || id === "photo";
/** The example with `id`. */
export const exampleOf = (id: ExampleId) => examples.find(example => example.id === id)!;
/** The examples before and after `id` in catalog order; the first follows the last. */
export function neighbours(id: ExampleId) {
  const at = examples.findIndex(example => example.id === id), count = examples.length;
  return { previous: examples[(at + count - 1) % count]!, next: examples[(at + 1) % count]! };
}
/**
 * The picture on an example's card, under the site's base path: `public/thumbs/<id>.jpg` (720x485) or, `small`,
 * `public/thumbs/<id>-s.jpg` (360x243). Both are made by `scripts/showcase-thumbnails.mjs`.
 */
export const thumbnail = (id: ExampleId, base: string, small = false) => `${base}thumbs/${id}${small ? "-s" : ""}.jpg`;
export const thumbnailSize = { width: 720, height: 485, small: { width: 360, height: 243 } } as const;
/** Maps a location hash (`#/motion`, `#motion` or empty) to an example id; unknown ids open `"layers"`. */
export function route(hash: string): ExampleId {
  const id = hash.replace(/^#\/?/, "");
  return examples.find(example => example.id === id)?.id ?? "layers";
}
/** An example's page path, relative to the site base: `examples/motion`. */
export function examplePath(id: ExampleId) { return `examples/${id}`; }
export const exampleMarkdownPath = (id: ExampleId) => `${examplePath(id)}.md`;
export const exampleTitle = (id: ExampleId) => {
  const { title, topic } = exampleOf(id);
  return `${title}${title.endsWith("?") ? "" : ":"} ${topic}`;
};
/**
 * Maps a pathname under `base` (`/underglass/examples/motion`, with an optional `.html` or trailing
 * slash) to its example id. The examples' index (`examples`), other paths and unknown ids give `undefined`.
 */
export function exampleFromPath(pathname: string, base: string): ExampleId | undefined {
  if (!pathname.startsWith(base)) return undefined;
  const id = /^examples\/([\w-]+?)(?:\.html|\/)?$/.exec(pathname.slice(base.length))?.[1];
  return examples.find(example => example.id === id)?.id;
}

/** The canonical site: every page's canonical URL, sitemap entry and social card points here. */
export const site = {
  origin: "https://underglass.dev",
  name: "Underglass",
  title: "HTML-in-Canvas for React and Vue | Underglass",
  description: "Use HTML-in-Canvas and WebGPU to animate real React and Vue controls. Keep native clicks, focus and typing, with ordinary DOM fallback and an optional polyfill.",
  repository: "https://github.com/RaananW/underglass",
  /** The documentation site (`examples/docs`), served beside the showcase on the canonical domain. */
  docs: "https://underglass.dev/docs",
  npm: "https://www.npmjs.com/package/@underglass/react",
  author: { name: "Raanan Weber", url: "https://github.com/RaananW" },
} as const;

/**
 * GPU-mode screenshots (Chrome Canary) in `src/previews/<name>.jpg`, 1041x700: shown to visitors whose
 * browser cannot run GPU mode, and the example page's social card.
 */
export const previews: Partial<Record<ExampleId, string>> = {
  layers: "postcard-studio", motion: "card-deck", effects: "shader-lab", presence: "notification-stack", pond: "webcam-pond",
};

/** The path of the examples' index page, relative to the site base: the gallery of every example. */
export const examplesPath = "examples";
/**
 * The title, description and canonical path (relative to the site root) of a page: the home page (`"home"`,
 * `src/home`), an example's page, or without an id the examples' index.
 */
export function pageMeta(id?: ExampleId | "home") {
  if (id === "home") return { title: site.title, description: site.description, path: "" };
  if (!id) return { title: "Live HTML-in-Canvas examples | Underglass", path: examplesPath,
    description: `${examples.length} live HTML-in-Canvas examples: real React controls drawn by one WebGPU compositor, each with a switch between GPU presentation and ordinary DOM.` };
  const example = examples.find(entry => entry.id === id)!;
  return { title: `${exampleTitle(id)} | Underglass`, description: example.summary, path: examplePath(id) };
}
