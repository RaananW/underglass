/**
 * `@underglass/ui/gpu`: Strata over Underglass. `attachStrataGpu` enrolls each Strata panel that is a direct child of
 * the Underglass root as a GPU layer and gives it core's built-in `relief` material, with a scene in the Strata
 * Rendering Model's format built from the panel's `data-strata-face` markers and its resolved tokens. At the Objects
 * level (`data-strata-level="objects"` on a component, a panel or a scope, or the `level` option) the components
 * become objects (keys, wells, bezels, knobs) and the panel takes core's `objects` material instead. While GPU
 * presents, the panels switch to `data-strata-mode="face"`, so CSS paints flat faces and the GPU paints the relief;
 * whenever GPU is off, the CSS relief is back.
 *
 * At the Scene level (`level: "scene"`, or `data-strata-level="scene"` on the root or a scope around it) the helper adds
 * decorative layers of its own: a lit backdrop behind the panels and, while `burst()` runs, a particle layer in front;
 * panels entering settle with a damped spring. An environment map (`environment: url`) lights every object.
 *
 * The root becomes a stage (`data-strata-stage`): Dialog and Drawer panels rendered into it are presented as panels
 * of their own while they are open, over a scrim the GPU fades, and are let go before they hide.
 *
 * Panel motion (`strataEnter`, `strataLeave` from `@underglass/ui/dom`) moves a presented panel on the GPU: core's
 * `transition` carries it through depth (scale, tilt and opacity, as the CSS motion does) while its scene height
 * travels from the modal level, so its shadow grows and settles with it.
 *
 * A Knob's skirt and cap are raised faces (slabs at the Objects level, the cap on the skirt) in the `knob` material,
 * with its input's hover and disabled state; its turning pointer is captured content on the cap.
 *
 * A Lamp's or StatusLight's lens is an emitter at every level (`gpu/lamp-forms.ts`, `gpu/instrument-lamp.ts`; design language
 * section 3): a panel with any lens takes a version 4 scene with its `emitters` (the lens's colour, strength and reach from
 * `--strata-lit` and the `emitter.*` tokens, read each frame, so a blink or a toggle is a uniform update), the `protected`
 * rects of its text and a `feather`, so core's face pool lights the page around the lens within the contrast guard.
 *
 * A Pad's rim of light is an emitter at every level (`gpu/pad-keypad.ts`, `gpu/pad-forms.ts`, `gpu/instrument-pad.ts`; design language section 3, `emitter.pad.*`),
 * lit by the `--strata-lit` the stylesheet gives it while held or latched, its whole cap among the protected rects; its cap travels on the CSS throw
 * (`--strata-push-t`). A Keypad has no light: Relief and Objects draw its caps and its plinth as raised faces or keys and a slab, and the Instrument level a
 * polished plinth object and a body with a captured cap per key.
 *
 * The indicator forms' lenses (a Rating's lamps, a Badge's LED, a ProgressBar's segments, a Spinner's ring; `gpu/indicator-forms.ts`) are the same lenses, one
 * emitter each, lit by the `--strata-lit` the stylesheet gives them (a hover preview, a value, a chase), drawn at every level as a Meter's segments are.
 *
 * A Meter's or Gauge's segments are the same LED lenses (`gpu/meter-forms.ts`, `gpu/instrument-meter.ts`; design language section 6): one
 * emitter each, in the colour of its zone, lit from the native meter's value (or the live value `driveStrataMeter` gave it) and its held
 * peak, so a value change is a uniform update at every level. A needle meter's and a gauge's window and bezel are Relief and Objects
 * primitives (fitted so their shadows stay in the native meter's box) with the needle as captured content; at the Instrument level the
 * needle is a part turned by its spring (`spring.meter`, `spring.gauge`), over a glass window that keeps the printed scale exact.
 *
 * A Display (`gpu/display-forms.ts`, `gpu/instrument-display.ts`; design language section 6) is a bezel and a window under its native
 * input or output, which covers all of it: a groove and a flat face at Relief, a slab and a flat face at Objects, and at the Instrument
 * level a polished bezel and a glass pane over the printed text. Its backlight is a few emitters along the window, lit by `--strata-lit`
 * (read each frame, so a toggle is a uniform write); the text's own box (the content box of an input, the text runs of an output) is a
 * protected rect, so the window's glass leaves the text exact and the backlight stays within the contrast guard over it.
 *
 * A Card's, Panel's or Dialog's plate and a tray (a Card's or Panel's recessed well, a Drawer) are a rim and a wall of parts at the
 * Instrument level (`gpu/instrument-plate.ts`, design language section 6): a mesh swept along the element's rounded outline inside its
 * box, rising out of the chassis with a Dialog's or Drawer's motion (`rise`, a uniform update), and at the other levels the
 * element's material (`material.roles.plate`, satin without a character) and its well.
 *
 * At the Instrument level (`instrument`, between `objects` and `scene` on the ladder, set like the others) a panel with
 * any element at that level takes core's `instrument` material and a version 4 scene (`gpu/instrument.ts`): its knobs
 * become the premium knob's parts, whose pointer turns on a spring as their value changes (uniform updates, no
 * recapture), its faders the premium fader's carriage (`gpu/instrument-fader.ts`), sliding its slot on `spring.fader`
 * while the slot stays a groove and the scale printed on the face, its Switch forms their moving parts and bezels
 * (`gpu/instrument-switch.ts`), posed by the CSS throw, its rotary selectors the knob's parts turned to the selected option
 * on `spring.detent`, its push buttons (`gpu/instrument-push.ts`) a polished bezel, a glass ring that is an emitter and a captured
 * cap on the CSS throw, and its other buttons keys with captured caps; every other component stays a Relief primitive on the face.
 * The Scene level still draws its panels at the Objects level, so the adjust policy steps a Scene page over
 * `instrument`.
 *
 * Material cap (issue #173): core draws an Instrument layer with at most 16 materials (`INSTRUMENT_MATERIALS`); a scene naming more is valid
 * but its layer is drawn at Relief, reported in core's `state().instrument.layers[]` (`status` stepped-down, `reason` budget, `materials`).
 * The helper keeps its own scenes under the cap with two rules, now named and reported: a key body of the button's own colour is added
 * while the scene holds fewer than `INSTRUMENT_KEY_BODY_MATERIALS` (14) materials, a push button's parts while it holds fewer than
 * `INSTRUMENT_PUSH_MATERIALS` (12) (they need up to four more); past a rule the button is a Relief key. When a rule or the cap itself
 * triggers, `StrataGpu.diagnostics(panel)` says so (the count, the cap, the ids of the keys drawn at Relief) and the helper warns once
 * per panel with `console.warn`. Every key-like object must register its body so the cap conversion can trim it: a loop that makes keys takes the
 * registry (`createKeyRegistry`, `gpu/instrument-keys.ts`) and calls `registerKeyBody` and `keyAtRelief` (see that file's header).
 * A Select's `selector` form is the RotarySelector's object over the Select's own select, and its `display` form a Display over it (the select's
 * text is the window's) between two push buttons, so both are drawn by the paths above. A rail Tabs (`gpu/tabs-forms.ts`, `gpu/instrument-tabs.ts`;
 * anatomy page `tabs.md`, section 11) is a plinth (the tablist), a key on it for each tab's cap and an LED lens above it that is an emitter, lit while
 * its tab is selected: a raised face, a key and a ring or dome at Relief and Objects, and at the Instrument level one polished plinth part and, per
 * tab, a body with a captured cap travelling on the CSS throw and a glass LED.
 *
 * A JogWheel's wheel and a PatchPoint's jack are drawn at every level (`gpu/wave3.ts`; design language section 6): the wheel a disc in a recess with a
 * finger dimple, the jack a washer with a hole and, while it is connected, a plug and a cable stub. At the Instrument level the wheel is a
 * turned cap in a bearing collar whose dimple turns on its accumulated angle (`--strata-jog-angle`, on the knob's spring), and the jack a
 * washer and barrel whose plug rises out of the hole on `spring.patch`; both are uniform updates, so a turning frame or a rising frame recaptures nothing (core captures each native `input` event, as for a Knob).
 *
 * A panel is read (its boxes, its computed styles, its text) only when something happened to it: a pointer or key event,
 * an `input`, a DOM change, a transition or a light's animation in it, a spring of its own, a move against the stage or a
 * form control a script set. A press, a release, a `change`, a move of the focus, a resize and the poll read every panel.
 *
 * Everything the scene needs comes from the page as the CSS presentation sees it: geometry from layout (followed through
 * CSS transitions frame by frame), states from
 * `:hover`, `:active`, `:focus-visible` and `:disabled`, and token values from each element's resolved `--strata-*`
 * custom properties, so depth, themes and scopes apply exactly as they do in CSS. The helper never imports
 * `@underglass/core`: it takes the controller as a value and speaks the scene format.
 */
