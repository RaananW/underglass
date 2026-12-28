import { exampleOf, examplePath, exampleTitle, site, thumbnail, thumbnailSize, type ExampleId } from "./catalog.ts";

const tutorials = {
  layers: {
    try: "Type a title and message, choose a palette and stamp, then save. Switch between DOM and GPU and try the same edits. Turn on Riso print to see a channel split on the artwork, not on the form.",
    how: "Keep form values in React state and render the preview as a Surface. The editor, preview and outbox have separate presentation boundaries, so an artwork effect does not change how a radio button or text field receives input.",
    code: `<Surface id="showcase-card" aria-label="Postcard preview">
  <strong>{title || "Untitled"}</strong>
  <p>{message}</p>
</Surface>`,
    source: "postcard.tsx",
    guide: ["Surfaces and layers", "guide/concepts"],
  },
  motion: {
    try: "Like a card, then choose Fan, Shuffle or Play layer journey. Watch the counter stay with its card as the pose changes, and use the Stagger slider to space out the starts.",
    how: "Give each card a stable layer ID. The deck sends typed poses to the controller rather than rendering new React controls every frame. Read the transition handle to know when motion finishes; the Like buttons and counts remain React state.",
    code: `const handle = controller.transition(card.id, motion);
const result = await handle.finished;`,
    language: "ts",
    source: "deck.tsx",
    guide: ["Animating layers", "guide/motion"],
  },
  effects: {
    try: "Choose Glitch or Melt, then toggle the operations and adjust their sliders. Switch to DOM to compare the original artwork with the GPU version.",
    how: "Build an ordered chain of up to three effects on the rendered artwork. Ripple and chromatic split change how pixels are sampled; Aurora is a custom WGSL colour effect. Keep the controls on another surface and use one clock so changing a slider does not restart the effect.",
    code: `const effect: EffectDescriptor = {
  kind: "chromatic",
  parameters: { displacement: 8 },
};`,
    language: "ts",
    source: "lab.tsx",
    guide: ["Layer effects and custom WGSL", "guide/effects"],
  },
  presence: {
    try: "Send and dismiss notifications in quick succession. Follow the completion log to see when each enter or exit finishes. In GPU mode, notice the ripple on the phone wallpaper.",
    how: "Wrap each slot's content in Presence instead of conditionally rendering it at the call site. Set present to false to start an exit; Presence keeps the original subtree mounted until the exit finishes. The wallpaper ripple is separate from the toast's movement.",
    code: `<Presence id={slotId} present={slot.present} enter={enter} exit={exit}>
  <button type="button" onClick={dismiss}>Dismiss</button>
</Presence>`,
    source: "notices.tsx",
    guide: ["Mounting and unmounting with Presence", "guide/motion"],
  },
  tasks: {
    try: "Create a task, search the list, open its detail view and mark the task complete. Switch to DOM and repeat: the same inputs and dialog work, without the poster ripple.",
    how: "Reuse the existing TodoApp. The showcase listens to its transition callback and draws a pulse on a decorative poster. Task data lives in memory and resets when you leave this example.",
    code: `const transitions = useMemo(() => taskTransitions(controller), [controller]);
useEffect(() => () => transitions.stop(false), [transitions]);
return <TodoApp onTransition={transitions.pulse} />;`,
    source: "tasks.tsx",
    guide: ["Adding GPU presentation to native components", "guide/components"],
  },
  pond: {
    try: "Type on the pond floor, drop a pebble and enable X-ray to identify the HTML in the scene. The camera is optional and its video stays on your device. The lily pad still takes native clicks over the water.",
    how: "Render the text, CSS fish and optional video into one decorative layer. A ripple distorts the sampled layer and a colour-only WGSL pass adds caustics. Keep the interactive lily pad on a separate Surface so the distortion does not move its hit targets.",
    code: `<Surface id="showcase-card" aria-label="Lily pad" origin="center"
  transform={{ rotation: -7 }}>
  {controls}
</Surface>`,
    source: "pond.tsx",
    guide: ["Effects and hit testing", "guide/effects"],
  },
  fluent: {
    try: "Open a card and edit it, move it between lanes, then archive it. Try a dropdown or the archive dialog while the board is in GPU mode.",
    how: "Place a FluentProvider inside each presented Surface. Route Fluent's portals to the adapter's native overlay host, outside the sampled layers. That keeps menus and dialogs native while the card underneath can animate on the GPU.",
    code: `const overlay = useNativeOverlayHost();
return <PortalMountNodeProvider value={overlay}>
  {board}
</PortalMountNodeProvider>;`,
    source: "fluent.tsx",
    guide: ["Component boundaries and native overlays", "guide/components"],
  },
  compare: {
    try: "Start with the heat map, then switch to frosted glass. Animate one side at a time and compare the frame meter on your device. The DOM-only Underglass pane shows the unshaded artwork.",
    how: "Measure the same job both ways. A shader can recolour thousands of cells after capturing the HTML once. For frosted glass, use the browser's own blur and compositor transforms instead; this example does not implement a WebGPU blur.",
    code: `.glass {
  backdrop-filter: blur(12px);
}
/* Move the background blobs with transform keyframes. */`,
    language: "css",
    source: "compare.tsx",
    guide: ["Choosing layer effects", "guide/effects"],
  },
  strata: {
    try: "Open a component tab, then change the theme and switch among Relief, Objects and Scene. In GPU mode, try pressing a button or moving a slider and compare the depth with the DOM version.",
    how: "Start with Strata's ordinary React components and stylesheet. Attach useStrataGpu to the panels that should be presented, not to the app's entire document. The same tokens inform CSS and GPU lighting and the controls keep their native interaction.",
    code: `import "@underglass/ui/css";
import { useStrataGpu } from "@underglass/ui/react";

const strata = useStrataGpu(controller, {
  panels: ".ug-panel, .ug-app-bar",
});`,
    language: "ts",
    source: "strata.tsx",
    guide: ["Strata component documentation", "strata/components"],
  },
  instrument: {
    try: "Turn a knob, drag a fader or toggle a switch, then change the character. Compare the CSS and Instrument levels to see which parts of the lighting and movement come from the scene.",
    how: "Strata's Instrument level draws meshes, lights and shadows for the controls while the original React controls still handle input. A character attribute changes the proportions, finishes and springs without changing the markup. The document element is above the panels' root, so refresh the GPU helper after the change.",
    code: `document.documentElement.setAttribute("data-strata-character", "studio");
strata.current?.refresh(); // strata = useStrataGpu(controller)
// Remove the scope when leaving the instrument.
document.documentElement.removeAttribute("data-strata-character");
strata.current?.refresh();`,
    language: "ts",
    source: "instrument.tsx",
    guide: ["Strata design language", "strata/design-language"],
  },
  transitions: {
    try: "Type in the card, pick Burn, Iris or Genie, then choose Play out and back. The card stops taking input during the shader effect, but the separate control panel stays usable.",
    how: "Pass the same effect descriptor to Presence for enter and exit. Keep the card's editable state above Presence so unmounting the card does not discard it. In ordinary DOM or with reduced motion, the card leaves and returns without the shader.",
    code: `const motion = { effect: burnTransition, duration: 900 };
return <Presence id={CARD} present={present} enter={motion} exit={motion}>
  {cardControls}
</Presence>;`,
    source: "effect-transitions.tsx",
    guide: ["Built-in transition effects", "guide/effects"],
  },
  glass: {
    try: "Drag a title bar across the sun. Write a note and move its window with the arrow keys on its title bar. Change the sky and compare the edges of the windows in GPU and DOM modes.",
    how: "Give each window its own Surface. Use the same coordinates for the native layer transform and the rounded rectangles in a displacement shader on the wallpaper. Light the result with a colour effect. The shader never samples the inputs.",
    code: `<Surface id="notes" transform={{ x, y }} layout={{ width, height }}>
  <textarea aria-label="Field note" value={note} onChange={event => setNote(event.target.value)} />
</Surface>`,
    source: "glass.tsx",
    guide: ["Decorative layer effects", "guide/effects"],
  },
  photo: {
    try: "Try 36 looks in six families. Choose Dawn under Light or swap the colour channels with Prism’s Orbit. Compare with the original, or open a local JPEG, PNG or WebP and save an edited PNG. Nothing is uploaded.",
    how: "Keep the photo in a decorative layer and the React controls in another. Define the filters once, then change the look and sliders without writing WGSL. The same matrices drive the thumbnails, DOM fallback and PNG export.",
    code: `import { defineColorFilters, duotone, saturation } from "@underglass/core/filters";

const grade = defineColorFilters([
  duotone([4, 16, 84], [61, 255, 240]),
  saturation(0),
]);
scene.setChain([grade.effect(0, { strength: 0.8 })]);`,
    language: "ts",
    source: "photo.tsx",
    guide: ["Colour filters without WGSL", "guide/effects#colour-filters-without-wgsl"],
  },
} satisfies Record<ExampleId, {
  try: string; how: string; code: string; language?: string; source: string; guide: readonly [name: string, route: string];
}>;