import type { StrataScene } from "../tokens/scene.ts";
import { panelMotion, type PanelMover } from "../dom/motion.ts";
import { strataStage, type StagePresenter } from "../dom/stage.ts";
import type { EnvironmentMap, StageScene } from "../tokens/stage.ts";
import type { PeakState } from "../shared/meter.ts";
import type { LampEmitter } from "../shared/lamp.ts";
import { decodeHdr, environmentFrom, spring, type BurstOptions } from "./scene.ts";
import type { KnobSpring } from "./instrument.ts";
import { INSTRUMENT_KEY_BODY_MATERIALS, INSTRUMENT_PUSH_MATERIALS, type StrataGpuDiagnostics } from "./instrument-keys.ts";
import { createAdjustMeter } from "./adjust-meter.ts";
import { createScrims } from "./scrims.ts";
import { createStageLayers } from "./stage-layers.ts";
import { createRectCache, drawerEdge, milliseconds, reader } from "./read.ts";
import { registerTokens } from "./register-tokens.ts";
import { extractScene } from "./scene-extract.ts";
import { isInstrumentScene, lower, strataLevel, type StrataInstrumentScene, type StrataLevel, type StrataLightScene,
  type StrataSceneOptions } from "./scene-model.ts";

export type { CustomPartInput, CustomPartSource, InstrumentMeshProfile, InstrumentObject, InstrumentPart, InstrumentProfile, InstrumentRecipe, KnobSpring } from "./instrument.ts";
export { customPart } from "./instrument.ts";
export { INSTRUMENT_KEY_BODY_MATERIALS, INSTRUMENT_PUSH_MATERIALS, STRATA_INSTRUMENT_MATERIAL_CAP, createKeyRegistry } from "./instrument-keys.ts";
export type { KeyBody, KeyRegistry, StrataGpuDiagnostics } from "./instrument-keys.ts";
export { decodeHdr, environmentFrom, launch, advance, spring } from "./scene.ts";
export type { BurstOptions, Confetto, HdrImage } from "./scene.ts";
export { strataScene } from "./scene-extract.ts";
export { isInstrumentScene, strataLevel, strataLevels } from "./scene-model.ts";
export type { StrataInstrumentScene, StrataLevel, StrataLightScene, StrataSceneOptions } from "./scene-model.ts";

/** What the helper needs from an Underglass controller (`CanvasController` from `@underglass/core`). */
export interface StrataGpuController {
  readonly container: HTMLElement;
  enroll(element: HTMLElement, options: { id: string; origin?: "center"; decorative?: boolean }): () => void;
  setMaterial(id: string, descriptor: StrataSceneMaterial | StrataStageMaterial): {
    update(scene: StrataScene | StrataLightScene | StrataInstrumentScene | StageScene): void; cancel(): void;
    /** Core's per-frame path for the lights alone (uniform writes only); absent in a controller that has none. */
    setEmitters?(emitters: LampEmitter[]): void;
  };
  transition(id: string, motion: StrataPanelMotion): { finished: Promise<{ status: string; reason: string }>; cancel(): void };
  state(): { mode: string };
}
/** A panel motion as core's typed motion: numeric keyframes and timing. */
export interface StrataPanelMotion {
  keyframes: { offset: number; opacity?: number; scaleX?: number; scaleY?: number; tiltX?: number; perspective?: number; x?: number; y?: number }[];
  timing: { duration: number; easing: string };
}
/**
 * The material descriptor the helper hands to `setMaterial`: `relief` for a version 1 scene, `objects` for version 2
 * and 3, `instrument` for version 4 of kind `instrument`; a version 4 scene of kind `relief` (a scene with lights) goes to
 * `relief`, or to `objects` when it has a camera.
 */
export type StrataSceneMaterial = StrataMaterialBase & ({ kind: "relief" | "objects"; scene: StrataScene | StrataLightScene } | { kind: "instrument"; scene: StrataInstrumentScene });
/** What every material descriptor of the helper's has in common. */
export interface StrataMaterialBase {
  bounds: "layer";
  interaction: "material";
  media: "identity";
  fallback: "static";
}
/** The material descriptor of the Scene level's decorative layers: a stage scene (rendering model 2C). */
export interface StrataStageMaterial extends StrataMaterialBase {
  kind: "stage";
  scene: StageScene;
}
export interface StrataGpuOptions {
  /** Which direct root children are Strata panels (default `.ug-panel`). */
  panels?: string;
  /**
   * How often every panel's scene is built again whatever happened, in ms (default 500): it finds whether GPU is
   * presenting, and any change nothing reports to the helper (a theme set above the root, a stylesheet, text, a scroll
   * inside a panel). Between polls a scene is built only for the panel something happened to. Call `refresh()` from
   * `onStatusChange` too.
   */
  poll?: number;
  /**
   * The application's presentation level (design language section 16), where no component, panel or scope sets
   * `data-strata-level`: `relief` by default. `objects` presents components as objects.
   */
  level?: StrataLevel;
  /**
   * The adjust policy (design language section 16), off by default. When the 95th percentile of frame intervals stays
   * over `frameBudgetMs` for `stepDownAfterFrames` frames, the levels step down (Scene to Objects to Relief); after
   * `stepUpAfterFrames` frames back under 80% of the budget, they step up again, never above what the page sets. Every
   * step is reported through `onAdjust` and a `strata-adjust` event on the root. GPU stays on.
   */
  adjust?: StrataAdjustPolicy;
  /** At the Instrument level, glBs for named parts of the built-in components (see `StrataSceneOptions.parts`). */
  parts?: StrataSceneOptions["parts"];
  /** Called with every step of the adjust policy. */
  onAdjust?(event: StrataAdjustEvent): void;
  /** The Scene level's backdrop: its light pool and vignette (0–1; 0.5 and 0.35 by default) and an optional tint. */
  backdrop?: { pool?: number; vignette?: number; tint?: string; tintStrength?: number };
  /**
   * An equirectangular Radiance `.hdr` image for objects to reflect instead of the studio (rendering model 2C.4),
   * loaded once. Until it has loaded (or if it fails), the studio lights them.
   */
  environment?: string;
}
/** The adjust policy's settings. The defaults are provisional, until measured on a low-end GPU. */
export interface StrataAdjustPolicy {
  enabled: boolean;
  /** Default 25 ms (40 frames per second). */
  frameBudgetMs?: number;
  /** Default 120 frames over budget. */
  stepDownAfterFrames?: number;
  /** Default 600 frames back under budget. */
  stepUpAfterFrames?: number;
  /** Frames the 95th percentile is taken over; default 60. */
  window?: number;
}
/** One step of the adjust policy: the highest level presented before and after, and the measurement that caused it. */
export interface StrataAdjustEvent {
  from: StrataLevel;
  to: StrataLevel;
  /** The 95th percentile of the last frame intervals, in ms. */
  p95: number;
  frameBudgetMs: number;
}
export interface StrataGpu {
  /** Rebuilds every panel's scene now (for example from the runtime's `onStatusChange`). */
  refresh(): void;
  /** What the helper reports of a panel's Instrument scene: its material count against core's cap and the keys drawn at Relief; undefined for other panels. */
  diagnostics(panel: HTMLElement): StrataGpuDiagnostics | undefined;
  /** The scene last given to a panel, for inspection and tests. */
  scene(panel: HTMLElement): StrataScene | StrataLightScene | StrataInstrumentScene | undefined;
  /** Releases every panel: cancels materials, leaves face mode and releases the enrollments. */
  detach(): void;
  /** The highest level the adjust policy currently allows (`scene` when it allows everything, or when it is off). */
  cap(): StrataLevel;
  /**
   * At the Scene level, bursts confetti from an element's centre (or a stage point) over the UI, and resolves when the
   * last particle has gone. Under reduced motion, or below the Scene level, it resolves at once and draws nothing.
   */
  burst(origin: Element | [number, number], options?: BurstOptions): Promise<void>;
}

/** The helper attached to each stage root, for `strataBurst`. */
const attachedTo = new WeakMap<Element, StrataGpu>();
/** Bursts confetti from `element` on the Strata GPU stage it is presented on (see `StrataGpu.burst`). */
export function strataBurst(element: Element, options?: BurstOptions): Promise<void> {
  const stage = element.closest("[data-strata-stage]");
  const strata = stage && attachedTo.get(stage);
  return strata ? strata.burst(element, options) : Promise.resolve();
}