export const support = "The live demo needs JavaScript. Native GPU mode uses WebGPU and HTML-in-Canvas in Chrome or Edge 157 or later; without GPU support, the original controls run in ordinary DOM.";
export const polyfill = {
  name: "@underglass/html-in-canvas-polyfill",
  href: `${site.docs}/guide/polyfill`,
  options: "is optional on browsers with WebGPU and Element.moveBefore; it has capture and performance limitations.",
};

export function tutorialOf(id: ExampleId, base: string) {
  const entry = tutorials[id];
  return {
    ...entry,
    title: exampleTitle(id),
    summary: exampleOf(id).summary,
    language: "language" in entry ? entry.language : "tsx",
    preview: {
      src: thumbnail(id, base), ...thumbnailSize,
      alt: `${exampleOf(id).title} live demo preview`,
    },
    links: [
      { name: entry.guide[0], href: `${site.docs}/${entry.guide[1]}` },
      { name: "Example source on GitHub", href: `${site.repository}/blob/main/examples/showcase/src/${entry.source}` },
    ],
  };
}

export function tutorialMarkdown(id: ExampleId) {
  const tutorial = tutorialOf(id, `${site.origin}/`);
  return [
    `# ${tutorial.title}`, "", tutorial.summary, "",
    `[Open the live demo](${site.origin}/${examplePath(id)})`, "",
    `![${tutorial.preview.alt}](${tutorial.preview.src})`, "",
    "## What to try", "", tutorial.try, "",
    "## How it works", "", tutorial.how, "",
    `\`\`\`${tutorial.language}`, tutorial.code, "```", "",
    "## Browser support and fallback", "", support, "",
    `[\`${polyfill.name}\`](${polyfill.href}) ${polyfill.options}`, "",
    "## Learn more", "",
    ...tutorial.links.map(({ name, href }) => `- [${name}](${href})`), "",
  ].join("\n");
}