function materialKind(scene: StrataScene | StrataLightScene | StrataInstrumentScene): "relief" | "objects" | "instrument" {
  if (isInstrumentScene(scene)) return "instrument";
  return scene.version === 1 || (scene.version === 4 && !scene.camera) ? "relief" : "objects";
}

type Movable = HTMLElement & { [panelMotion]?: PanelMover };

/**
 * A JogWheel's input carries core's `data-underglass-gpu-value` (api.md, "Input events and captures") exactly while the GPU draws the dimple: its
 * thumb is never painted, so an `input` changes no pixel. Set and removed with the dimple's dome, so the mark is gone before the next `input` once the
 * dimple is CSS-painted again (a step-down, `releasePanel`, `detach`). The literal must match core's `GPU_VALUE_ATTRIBUTE` (`ui` does not import core).
 */
function markValue(element: Element, on: boolean) {
  if (!element.matches(".ug-jog-wheel__dimple")) return;
  const input = element.closest(".ug-jog-wheel")?.querySelector(".ug-jog-wheel__input");
  if (!input) return;
  if (on) input.setAttribute("data-underglass-gpu-value", ""); else input.removeAttribute("data-underglass-gpu-value");
}

/** A CSS `cubic-bezier()` timing function (or `linear`), as progress over time, for the scene height during motion. */
function bezier(value: string): (t: number) => number {
  const match = value.match(/cubic-bezier\(([^)]+)\)/);
  const [x1, y1, x2, y2] = match ? match[1]!.split(",").map(Number) as [number, number, number, number] : [0, 0, 1, 1];
  const at = (t: number, a: number, b: number) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t * t * b + t ** 3;
  return x => {
    // The ends are exact, so a motion that has finished leaves its panel exactly at its own height.
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // x(t) is monotonic for x1, x2 in [0, 1]: bisect for t, then read y.
    let low = 0, high = 1;
    for (let step = 0; step < 24; step++) { const mid = (low + high) / 2; if (at(mid, x1, x2) < x) low = mid; else high = mid; }
    return at((low + high) / 2, y1, y2);
  };
}

/**
 * How often `attachStrataGpu` builds every panel's scene whatever happened, in ms (`StrataGpuOptions.poll` overrides it). The poll is for what no
 * listener or observer here sees: the MutationObserver watches the root's subtree and only the attributes in `SCENE_ATTRIBUTES`, so a theme or
 * level set on an element above the root, a stylesheet change, text edited in place (no `characterData`), a scroll inside a panel and a change of
 * the controller's mode (GPU presenting or not, which has no DOM signal; `refresh()` from `onStatusChange` is the quick path) reach a scene only
 * when the poll comes round. (Its first form, in 8de90c3, polled only whether GPU was presenting; cb51ac8 made it rebuild every panel.)
 */
const POLL_MS = 500;
/**
 * The attributes whose change in the root's subtree can change a panel's scene: states (disabled, checked, aria-*, hidden, open, value and the meter
 * range), class and style, and the `data-strata-*` markers the scene reads. The MutationObserver is filtered to them, so other attribute writes
 * (a `data-*` of the application's, say) do not wake a frame. An attribute missing here is found by the poll, up to `POLL_MS` later.
 */
const SCENE_ATTRIBUTES: readonly string[] = ["class", "style", "disabled", "checked", "aria-checked", "aria-current", "aria-disabled", "aria-pressed",
  "data-strata-lit", "data-strata-blink", "data-strata-colour", "aria-selected", "data-strata-closing", "data-strata-face", "data-strata-material",
  "data-strata-elevation", "data-strata-level", "data-strata-depth", "data-strata-theme", "data-strata-character", "data-strata-scope",
  "data-strata-preview", "hidden", "open", "value", "min", "max", "low", "high", "optimum", "data-strata-backlight"];

export function attachStrataGpu(controller: StrataGpuController, options: StrataGpuOptions = {}): StrataGpu {
  registerTokens();
  const selector = options.panels ?? ".ug-panel";
  const root = controller.container;
  // Validate the selector before installing observers, timers or stage hooks.
  root.matches(selector);
  // Under forced colours everything is flat (design language section 4): the CSS presentation stays.
  const forced = matchMedia("(forced-colors: active)");
  type Motion = { start: number; duration: number; ease: (t: number) => number; from: number; to: number; kind: "enter" | "leave"; restZoom: number };
  const panels = new Map<HTMLElement, { id: string; release: () => void; handle?: ReturnType<StrataGpuController["setMaterial"]>; kind?: StrataSceneMaterial["kind"];
    scene?: string; structure?: string; motion?: Motion; domes: Set<Element>; report?: StrataGpuDiagnostics; warned?: Set<string>;
    /** Something that can change the panel's scene happened to it since the scene was built (`touch`). */
    stale: boolean;
    /** A spring or a held peak of the panel was still moving when its scene was built: it needs another next frame. */
    moving: boolean;
    /** A CSS transition or a light's animation ran in the panel in the last frame: the next frame builds its scene once more, at rest. */
    animated?: boolean;
    /** What a panel nothing happened to is checked against before its scene is kept (`seen`). */
    seen?: string }>();
  // Which scenes a frame builds. Reading a panel (its boxes, its computed styles, its text) is most of what a frame of
  // the helper costs, so a frame reads only the panels something happened to: a pointer or key event, an `input`, a DOM
  // change, a CSS transition or a blink in it, a spring of its own. Anything that cannot be traced to one panel (the
  // root's own attributes, a resize, a click, the poll, the level cap) makes every panel stale, as it always did.
  let everything = true;
  /** Each blinking lens's computed style and the `--strata-lit` it last had (`blinked`). */
  const lit = new WeakMap<Element, { style: CSSStyleDeclaration; value: string }>();
  /** Whether a blinking lens's light is another than in the frame before: a blink steps, so most frames it is not. */
  const blinked = (element: Element) => {
    let last = lit.get(element);
    if (!last) lit.set(element, last = { style: getComputedStyle(element), value: "" });
    const value = last.style.getPropertyValue("--strata-lit");
    if (value === last.value) return false;
    last.value = value;
    return true;
  };
  /** The enrolled panel `node` is in, or undefined: the root itself, another child of it, or a node outside it. */
  const panelOf = (node: unknown) => {
    let element = node instanceof Element ? node : node instanceof Node ? node.parentElement : null;
    while (element && element.parentElement !== root) element = element.parentElement;
    return element ? panels.get(element as HTMLElement) : undefined;
  };
  /** Marks the panel `node` is in as stale, or every panel where it is in none. */
  const touch = (node: unknown) => { const entry = panelOf(node); if (entry) entry.stale = true; else everything = true; };
  /**
   * What a panel that nothing happened to could still have changed by: its box against the stage's (another panel grew
   * and moved it; the camera is centred on the stage) and the state of its form controls, which a script can set with no
   * event and no attribute (`checked`, `value`). Cheap next to a scene: no computed style, and a layout the frame needs anyway.
   */
  const seen = (element: HTMLElement, stage: DOMRect, box = element.getBoundingClientRect()) => {
    let key = `${box.left - stage.left},${box.top - stage.top},${box.width},${box.height},${stage.width},${stage.height},${element.offsetWidth},${element.offsetHeight}`;
    for (const control of element.querySelectorAll<HTMLInputElement>("input, select, textarea")) key += `|${control.checked ? 1 : 0}${control.indeterminate ? 1 : 0}${control.value}`;
    return key;
  };
  /** Shows the CSS paint of the elements a panel no longer draws as domes, and hides it on those it now does. */
  const markDomes = (entry: { domes: Set<Element> }, domes: Set<Element>) => {
    for (const element of entry.domes) if (!domes.has(element)) { element.removeAttribute("data-strata-dome"); markValue(element, false); }
    for (const element of domes) if (!element.hasAttribute("data-strata-dome")) { element.setAttribute("data-strata-dome", ""); markValue(element, true); }
    entry.domes = domes;
  };
  let serial = 0, frame = 0, detached = false;
  // Instrument knobs' springs, kept between scenes; the knobs still moving ask for another frame.
  const springs = new WeakMap<Element, KnobSpring>(), moving = new Set<Element>(), peaks = new WeakMap<Element, PeakState>();
  const schedule = () => { if (!frame && !detached) frame = requestAnimationFrame(sync); };
  /** Asks for a frame that builds every panel's scene. */
  const scheduleAll = () => { everything = true; schedule(); };
  // A resize moves the panels after the one that grew, and the stage's size is every camera's.
  const resize = new ResizeObserver(scheduleAll);
  // The adjust policy: a cap on levels, moved by frame intervals measured here (no core dependency).
  const adjust = createAdjustMeter({ controller, root, options, panels: () => panels.keys(), onStep: scheduleAll });
  const presenting = () => controller.state().mode === "gpu" && !forced.matches;
  // A layer must never be hidden while presented (it would have no size), so only shown children are taken on.
  const shown = (element: Element): element is HTMLElement => element instanceof HTMLElement && !element.hidden && element.checkVisibility();
  // Scrims under open dialogs: plain layers (no material) that the GPU fades in and out.
  const scrims = createScrims({ controller, root, nextId: () => ++serial, shown });

  /** Enrolls a shown panel now. Face mode comes first, so the panel never carries its CSS relief as a GPU layer. */
  function enrollPanel(element: HTMLElement, gpu: boolean) {
    const id = element.id || `strata-panel-${++serial}`;
    try {
      if (gpu) element.setAttribute("data-strata-mode", "face");
      // Centred, so depth and tilt move the panel about its middle as the CSS motion does.
      const release = controller.enroll(element, { id, origin: "center" });
      panels.set(element, { id, release, domes: new Set(), stale: true, moving: false });
      (element as Movable)[panelMotion] = mover(element);
      resize.observe(element);
    } catch (error) {
      element.removeAttribute("data-strata-mode");
      console.warn(`Strata GPU: ${id} was not enrolled: ${String(error)}`);
    }
  }
  /** Lets a panel go now: its material, its enrollment, face mode and its mover. */
  function releasePanel(element: HTMLElement) {
    const entry = panels.get(element);
    if (!entry) return;
    entry.handle?.cancel(); entry.release(); resize.unobserve(element); element.removeAttribute("data-strata-mode"); element.removeAttribute("data-strata-instrument"); panels.delete(element);
    delete (element as Movable)[panelMotion];
    markDomes(entry, new Set());
  }
  // The stage hook (`@underglass/ui/dom`'s `stageOf`): dialogs hand their panel and scrim over as they show, and take
  // them back before they hide, in the same task.
  const presenter: StagePresenter = {
    present: element => {
      if (detached || element.parentElement !== root || !shown(element)) return;
      const gpu = presenting();
      if (element.matches(".ug-scrim")) { if (gpu && !scrims.has(element)) scrims.enroll(element); return; }
      if (!element.matches(selector) || panels.has(element)) return;
      enrollPanel(element, gpu);
      const entry = panels.get(element);
      if (entry && gpu) update(element, entry);
    },
    withdraw: element => { releasePanel(element); scrims.release(element); },
  };
  root.setAttribute("data-strata-stage", "");
  (root as HTMLElement & { [strataStage]?: StagePresenter })[strataStage] = presenter;

  /** Whether the last frame found GPU presenting: a change of it changes every panel. */
  let presented: boolean | undefined;
  function sync() {
    frame = 0;
    if (detached) return;
    const gpu = presenting();
    if (gpu !== presented) { presented = gpu; everything = true; }
    // A CSS transition (a knob sliding, a face settling) moves geometry with no event per frame: its panel's scene
    // follows it until it ends, and is built once more in the frame after. Endless CSS animations (the spinner) stay in
    // the captured content and need no new scene. A StatusLight's blink and a chase (a Spinner ring, an indeterminate
    // bar) are CSS animations of `--strata-lit`, which the scene reads: a chase needs a scene each frame, a blink (which
    // steps) in the frames its light changes.
    let again = false;
    for (const entry of panels.values()) if (entry.animated) { entry.stale = true; entry.animated = false; }
    if (gpu) for (const animation of root.getAnimations({ subtree: true })) {
      if (animation.playState !== "running") continue;
      const light = animation instanceof CSSAnimation && /^ug-(blink|chase)/.test(animation.animationName) ? animation.animationName : undefined;
      if (!light && !(animation instanceof CSSTransition)) continue;
      again = true;
      const effect = animation.effect as KeyframeEffect | null, target = effect?.target;
      if (light === "ug-blink" && target && !effect?.pseudoElement && !blinked(target)) continue;
      const entry = panelOf(target);
      if (entry) entry.stale = entry.animated = true; else everything = true;
    }
    const all = everything;
    everything = false;
    const stageElement = stageBox();
    let stage: DOMRect | undefined;
    const readStage = () => (stage ??= stageElement.getBoundingClientRect());
    for (const element of root.children) {
      if (!shown(element)) continue;
      if (gpu && element.matches(".ug-scrim") && !scrims.has(element)) scrims.enroll(element);
      if (!element.matches(selector) || panels.has(element)) continue;
      enrollPanel(element, gpu);
    }
    scrims.sync(gpu);
    for (const [element, entry] of panels) {
      if (element.parentElement !== root) { releasePanel(element); continue; }
      if (!gpu) {
        // GPU is off: the CSS relief presents, and no material is kept.
        if (element.getAttribute("data-strata-mode") === "face") element.removeAttribute("data-strata-mode");
        element.removeAttribute("data-strata-instrument");
        entry.handle?.cancel(); entry.handle = undefined; entry.scene = undefined;
        markDomes(entry, new Set());
        continue;
      }
      // A panel nothing happened to keeps its scene, once its place and its controls are found as they were (`seen`).
      if (all || entry.stale || entry.moving || entry.motion || entry.scene === undefined) {
        update(element, entry, stageElement, readStage());
      } else {
        const stageRect = readStage();
        const panelBox = element.getBoundingClientRect();
        const nextSeen = seen(element, stageRect, panelBox);
        if (entry.seen !== nextSeen) update(element, entry, stageElement, stageRect, panelBox, nextSeen);
        else if (element.getAttribute("data-strata-mode") !== "face") element.setAttribute("data-strata-mode", "face");
      }
    }
    // The Scene level: its backdrop while it applies (and its particles, which end with it).
    if (sceneLevel(gpu)) layers.presentBackdrop(); else { layers.withdrawBackdrop(); layers.endParticles(); }
    if (!gpu) return;
    // Another frame while anything of a panel is on its way: a transition or a light (above), a panel motion, a spring.
    if (!again) for (const entry of panels.values()) if (entry.motion || entry.moving) { again = true; break; }
    if (again) schedule();
  }

  // ---- The Scene level (Phase 5): decorative layers the helper owns, a backdrop first and particles last. ----
  /** The stage's box: the root's containing block (the canvas, or the ordinary host), which overlays fill. */
  const stageBox = () => root.parentElement ?? root;
  /** Whether the stage is at the Scene level now: presenting, and neither the page nor the adjust policy lowers it. */
  const sceneLevel = (gpu = presenting()) => gpu && lower(strataLevel(root, options.level), adjust.cap()) === "scene";
  const layers = createStageLayers({ controller, root, options, sceneLevel: () => sceneLevel(), detached: () => detached });
  // Environment light: an `.hdr` loaded once and downsampled for every object scene.
  let environment: EnvironmentMap | undefined;
  const environmentAbort = options.environment && typeof AbortController !== "undefined" ? new AbortController() : undefined;
  if (options.environment) {
    fetch(options.environment, environmentAbort ? { signal: environmentAbort.signal } : undefined)
      .then(response => (response.ok ? response.arrayBuffer() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then(buffer => { if (detached) return; environment = environmentFrom(decodeHdr(buffer)); scheduleAll(); })
      .catch(error => {
        if (detached || (error instanceof Error && error.name === "AbortError")) return;
        console.warn(`Strata GPU: the environment ${options.environment} did not load: ${String(error)}`);
      });
  }

  /** One `console.warn` per panel and cause: the scene is past core's material cap, or a button became a Relief key (issue #173). */
  function warnOnce(element: HTMLElement, entry: { id: string; report?: StrataGpuDiagnostics; warned?: Set<string> }) {
    const report = entry.report!, warned = entry.warned ??= new Set();
    // A panel that fits again may overflow again later: its warnings re-arm.
    if (report.materials.count <= report.materials.cap) warned.delete("cap");
    if (!report.keysAtRelief.length) warned.delete("keys");
    if (report.materials.count > report.materials.cap && !warned.has("cap")) {
      warned.add("cap");
      console.warn(`Strata GPU: panel ${element.id || entry.id} names ${report.materials.count} materials, above core's cap of ${report.materials.cap}; its Instrument layer is drawn at the Relief level (state().instrument).`);
    }
    if (report.keysAtRelief.length && !warned.has("keys")) {
      warned.add("keys");
      console.warn(`Strata GPU: panel ${element.id || entry.id} holds ${report.materials.count} materials, so ${report.keysAtRelief.length} button(s) (${report.keysAtRelief.slice(0, 4).join(", ")}) are Relief keys, not Instrument parts (key bodies stop at ${INSTRUMENT_KEY_BODY_MATERIALS} materials, push buttons at ${INSTRUMENT_PUSH_MATERIALS}).`);
    }
  }

  /** Brings a presented panel's scene and material up to date. */
  function update(
    element: HTMLElement,
    entry: NonNullable<ReturnType<typeof panels.get>>,
    stageElement: HTMLElement = stageBox(),
    stageRect: DOMRect = stageElement.getBoundingClientRect(),
    panelBox?: DOMRect,
    seenKey?: string,
  ) {
    // Face mode comes before the scene is read: CSS lays some parts out flat in it (a rocker's paddle), and the scene
    // takes their boxes as they are measured.
    if (element.getAttribute("data-strata-mode") !== "face") element.setAttribute("data-strata-mode", "face");
    // Anything that happens to the panel from here on is for the next scene.
    entry.stale = false;
    const motion = entry.motion;
    // A Dialog's plate and a Drawer's tray come out of the chassis with the motion's eased progress, and go back into it as it leaves.
    const progress = motion ? Math.min(1, Math.max(0, motion.ease(Math.min(1, (performance.now() - motion.start) / motion.duration)))) : 1;
    const build = () => {
      moving.clear();
      const domes = new Set<Element>();
      const rects = createRectCache(panelBox ? [[stageElement, stageRect], [element, panelBox]] : [[stageElement, stageRect]]);
      const extracted = extractScene(element, { level: options.level, cap: adjust.cap(), stage: stageElement, domes, environment, springs, moving, peaks,
        ...(options.parts ? { parts: options.parts } : {}),
        ...(motion ? {
          height: motion.from + (motion.to - motion.from) * motion.ease(Math.min(1, (performance.now() - motion.start) / motion.duration)),
          rise: motion.kind === "enter" ? progress : 1 - progress,
          restZoom: motion.restZoom,
        } : {}) }, rects);
      return { ...extracted, domes, rects };
    };
    const shownDomes = entry.domes, shownInstrument = element.hasAttribute("data-strata-instrument");
    let built = build();
    if (isInstrumentScene(built.scene) && !shownInstrument) {
      // The first scene at the Instrument level: CSS holds the parts' own motion only once the panel and its parts say
      // that the GPU draws them (a slide's block and flag lose their translation), so the boxes are read again with that in place.
      element.setAttribute("data-strata-instrument", "");
      markDomes(entry, built.domes);
      built = build();
    }
    const { scene, report, domes, rects } = built;
    entry.moving = moving.size > 0;
    entry.seen = seenKey ?? seen(element, stageRect, rects.rect(element));
    entry.report = report;
    if (entry.report) warnOnce(element, entry);
    const applyDomState = () => {
      markDomes(entry, domes);
      // A panel drawn with the instrument material says so, so the CSS can hold the motion of the parts it draws.
      element.toggleAttribute("data-strata-instrument", isInstrumentScene(scene));
    };
    const key = JSON.stringify(scene);
    if (entry.scene === key && entry.handle) {
      applyDomState();
      return;
    }
    const kind = materialKind(scene);
    // The lights apart from the rest: when only they moved (a lamp turned on, an LED blinked), core's uniform path is enough.
    const lights = "emitters" in scene ? scene.emitters : undefined;
    const structure = lights ? JSON.stringify({ ...scene, emitters: undefined }) : undefined;
    try {
      // A change of level changes the material's kind: the new material replaces the old one in one step.
      if (entry.handle && entry.kind === kind) {
        if (lights && structure === entry.structure && entry.handle.setEmitters) entry.handle.setEmitters(lights);
        else entry.handle.update(scene);
      } else {
        const base = { bounds: "layer", interaction: "material", media: "identity", fallback: "static" } as const;
        entry.handle = controller.setMaterial(entry.id, isInstrumentScene(scene) ? { kind: "instrument", scene, ...base } : { kind: kind as "relief" | "objects", scene, ...base });
      }
      entry.kind = kind;
      entry.scene = key;
      entry.structure = structure;
      applyDomState();
    } catch {
      // The runtime is between states (admitting or transitioning): try again on the next change or poll.
      // When no material is active yet, restore CSS relief/dome paint so the panel is never stranded blank.
      entry.scene = undefined;
      if (!entry.handle) {
        if (element.getAttribute("data-strata-mode") === "face") element.removeAttribute("data-strata-mode");
        element.removeAttribute("data-strata-instrument");
        markDomes(entry, new Set());
      } else {
        // The material of before still presents, so its marks stay too.
        element.toggleAttribute("data-strata-instrument", shownInstrument);
        markDomes(entry, shownDomes);
      }
    }
  }

  /**
   * A panel's GPU mover: from `elevation.modal` towards the panel's own level over `motion.slow`, as the CSS motion's
   * `perspective() translateZ() rotateX()` does: the depth becomes a scale of `D / (D − modal)` about the centre, with
   * the same tilt and fade. The panel's scene height travels the same way. It resolves when core's transition ends;
   * a motion core cannot start (GPU between states) ends at once, as reduced motion does.
   */
  function mover(element: HTMLElement): PanelMover {
    return async (motion, { tilt }) => {
      const entry = panels.get(element);
      if (!entry) return;
      const tokens = reader(element);
      const distance = tokens.number("camera.distance", 1600), modal = tokens.number("elevation.modal", 24);
      const own = tokens.number(`elevation.${element.getAttribute("data-strata-elevation") ?? "floating"}`, tokens.number("elevation.floating", 8));
      const duration = Math.max(1, milliseconds(tokens.raw("motion.slow")) || 320);
      const easing = tokens.raw("motion.easing.standard") || "cubic-bezier(0.2, 0, 0, 1)";
      const depth = distance / Math.max(distance - modal, 1);
      // A Drawer's tray slides out of its chassis edge (and back into it): the layer travels its own width or height, fading as it goes.
      const edge = element.matches(".ug-drawer") && element.getAttribute("data-strata-form") === "tray" ? drawerEdge(element) : undefined;
      const slide = edge === "left" ? { x: -element.offsetWidth } : edge === "right" ? { x: element.offsetWidth } : edge === "top" ? { y: -element.offsetHeight } : edge === "bottom" ? { y: element.offsetHeight } : undefined;
      const far = slide ? { opacity: 0, ...slide } : { opacity: 0, scaleX: depth, scaleY: depth, ...(tilt ? { tiltX: tilt, perspective: distance } : {}) };
      // At the Scene level a panel entering settles: a damped spring through depth and tilt, sampled into keyframes.
      const settles = !slide && motion === "enter" && sceneLevel() && lower(strataLevel(element, options.level), adjust.cap()) === "scene";
      const length = settles ? duration * 2 : duration;
      const settle = (t: number) => spring((t * length) / 1000);
      const keyframes = !settles ? (motion === "enter" ? [{ offset: 0, ...far }, { offset: 1 }] : [{ offset: 0 }, { offset: 1, ...far }])
        : Array.from({ length: 24 }, (_, index) => {
          const t = index / 23, x = index === 23 ? 1 : settle(t), scale = depth + (1 - depth) * x;
          return { offset: t, opacity: Math.min(1, t / 0.3), scaleX: scale, scaleY: scale, ...(tilt ? { tiltX: Math.max(-60, Math.min(60, tilt * (1 - x))), perspective: distance } : {}) };
        });
      // Every panel motion starts or ends at rest, so the zoom before it moves is the one it rests at (a motion that replaces another keeps that one's).
      const restZoom = entry.motion?.restZoom ?? (element.getBoundingClientRect().width / Math.max(element.offsetWidth, 1) || 1);
      let handle: ReturnType<StrataGpuController["transition"]>;
      try { handle = controller.transition(entry.id, { keyframes, timing: { duration: length, easing: settles ? "linear" : easing } }); }
      catch (error) { console.warn(`Strata GPU: ${entry.id} did not move: ${String(error)}`); return; }
      entry.motion = { start: performance.now(), duration: length, ease: settles ? settle : bezier(easing), from: motion === "enter" ? modal : own, to: motion === "enter" ? own : modal, kind: motion, restZoom };
      schedule();
      // The frame after the motion ends builds the panel's scene once more, at its own height.
      try { await handle.finished; } finally { entry.motion = undefined; entry.stale = true; schedule(); }
    };
  }
  const events = ["pointerover", "pointerout", "pointerdown", "pointerup", "focusin", "focusout", "keydown", "keyup", "input", "change", "transitionrun", "transitionend", "strata-meter-live"];
  // A JogWheel the GPU draws turns without a write to the DOM: its behaviour wakes the helper with this event instead.
  events.push("strata-jog-live");
  // What can come many times a second belongs to the panel it happens in: the pointer crossing its controls, a drag's
  // or a held key's `input`, a transition, a live meter or wheel. A press, a release, a `change` and a move of the
  // focus come once per action and may be answered anywhere on the page, so every panel is read again after one.
  const local = new Set(["pointerover", "pointerout", "keydown", "keyup", "input", "transitionrun", "transitionend", "strata-meter-live", "strata-jog-live"]);
  const happened = (event: Event) => { if (local.has(event.type)) touch(event.target); else everything = true; schedule(); };
  for (const type of events) root.addEventListener(type, happened, true);
  const mutation = new MutationObserver(records => { for (const record of records) touch(record.target); schedule(); });
  mutation.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: [...SCENE_ATTRIBUTES] });
  resize.observe(root);
  // The poll reads every panel (see `POLL_MS`).
  const poll = setInterval(scheduleAll, options.poll ?? POLL_MS);
  forced.addEventListener("change", scheduleAll);
  const detach = () => {
    if (detached) return;
    detached = true;
    environmentAbort?.abort();
    if (frame) cancelAnimationFrame(frame);
    adjust.dispose();
    for (const type of events) root.removeEventListener(type, happened, true);
    mutation.disconnect(); resize.disconnect(); clearInterval(poll); forced.removeEventListener("change", scheduleAll);
    for (const element of [...panels.keys()]) releasePanel(element);
    scrims.dispose();
    layers.dispose();
    root.removeAttribute("data-strata-stage");
    delete (root as HTMLElement & { [strataStage]?: StagePresenter })[strataStage];
    attachedTo.delete(root);
  };
  try {
    sync();
  } catch (error) {
    detach();
    throw error;
  }
  const handle: StrataGpu = {
    burst: layers.burst,
    refresh: () => { if (frame) cancelAnimationFrame(frame); frame = 0; everything = true; sync(); },
    scene: panel => { const key = panels.get(panel)?.scene; return key ? JSON.parse(key) as StrataScene | StrataInstrumentScene : undefined; },
    cap: adjust.cap,
    diagnostics: panel => { const report = panels.get(panel)?.report; return report ? { materials: { ...report.materials }, keysAtRelief: [...report.keysAtRelief] } : undefined; },
    detach,
  };
  attachedTo.set(root, handle);
  return handle;
}
