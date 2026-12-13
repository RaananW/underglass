/**
 * A panel's scene from its markup, layout, states and resolved tokens (`strataScene`): the faces loop for the Relief, Objects and Instrument
 * levels. At the Instrument level it hands what it found to `instrument-scene.ts`, which returns the scene and its diagnostics report.
 */
import { isSceneObject, type SceneEntry, type SceneFace, type SceneMaterial, type ScenePrimitive, type StrataScene } from "../tokens/scene.ts";
import { liveStrataMeter } from "../dom/meter.ts";
import { switchFormEntries } from "./switch-forms.ts";
import { pushFormEntries } from "./push-forms.ts";
import { pushEmitterDefaults, ringEmitter, type PushEmitterTokens } from "../shared/push-button.ts";
import { lampFormEntries } from "./lamp-forms.ts";
import type { LampKind } from "./instrument-lamp.ts";
import { emitterDefaults, lensEmitter, type EmitterTokens, type LampEmitter } from "../shared/lamp.ts";
import { claimPadKeypad, collectPads, padKeypadEntries } from "./pad-keypad.ts";
import { meterFormEntries } from "./meter-forms.ts";
import { advancePeak, meterFraction, peakDefaults, peakIndex, segmentEmitterDefaults, segmentsLit, segmentZones, meterZoneRoles } from "../shared/meter.ts";
import { DISABLED_LIGHT, INDICATOR_LENS, indicatorOf, roomAround } from "./indicator-forms.ts";
import { resetWave3, wave3Entries } from "./wave3.ts";
import { displayFormEntries } from "./display-forms.ts";
import { displayEmitterDefaults, displayEmitters, finishAllowed, type DisplayEmitterTokens } from "../shared/display.ts";
import { RAIL_LIST, RAIL_TAB, tabState } from "./tabs-forms.ts";
import type { StrataGpuDiagnostics } from "./instrument-keys.ts";
import { createRectCache, drawerEdge, hex, milliseconds, radiusOf, reader, reducedMotion, type RectCache } from "./read.ts";
import { presetMaterials, registerMaterial, registerTokens } from "./register-tokens.ts";
import { instrumentScene } from "./instrument-scene.ts";
import { lower, strataLevel, type DisplayInfo, type LampInfo, type MeterInfo, type PlateInfo, type PushInfo,
  type StrataInstrumentScene, type StrataLightScene, type StrataSceneOptions } from "./scene-model.ts";

const faces: readonly SceneFace[] = ["raised", "well", "groove", "knob", "mark", "ring", "flat"];
const interactive = "input, button, select, textarea, a[href], [tabindex]";
/** Material roles by face, for elements that name no material (design language section 4). */
function roleOf(face: SceneFace, element: Element, panel: Element): string {
  if (element === panel || element.matches(".ug-card")) return "panel";
  // A rail Tabs' plinth (its tablist) is polished metal, the knob's.
  if (element.matches(".ug-tabs[data-strata-form='rail'] > .ug-tabs__list")) return "knob";
  // A push button's bezel, and a rotary selector's skirt and cap, are the knob's metal; a push button's cap takes the button's variant.
  if (element.matches(".ug-push__bezel, .ug-bank__plinth, .ug-rotary__skirt, .ug-rotary__cap")) return "knob";
  if (element.matches(".ug-push__cap")) return element.closest(".ug-button--accent, .ug-button--primary") ? "buttonPrimary" : "control";
  // A knob's skirt and cap, and a fader's carriage, are raised faces in the knob's material (a fader's slot is a
  // groove, a rail).
  if (element.matches(".ug-knob__skirt, .ug-knob__cap, .ug-fader__carriage, .ug-lamp__bezel")) return "knob";
  if (face === "raised") return element.matches(".ug-button--accent, .ug-button--primary") ? "buttonPrimary" : "control";
  // A display's bezel is the polished metal of the knob's; its window is a flat face on the field.
  if (element.matches(".ug-display__bezel")) return "knob";
  if (element.matches(".ug-display__window")) return "field";
  return ({ well: "field", groove: "rail", knob: "knob", mark: "indicator", ring: "field", flat: "control" } as Record<string, string>)[face] ?? "control";
}

/** The emitters a scene may carry (core's format: 1,024; it draws the 64 with the most reach into each layer, and reports the rest). */
const MAX_EMITTERS = 1024;
/** The outset a panel with lights draws at least, px (design language section 3). */
const EMITTER_OUTSET = 48;
/** Protected rects a scene may carry (core's format: 4,096); a panel with more protects its whole box. */
const MAX_PROTECTED = 4096;

/**
 * The layer's protected rects for the contrast guard (design language section 3, Rendering Model 2D.4): the client rects
 * of every text run in `panel`, and the boxes of its text fields, grown by 2 px (`display.textGrow`), and the whole cap of each pad. Past 4,096
 * the whole box is protected, which core also does for more than 64 rects a layer.
 */
function protectedRects(panel: HTMLElement, rectsCache: RectCache, grow = 2): [number, number, number, number][] | "extent" {
  const outer = rectsCache.rect(panel), scale = outer.width / Math.max(panel.offsetWidth, 1) || 1;
  const rects: [number, number, number, number][] = [];
  const add = (box: DOMRect) => {
    if (box.width > 0 && box.height > 0) rects.push([(box.left - outer.left) / scale - grow, (box.top - outer.top) / scale - grow, box.width / scale + 2 * grow, box.height / scale + 2 * grow]);
  };
  // A pad's cap is protected whole (its label is on it): the pad's own light would otherwise leave the label's box dark in a lit cap, a patch. The labels in
  // those caps are not listed again, so a grid of pads stays far under core's 64 rects a layer.
  const caps = [...panel.querySelectorAll<HTMLElement>(".ug-pad__cap")].filter(cap => cap.checkVisibility({ visibilityProperty: true })).map(cap => rectsCache.rect(cap));
  const inCap = (box: DOMRect) => caps.some(cap => box.left >= cap.left - 0.5 && box.right <= cap.right + 0.5 && box.top >= cap.top - 0.5 && box.bottom <= cap.bottom + 0.5);
  for (const cap of caps) add(new DOMRect(cap.left + grow, cap.top + grow, Math.max(0, cap.width - 2 * grow), Math.max(0, cap.height - 2 * grow)));
  const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT);
  const range = document.createRange();
  for (let node = walker.nextNode(); node && rects.length <= MAX_PROTECTED; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!node.textContent?.trim() || !parent || parent.closest("option, script, style") || !parent.checkVisibility({ visibilityProperty: true })) continue;
    range.selectNodeContents(node);
    for (const box of range.getClientRects()) if (!inCap(box)) add(box);
  }
  for (const field of panel.querySelectorAll("input:not([type='checkbox'], [type='radio'], [type='range'], [type='button'], [type='submit'], [type='reset'], [type='image'], [type='file'], [type='hidden'], [type='color'], .ug-display__text), textarea, select:not(.ug-display__text)")) {
    if (field.checkVisibility({ visibilityProperty: true })) add(rectsCache.rect(field));
  }
  // A display's native element covers the whole display, bezel included: only its content box (the text's room, the window's inside) is
  // protected, an output's as an input's, so the window is one even colour and the bezel and the padding round it take the backlight in full.
  for (const field of panel.querySelectorAll<HTMLElement>(".ug-display__text")) {
    if (!field.checkVisibility({ visibilityProperty: true })) continue;
    const box = rectsCache.rect(field), style = getComputedStyle(field), edge = (name: string) => (Number.parseFloat(style.getPropertyValue(name)) || 0) * scale;
    const left = edge("border-left-width") + edge("padding-left"), right = edge("border-right-width") + edge("padding-right");
    const top = edge("border-top-width") + edge("padding-top"), bottom = edge("border-bottom-width") + edge("padding-bottom");
    add(new DOMRect(box.left + left, box.top + top, Math.max(0, box.width - left - right), Math.max(0, box.height - top - bottom)));
  }
  return rects.length > MAX_PROTECTED ? "extent" : rects;
}

/** The hosts of push-button parts: a push `<button>`, and the key of a latching form (a Checkbox's or a bank's). */
const pushHosts = "button.ug-push, .ug-latch";

/**
 * Builds a panel's scene from its markup, layout, states and resolved tokens. At the Relief level it is a version 1
 * scene of relief primitives. Where the panel or any of its components is at the Objects level (or the Scene level,
 * which includes it), it is a version 2 scene: those components become objects (design language section 6), mixed
 * into the same back-to-front list, seen through the stage's camera.
 */
export function strataScene(panel: HTMLElement, options: StrataSceneOptions = {}): StrataScene | StrataLightScene | StrataInstrumentScene {
  return extractScene(panel, options).scene;
}

/** A panel's scene, and for an Instrument scene the report of its material count and its Relief keys (`StrataGpu.diagnostics`). */
export interface ExtractedScene {
  scene: StrataScene | StrataLightScene | StrataInstrumentScene;
  report?: StrataGpuDiagnostics;
}

/** `strataScene`, with the report an Instrument scene carries returned beside it. */
export function extractScene(panel: HTMLElement, options: StrataSceneOptions = {}, rects: RectCache = createRectCache()): ExtractedScene {
  registerTokens();
  const rectWithin = rects.within;
  const tokens = reader(panel);
  const level = (element: Element, fallback: string) =>
    tokens.number(`elevation.${element.getAttribute("data-strata-elevation") ?? fallback}`, tokens.number(`elevation.${fallback}`));
  const presets = presetMaterials();
  const materials: Record<string, SceneMaterial> = {};
  const material = (name: string): string => {
    if (!presets.has(name)) registerMaterial(name);
    if (!materials[name]) {
      const at = (path: string, fallback = 0) => tokens.number(`material.presets.${name}.${path}`, fallback);
      materials[name] = { base: { roughness: at("base.roughness", 1), metallic: at("base.metallic") },
        coat: { strength: at("coat.strength"), roughness: at("coat.roughness"), ior: 1.5 }, emissive: { strength: at("emissive.strength") } };
    }
    return name;
  };
  const materialFor = (element: Element, face: SceneFace) => {
    const named = element.closest("[data-strata-material]");
    // A plate (a Card, Panel or Dialog) and a Drawer's tray are machined: the plate role, satin without a character that has one.
    const machined = element.getAttribute("data-strata-form") === "plate" || (element.matches(".ug-drawer") && element.getAttribute("data-strata-form") === "tray");
    return material(named && panel.contains(named) ? named.getAttribute("data-strata-material")! : machined ? tokens.raw("material.roles.plate") || "satin" : tokens.raw(`material.roles.${roleOf(face, element, panel)}`) || "matte");
  };
  const states = (element: Element) => {
    // A knob's skirt and cap are its input's object: they take its hover, press and disabled state. A fader's slot and
    // carriage are its input's object too: they take its hover and disabled state (a carriage does not sink while it is
    // dragged, as hardware does not). Their focus ring is the CSS outline round the skirt or the track (captured
    // content), so the GPU adds no focus edge of its own.
    const knob = element.closest(".ug-knob__dial")?.querySelector(".ug-knob__input");
    const fader = element.closest(".ug-fader__track")?.querySelector(".ug-fader__input");
    // A lamp's bezel and lens are its input's object too (hover and disabled; a lamp does not sink when it is pressed).
    const lampRow = element.closest(".ug-lamp");
    const lamp = lampRow?.matches(".ug-lamp--momentary") ? lampRow : lampRow?.querySelector(":scope > .ug-lamp__input");
    // A rotary selector's skirt and cap are its select's object, as a knob's are its input's; a push button's bezel and cap are its button's.
    const rotary = element.closest(".ug-rotary__dial")?.querySelector(".ug-rotary__select");
    const push = element.closest("button.ug-push");
    // A latching form's key (a Checkbox's, a bank's): its parts are its native input's object.
    const latchHost = element.closest(".ug-latch"), latch = latchHost?.querySelector(":scope > input");
    const owner = knob ?? fader ?? lamp ?? rotary ?? push ?? latch;
    const control = element.matches(interactive) ? element : owner ?? element.closest("label")?.querySelector("input, select, textarea") ?? element;
    const target = control.closest("label") ?? control;
    const preview = `${element.getAttribute("data-strata-preview") ?? ""} ${control.getAttribute("data-strata-preview") ?? ""}`.split(/\s+/);
    // Only a control takes hover and press: a card, a plinth or any other surface under the pointer stays where it is.
    const isControl = control.matches(interactive);
    return {
      hover: (isControl && target.matches(":hover")) || preview.includes("hover"),
      // A toggle that is on, the current page of a Pagination, or a SegmentedControl's selected key holds its key down (design language section 6: it
      // latches at its travel).
      pressed: !fader && !lamp && (isControl && control.matches(":active:not([data-strata-down='false']), [aria-pressed='true'], [data-strata-down='true'], [aria-current]:not([aria-current='false']), .ug-segmented__input:checked, .ug-latch > input:checked")) || (!!latchHost?.matches("[data-strata-down='true']") && isControl && !control.matches(":disabled")) || preview.includes("active"),
      focus: !owner && (control.matches(":focus-visible") || preview.includes("focus")),
      disabled: control.matches(":disabled, [aria-disabled='true']"),
    };
  };
  const effective = (element: Element) => lower(strataLevel(element, options.level), options.cap ?? "scene");
  // The Instrument level, per layer (design language section 16): a panel with any element at `instrument` is drawn
  // with core's `instrument` material. Its knobs and buttons become parts; everything else stays on the face as Relief.
  const instrumentLayer = [panel, ...panel.querySelectorAll("[data-strata-level]")].some(element => effective(element) === "instrument");
  const objects = (element: Element) => !instrumentLayer && effective(element) !== "relief";
  const knobs = new Set<HTMLElement>(), faders = new Set<HTMLElement>(), switches = new Set<HTMLElement>(), instrumentMeters = new Set<HTMLElement>(), keys: HTMLElement[] = [];
  resetWave3(panel);
  // Plates and trays at the Instrument level: a Card's, Panel's or Dialog's plate, a Card's or Panel's recessed tray, a Drawer's tray.
  const plates: PlateInfo[] = [];
  // Objects (design language section 6): the tokens of their proportions, and the height each surface's top stands at.
  const keyHeight = tokens.number("object.keyHeight", 8), keyTravel = tokens.number("object.keyTravel", 6), taper = tokens.number("object.taper", 3);
  const tops = new Map<Element, number>(), floors = new Map<Element, number>();
  const baseOf = (element: Element) => {
    for (let node = element.parentElement; node && node !== panel.parentElement; node = node.parentElement) if (tops.has(node)) return tops.get(node)!;
    return 0;
  };
  // A knob, dot or mark stands on the floor of its control's well; the control is the label around both.
  const floorOf = (element: Element) => floors.get(element.closest("label") ?? element.parentElement!) ?? baseOf(element);
  const width = panel.offsetWidth, height = panel.offsetHeight;
  const panelHeight = options.height ?? level(panel, "floating");
  const entries: SceneEntry[] = [];
  // Lamps and LEDs (design language section 3): each visible lens is an emitter, in document order, so the lens parts' indices
  // never depend on the state. How lit it is, `--strata-lit`, is read from the lamp now (a toggle, a held button, a blink).
  const lamps = new Map<HTMLElement, LampInfo>(), emitters: LampEmitter[] = [], instrumentLamps = new Set<HTMLElement>();
  const moreContrast = typeof matchMedia === "function" && matchMedia("(prefers-contrast: more)").matches;
  // Push buttons (design language section 3): the lit ring is an emitter, and a latching button's LED another, lit by `--strata-lit` and
  // `--strata-led` now (held or latched, latched), so a press is a uniform write, not a capture. Each is also a `lamps` entry for its
  // ring, so the panel takes the lights and their outset as a lamp's does.
  const mine = { pushes: new Map<HTMLElement, PushInfo>(), instrumentPushes: new Set<HTMLElement>(), rotaries: new Set<HTMLElement>(), banks: new Set<HTMLElement>() };
  for (const root of panel.querySelectorAll<HTMLElement>(pushHosts)) {
    const cap = root.querySelector<HTMLElement>(".ug-push__cap"), led = root.querySelector<HTMLElement>(".ug-push__led"), ringElement = root.querySelector<HTMLElement>(".ug-push__ring");
    if (!cap || emitters.length >= MAX_EMITTERS - 1 || !root.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const capBox = rectWithin(cap, panel);
    if (capBox[2] <= 0 || capBox[3] <= 0) continue;
    const style = getComputedStyle(root), pushTokens = reader(root);
    const number = (name: string) => { const read = Number.parseFloat(style.getPropertyValue(name)); return Number.isFinite(read) ? Math.min(1, Math.max(0, read)) : 0; };
    const role = hex(style.getPropertyValue("--_c").trim() || "#ff9228");
    const own: PushEmitterTokens = { radius: pushTokens.number("emitter.pushButton.radius", pushEmitterDefaults.radius), height: pushTokens.number("emitter.pushButton.height", pushEmitterDefaults.height),
      strength: pushTokens.number("emitter.pushButton.strength", pushEmitterDefaults.strength) };
    const latch = root.classList.contains("ug-latch");
    const info: PushInfo = { form: latch || root.getAttribute("data-strata-form") === "latching" ? "latching" : "momentary", role, latch };
    const feather = pushTokens.number("emitter.guardFeather", emitterDefaults.guardFeather);
    // A bank key has no ring (the plinth is its frame): its LED is its only light.
    if (!latch || ringElement) {
      info.ring = emitters.length;
      lamps.set(root, { kind: "lamp", role, lit: number("--strata-lit"), lens: capBox[3], index: emitters.length, box: rectWithin(root, panel), control: root, feather });
      emitters.push(ringEmitter([capBox[0] + capBox[2] / 2, capBox[1] + capBox[3] / 2], capBox[3], moreContrast ? 0 : number("--strata-lit"), role, own));
    }
    if (info.form === "latching" && led) {
      const ledBox = rectWithin(led, panel);
      info.led = emitters.length;
      if (info.ring === undefined) lamps.set(root, { kind: "led", role, lit: number("--strata-led"), lens: ledBox[2], index: emitters.length, box: rectWithin(root, panel), control: root, feather });
      const ledTokens: EmitterTokens = { radius: pushTokens.number("emitter.led.radius", emitterDefaults.led.radius), height: pushTokens.number("emitter.led.height", emitterDefaults.led.height), strength: pushTokens.number("emitter.led.strength", emitterDefaults.led.strength) };
      emitters.push(lensEmitter("led", [ledBox[0] + ledBox[2] / 2, ledBox[1] + ledBox[3] / 2], ledBox[2], moreContrast ? 0 : number("--strata-led"), role, ledTokens));
    }
    mine.pushes.set(root, info);
  }
  for (const lens of panel.querySelectorAll<HTMLElement>(".ug-lamp__lens, .ug-status-light__lens")) {
    const lampRoot = lens.closest<HTMLElement>(".ug-lamp, .ug-status-light");
    if (!lampRoot || emitters.length >= MAX_EMITTERS || !lens.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const kind: LampKind = lampRoot.matches(".ug-lamp") ? "lamp" : "led", rect = rectWithin(lens, panel);
    // The control: a toggle lamp's input (its box is the object's), a momentary lamp's button (its box is the whole row, the object drawn in it), a StatusLight's object.
    const control = kind === "lamp" ? (lampRoot.matches(".ug-lamp--momentary") ? lampRoot : lampRoot.querySelector<HTMLElement>(":scope > .ug-lamp__input")) : lampRoot.querySelector<HTMLElement>(".ug-status-light__object");
    if (!control || rect[2] <= 0 || rect[3] <= 0) continue;
    const style = getComputedStyle(lampRoot), lampTokens = reader(lampRoot);
    const read = Number.parseFloat(style.getPropertyValue("--strata-lit")), lit = Number.isFinite(read) ? Math.min(1, Math.max(0, read)) : 0;
    const role = hex(style.getPropertyValue("--_c").trim() || "#ff9228");
    const given: EmitterTokens = emitterDefaults[kind];
    const own: EmitterTokens = { radius: lampTokens.number(`emitter.${kind}.radius`, given.radius), height: lampTokens.number(`emitter.${kind}.height`, given.height), strength: lampTokens.number(`emitter.${kind}.strength`, given.strength) };
    lamps.set(lampRoot, { kind, role, lit, lens: rect[2], index: emitters.length, box: rectWithin(kind === "lamp" ? lampRoot.querySelector<HTMLElement>(".ug-lamp__object") ?? control : control, panel), control, feather: lampTokens.number("emitter.guardFeather", emitterDefaults.guardFeather) });
    // More contrast turns emitters off (design language section 3): the lens is flat colour, and the face has no light.
    emitters.push(lensEmitter(kind, [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2], rect[2], moreContrast ? 0 : lit, role, own));
  }
  // Meters and Gauges (design language section 6): a bar's segments are LEDs, each an emitter in its zone's colour, lit from the
  // native meter's value (and its held peak) read here, so a live level is a uniform update. The needle and the scale are not lights.
  const meterInfos = new Map<HTMLElement, MeterInfo>(), segmentInfos = new Map<HTMLElement, LampInfo>(), now = options.now ?? performance.now();
  // The indicator forms' lenses (a Rating's lamps, a Badge's LED, a ProgressBar's segments, a Spinner's ring; `gpu/indicator-forms.ts`) are the
  // same LED lenses, each an emitter, lit by the `--strata-lit` the stylesheet gives it now (a hover preview, a value, a chase), so they join
  // the segments' infos and are drawn as those are; at the Instrument level the ones drawn as objects are collected as they are met.
  const instrumentIndicators = new Set<HTMLElement>();
  for (const lens of panel.querySelectorAll<HTMLElement>(INDICATOR_LENS)) {
    const place = indicatorOf(lens), rect = rectWithin(lens, panel);
    if (!place || emitters.length >= MAX_EMITTERS || rect[2] <= 0 || rect[3] <= 0 || !lens.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const whole = rectWithin(place.box, panel), box = place.tight ? roomAround(rect, whole) : whole;
    if (box[2] <= 0 || box[3] <= 0) continue;
    const style = getComputedStyle(lens), lensTokens = reader(lens), read = Number.parseFloat(style.getPropertyValue("--strata-lit"));
    const lit = Number.isFinite(read) ? Math.min(1, Math.max(0, read)) : 0, role = hex(style.getPropertyValue("--_c").trim() || "#ff9228");
    const given: EmitterTokens = place.emitter === "segment" ? segmentEmitterDefaults : emitterDefaults[place.emitter];
    const own: EmitterTokens = { radius: lensTokens.number(`emitter.${place.emitter}.radius`, given.radius), height: lensTokens.number(`emitter.${place.emitter}.height`, given.height), strength: lensTokens.number(`emitter.${place.emitter}.strength`, given.strength) };
    // A disabled control keeps its lit lenses, dimmed, so what it is set to is still said; more contrast turns the light off.
    const dim = place.control.matches(":disabled") ? DISABLED_LIGHT : 1;
    segmentInfos.set(lens, { kind: "led", role, lit, lens: rect[2], index: emitters.length, box, control: place.control, feather: lensTokens.number("emitter.guardFeather", emitterDefaults.guardFeather) });
    emitters.push(lensEmitter(place.emitter === "lamp" ? "lamp" : "led", [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2], rect[2], moreContrast ? 0 : lit * dim, role, own));
  }
  for (const root of panel.querySelectorAll<HTMLElement>(".ug-meter")) {
    const native = root.querySelector<HTMLMeterElement>("meter.ug-meter__native");
    if (!native || !root.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const box = rectWithin(native, panel), form = root.matches(".ug-meter--bar") ? "bar" : root.matches(".ug-meter--dial") ? "dial" : "needle";
    if (box[2] <= 0 || box[3] <= 0) continue;
    meterInfos.set(root, { form, native, box });
    if (form !== "bar") continue;
    const segments = [...root.querySelectorAll<HTMLElement>(".ug-meter__segment")], meterTokens = reader(root);
    const fraction = meterFraction(liveStrataMeter(native) ?? native.value, native), count = segments.length;
    // The held peak: the highest segment lit, kept between scenes and let fall on `meter.peakHold` and `meter.peakDecay`.
    let held = -1;
    if (root.matches(".ug-meter--peak") && options.peaks) {
      const hold = milliseconds(meterTokens.raw("meter.peakHold")), next = advancePeak(options.peaks.get(native), fraction, now,
        { hold: Number.isFinite(hold) ? hold : peakDefaults.hold, decay: meterTokens.number("meter.peakDecay", peakDefaults.decay) });
      options.peaks.set(native, next.state);
      if (next.falling) options.moving?.add(native);
      held = peakIndex(next.value, count);
    }
    const lit = segmentsLit(fraction, count), zones = segmentZones(count, native), feather = meterTokens.number("emitter.guardFeather", emitterDefaults.guardFeather);
    const own: EmitterTokens = { radius: meterTokens.number("emitter.segment.radius", segmentEmitterDefaults.radius), height: meterTokens.number("emitter.segment.height", segmentEmitterDefaults.height),
      strength: meterTokens.number("emitter.segment.strength", segmentEmitterDefaults.strength) };
    segments.forEach((segment, index) => {
      const rect = rectWithin(segment, panel);
      if (emitters.length >= MAX_EMITTERS || rect[2] <= 0 || rect[3] <= 0 || !segment.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return;
      const role = meterTokens.colour(meterZoneRoles[zones[index]!]), on = index < lit || index === held ? 1 : 0;
      segmentInfos.set(segment, { kind: "led", role, lit: on, lens: rect[2], index: emitters.length, box, control: native, feather });
      emitters.push(lensEmitter("led", [rect[0] + rect[2] / 2, rect[1] + rect[3] / 2], rect[2], moreContrast ? 0 : on, role, own));
    });
  }
  // Pads (design language section 3): a lit pad is an emitter over its cap, lit by `--strata-lit` now (held or latched); the pads' and keypads' parts are `pad-keypad.ts`'s.
  collectPads(panel, { emitters, lamps, max: MAX_EMITTERS, moreContrast, guardFeather: emitterDefaults.guardFeather, helpers: { hex, reader, rectWithin, radiusOf } });
  // Displays (design language section 3): the backlight is a few emitters along the window, lit by `--strata-lit` as the CSS has it now (on,
  // off, disabled), so a toggle is a uniform write. Each is also a `lamps` entry, so the panel takes the lights and their outset as a lamp's does.
  const mineDisplays = { infos: new Map<HTMLElement, DisplayInfo>(), instrument: new Set<HTMLElement>() };
  const mineTabs = { lists: new Set<HTMLElement>(), keys: new Set<HTMLElement>() };
  for (const root of panel.querySelectorAll<HTMLElement>(".ug-display")) {
    const native = root.querySelector<HTMLElement>(".ug-display__text"), pane = root.querySelector<HTMLElement>(".ug-display__window");
    if (!native || !pane || !root.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const box = rectWithin(native, panel), paneBox = rectWithin(pane, panel);
    if (box[2] <= 0 || box[3] <= 0 || paneBox[2] <= 0 || paneBox[3] <= 0) continue;
    const style = getComputedStyle(root), displayTokens = reader(root), read = Number.parseFloat(style.getPropertyValue("--strata-lit"));
    const lit = Number.isFinite(read) ? Math.min(1, Math.max(0, read)) : 0, role = hex(style.getPropertyValue("--_c").trim() || "#ff9228");
    const own: DisplayEmitterTokens = { radius: displayTokens.number("emitter.display.radius", displayEmitterDefaults.radius), height: displayTokens.number("emitter.display.height", displayEmitterDefaults.height),
      strength: displayTokens.number("emitter.display.strength", displayEmitterDefaults.strength) };
    const lights = displayEmitters(paneBox, moreContrast ? 0 : lit, role, own);
    if (emitters.length + lights.length > MAX_EMITTERS) continue;
    lamps.set(root, { kind: "led", role, lit, lens: paneBox[3], index: emitters.length, box, control: native, feather: displayTokens.number("emitter.guardFeather", emitterDefaults.guardFeather) });
    emitters.push(...lights);
    // The finish zone is for a window no text can reach: an input's text can be anywhere in its content box, an output's is its first run.
    let textTop = 0;
    if (!(native instanceof HTMLInputElement || native instanceof HTMLSelectElement)) {
      const range = document.createRange();
      range.selectNodeContents(native);
      const [run] = range.getClientRects(), outer = rects.rect(panel), scale = outer.width / Math.max(panel.offsetWidth, 1) || 1;
      textTop = run ? (run.top - outer.top) / scale - paneBox[1] : Number.POSITIVE_INFINITY;
    }
    mineDisplays.infos.set(root, { native, box, pane: paneBox, finish: finishAllowed(paneBox[3], textTop) });
  }
  if (objects(panel)) {
    entries.push({ object: "slab", rect: [0, 0, width, height], radius: radiusOf(panel, width), height: panelHeight, taper, material: materialFor(panel, "raised") });
    tops.set(panel, panelHeight);
  } else entries.push({ face: "raised", rect: [0, 0, width, height], radius: radiusOf(panel, width), height: panelHeight, material: materialFor(panel, "raised") });
  // The panel itself, when it is a plate (a Panel, a Dialog) or a Drawer's tray: its rim or walls stand inside its box.
  const panelForm = panel.getAttribute("data-strata-form");
  if (instrumentLayer && effective(panel) !== "relief") {
    if (panelForm === "plate") plates.push({ element: panel, form: "plate", rises: panel.matches(".ug-dialog") });
    else if (panelForm === "tray" && panel.matches(".ug-drawer")) plates.push({ element: panel, form: "tray", rises: true, open: drawerEdge(panel) });
  }
  for (const element of panel.querySelectorAll<HTMLElement>("[data-strata-face]")) {
    if (entries.length >= 254) break;
    const face = element.getAttribute("data-strata-face") as SceneFace;
    // The slide's flag is invisible (opacity 0) while the switch is off, but the object draws it: hide its CSS paint all the same.
    if (instrumentLayer && element.matches(".ug-switch[data-strata-form] .ug-switch__object .ug-switch__flag") && effective(element) !== "relief") options.domes?.add(element);
    if (!faces.includes(face) || !element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    // A JogWheel's and a PatchPoint's parts (`gpu/wave3.ts`): scene entries at Relief and Objects, the Instrument object's claims otherwise.
    if (element.closest(".ug-jog-wheel, .ug-patch-point")) {
      const parts = wave3Entries(element, panel, { instrument: instrumentLayer && effective(element) !== "relief", objects: objects(element), base: baseOf(element), rect: rectWithin(element, panel),
        rectOf: part => rectWithin(part, panel), states, material: materialFor, knob: { material: material(tokens.raw("material.roles.knob") || "satin"), colour: tokens.colour("knob") },
        well: level(element, "well"), light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) }, hoverHeight: tokens.number("state.hoverHeight", 1.6), domes: options.domes,
        follow: { now: options.now ?? performance.now(), instant: reducedMotion(), springs: options.springs, moving: options.moving } });
      if (parts) { entries.push(...parts); continue; }
    }
    // A Card's plate, and a Card's or Panel's tray (its body, or the wrapper after its title): the face is drawn as ever, with the rim or the wall of parts on it.
    if (instrumentLayer && effective(element) !== "relief") {
      if (element.matches(".ug-card") && element.getAttribute("data-strata-form") === "plate") plates.push({ element, form: "plate", rises: false });
      else if (element.matches(".ug-card__body, .ug-panel__tray") && face === "well") plates.push({ element, form: "tray", rises: false });
    }
    // A Display's bezel is drawn as its Instrument object's polished part, with the glass pane over its window (the window stays a flat face).
    const displayRoot = element.matches(".ug-display__bezel, .ug-display__window") ? element.closest<HTMLElement>(".ug-display") : null;
    if (displayRoot && mineDisplays.infos.has(displayRoot) && instrumentLayer && effective(element) !== "relief") {
      mineDisplays.instrument.add(displayRoot);
      if (element.matches(".ug-display__bezel")) { options.domes?.add(element); continue; }
    }
    // A rail Tabs (`tabs-forms.ts`, `instrument-tabs.ts`): the tablist is a plinth, each tab's cap a key on it and its LED a lens on it. At the Instrument
    // level they are the rail's objects (the cap's CSS paint stays: the capture of it is the key's cap); below it the cap is drawn just after.
    const railTab = element.closest<HTMLElement>(RAIL_TAB);
    if (instrumentLayer && effective(element) !== "relief") {
      if (element.matches(RAIL_LIST)) { mineTabs.lists.add(element); options.domes?.add(element); continue; }
      if (railTab && element.matches(".ug-tab__cap")) { mineTabs.keys.add(railTab); options.domes?.add(railTab); continue; }
      if (railTab && element.matches(".ug-tab__led") && segmentInfos.has(element)) { mineTabs.keys.add(railTab); options.domes?.add(element); continue; }
    }
    // A Meter's or Gauge's segments, hub and a Gauge's bezel are drawn as its Instrument object (its window stays the well of the face).
    const meterRoot = element.closest<HTMLElement>(".ug-meter"), meter = meterRoot && meterInfos.get(meterRoot);
    if (meterRoot && meter && instrumentLayer && effective(element) !== "relief") {
      if (segmentInfos.has(element) || element.matches(".ug-meter__hub") || (element.matches(".ug-meter__bezel") && meter.form === "dial")) { instrumentMeters.add(meterRoot); options.domes?.add(element); options.domes?.add(meterRoot); continue; }
      if (element.matches(".ug-meter__window")) { instrumentMeters.add(meterRoot); options.domes?.add(meterRoot); }
    }
    if (instrumentLayer && effective(element) !== "relief") {
      // A knob's skirt and cap, and a fader's carriage, are drawn as its Instrument object (a fader's slot stays a
      // groove on the face); a button as a key with a captured cap.
      const knob = element.matches(".ug-knob__skirt, .ug-knob__cap") ? element.closest<HTMLElement>(".ug-knob") : null;
      if (knob) { knobs.add(knob); continue; }
      // A rotary selector's skirt and cap are the knob's parts (its printed labels stay on the face); a push button's bezel and cap are its object's.
      const rotary = element.matches(".ug-rotary__skirt, .ug-rotary__cap") ? element.closest<HTMLElement>(".ug-rotary") : null;
      if (rotary) { mine.rotaries.add(rotary); continue; }
      const push = element.matches(".ug-push__bezel, .ug-push__cap") ? element.closest<HTMLElement>(pushHosts) : null;
      if (push && mine.pushes.has(push)) { mine.instrumentPushes.add(push); continue; }
      // A bank's plinth is its own object (one polished part the keys stand on); the group keeps its room round it.
      if (element.matches(".ug-bank__plinth")) { mine.banks.add(element); options.domes?.add(element); continue; }
      const fader = element.matches(".ug-fader__carriage") ? element.closest<HTMLElement>(".ug-fader") : null;
      if (fader) { faders.add(fader); continue; }
      // A Switch form's parts, the slot apart (a groove on the face), are drawn as its Instrument object; the CSS paint of
      // the ones it draws is hidden while it does.
      const form = element.closest<HTMLElement>(".ug-switch[data-strata-form]");
      if (form && element.closest(".ug-switch__object") && !element.matches(".ug-switch__slot")) { switches.add(form); options.domes?.add(element); continue; }
      // A lamp's or LED's bezel and lens are drawn as its Instrument object (the socket under the lens stays printed on the face).
      const lampRoot = element.matches(".ug-lamp__bezel, .ug-lamp__lens, .ug-status-light__lens") ? element.closest<HTMLElement>(".ug-lamp, .ug-status-light") : null;
      if (lampRoot && lamps.has(lampRoot)) { instrumentLamps.add(lampRoot); options.domes?.add(element); continue; }
      // An indicator form's lens (a Rating's lamp, a Badge's LED, a bar's segment, a ring's LED) is an LED object of its own.
      if (element.matches(INDICATOR_LENS) && segmentInfos.has(element)) { instrumentIndicators.add(element); options.domes?.add(element); continue; }
      // A pad's or a keypad key's cap and a keypad's plinth are drawn as their Instrument objects (`pad-keypad.ts`).
      if (claimPadKeypad(element, panel, options.domes)) continue;
      if (face === "raised" && element.matches("button")) { keys.push(element); continue; }
    }
    let rect = rectWithin(element, panel);
    if (rect[2] <= 0 || rect[3] <= 0) continue;
    const state = states(element);
    const radius = radiusOf(element, rect[2]);
    // A Pad's or a Keypad's cap, and a keypad's plinth (`pad-forms.ts`): inside the control's box, shadows included.
    const padParts = padKeypadEntries(element, panel, { objects: objects(element), base: baseOf(element), rect, helpers: { hex, reader, rectWithin, radiusOf }, material: materialFor, knob: material(tokens.raw("material.roles.knob") || "satin"),
      light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) }, hoverHeight: tokens.number("state.hoverHeight", 1.6), keyTravel });
    if (padParts) {
      entries.push(...padParts);
      // A keypad's plinth is a slab the keys stand on.
      const slab = padParts[0];
      if (element.matches(".ug-keypad__plinth") && slab && isSceneObject(slab) && slab.object === "slab") tops.set(element, (slab.base ?? 0) + slab.height);
      continue;
    }
    // A Switch's hardware form (`switch-forms.ts`): its parts, inside the input's box, shadows included.
    const form = switchFormEntries(element, { rect, radius, state, objects: objects(element), base: baseOf(element), rectOf: part => rectWithin(part, panel), material: materialFor, well: level(element, "well"),
      knob: { material: material(tokens.raw("material.roles.knob") || "satin"), colour: tokens.colour("knob") }, hoverHeight: tokens.number("state.hoverHeight", 1.6),
      light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) }, domes: options.domes });
    if (form) { entries.push(...form); continue; }
    // A push button's bezel and cap (`push-forms.ts`): inside the button's box, shadows included.
    const isPlinth = element.matches(".ug-bank__plinth");
    // A rail tab's cap is a bank key's (`tabs-forms.ts`): the native tab's box holds it, and its state is the tab's (selected is down).
    const railCap = railTab && element.matches(".ug-tab__cap") ? railTab : null;
    const pushRoot = railCap ?? (isPlinth ? element.closest<HTMLElement>("fieldset") : element.matches(".ug-push__bezel, .ug-push__cap") ? element.closest<HTMLElement>(pushHosts) : null);
    if (pushRoot) {
      const bezelElement = railCap ? null : pushRoot.querySelector(".ug-push__bezel");
      const parts = pushFormEntries(element, { rect, state: railCap ? tabState(railCap) : state, objects: objects(element), base: baseOf(element), box: rectWithin(pushRoot, panel), ...(isPlinth || railCap || pushRoot.classList.contains("ug-latch") ? { radius } : {}),
        bezel: bezelElement ? rectWithin(bezelElement, panel) : !railCap && pushRoot.matches("button") ? rectWithin(pushRoot, panel) : undefined,
        material: materialFor, light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) }, hoverHeight: tokens.number("state.hoverHeight", 1.6), keyTravel });
      if (parts) {
        entries.push(...parts);
        // A bank's plinth is a slab the keys stand on.
        const slab = parts[0];
        if (isPlinth && slab && isSceneObject(slab) && slab.object === "slab") tops.set(element, (slab.base ?? 0) + slab.height);
        continue;
      }
    }
    // A Lamp's or StatusLight's bezel and lens (`lamp-forms.ts`): inside the control's box, shadows included.
    const lampRoot = element.matches(".ug-lamp__bezel, .ug-lamp__lens, .ug-status-light__lens") ? element.closest<HTMLElement>(".ug-lamp, .ug-status-light") : null;
    const lamp = lampRoot && lamps.get(lampRoot);
    if (lamp) {
      const parts = lampFormEntries(element, { rect, state, objects: objects(element), base: baseOf(element), box: lamp.box, role: lamp.role, lit: lamp.lit, domes: options.domes,
        material: (part, role, partFace) => {
          const named = part.closest("[data-strata-material]");
          if (named && panel.contains(named)) return material(named.getAttribute("data-strata-material")!);
          return role === "bezel" ? materialFor(part, partFace) : material(tokens.raw(`material.roles.${role}`) || (role === "lens" ? "glass" : "emissive"));
        },
        light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) }, hoverHeight: tokens.number("state.hoverHeight", 1.6) });
      if (parts) { entries.push(...parts); continue; }
    }
    // A Meter's segment is an LED lens (`lamp-forms.ts`), sunk in its window's well at the Objects level; its window and bezel are
    // `meter-forms.ts`'s, fitted so their shadows stay in the native meter's box.
    const segment = segmentInfos.get(element as HTMLElement);
    if (segment) {
      // The segments are drawn from the native meter's value at every level, so a live value needs no write to the DOM (`driveStrataMeter`).
      if (meterRoot) options.domes?.add(meterRoot);
      const floor = baseOf(element) - (objects(element) && meterRoot ? Math.max(1, level(element.closest(".ug-meter__window") ?? element, "well")) : 0);
      const parts = lampFormEntries(element, { rect, state, objects: objects(element), base: floor, box: segment.box, role: segment.role, lit: segment.lit, domes: options.domes,
        material: (part, role, partFace) => {
          const named = part.closest("[data-strata-material]");
          if (named && panel.contains(named)) return material(named.getAttribute("data-strata-material")!);
          return role === "bezel" ? materialFor(part, partFace) : material(tokens.raw(`material.roles.${role}`) || (role === "lens" ? "glass" : "emissive"));
        },
        light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) }, hoverHeight: tokens.number("state.hoverHeight", 1.6) });
      if (parts) { entries.push(...parts); continue; }
    }
    const meterBox = meter?.box;
    const meterParts = meterBox && meterFormEntries(element, { rect, radius, objects: objects(element), base: baseOf(element), box: meterBox, well: level(element, "well"), raised: level(element, "raised"), taper,
      material: materialFor, light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) } });
    if (meterParts) {
      entries.push(...meterParts);
      const slab = meterParts[0];
      if (slab && isSceneObject(slab) && slab.object === "slab") tops.set(element, (slab.base ?? 0) + slab.height);
      continue;
    }
    // A Display's bezel and window (`display-forms.ts`): inside the native element's box, shadows included.
    const display = displayRoot && mineDisplays.infos.get(displayRoot);
    if (display) {
      const parts = displayFormEntries(element, { rect, radius, objects: objects(element), base: baseOf(element), box: display.box, well: level(element, "well"), raised: level(element, "raised"), taper,
        disabled: display.native.matches(":disabled, [aria-disabled='true']"), material: materialFor, light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) } });
      if (parts) {
        entries.push(...parts);
        const slab = parts[0];
        if (slab && isSceneObject(slab) && slab.object === "slab") tops.set(element, (slab.base ?? 0) + slab.height);
        continue;
      }
    }
    if (objects(element) && face !== "ring" && face !== "flat") {
      const base = baseOf(element);
      if (element.matches("input[type='range']")) {
        // A slider: a metal rail along the input, and a puck (a flattened dome) placed from the value, inside the input.
        const input = element as HTMLInputElement;
        const rail = Number.parseFloat(getComputedStyle(element).getPropertyValue("--_rail")) || 6;
        const rise = Math.max(1, keyHeight / 4);
        entries.push({ object: "rail", rect: [rect[0], rect[1] + (rect[3] - rail) / 2, rect[2], rail], radius: rail / 2, height: rise, base, taper: 1,
          material: materialFor(element, "groove"), state: { disabled: state.disabled } });
        const min = Number(input.min || 0), max = Number(input.max || 100), along = max > min ? (Number(input.value) - min) / (max - min) : 0;
        const size = rect[3], inset = Math.min(taper, size / 4);
        entries.push({ object: "puck", rect: [rect[0] + along * (rect[2] - size) + inset, rect[1] + inset, size - 2 * inset, size - 2 * inset],
          height: Math.max(2, keyHeight / 2), base: base + rise, material: material(tokens.raw("material.roles.knob") || "satin"), colour: tokens.colour("knob"),
          bounds: rect, state });
        options.domes?.add(element);
        continue;
      }
      if (face === "raised") {
        // Controls (raised links included) are keys that travel on press; cards, plinths and other raised faces are
        // slabs others stand on.
        if (element.matches("button, select, [role='button'], a, .ug-segmented__key")) {
          entries.push({ object: "key", rect, radius, height: keyHeight, base, taper, travel: keyTravel, material: materialFor(element, face),
            finish: element.matches("button, [role='button'], .ug-button, .ug-segmented__key") && element.getAttribute("data-strata-finish") !== "off", state });
        } else {
          const rise = level(element, "raised");
          entries.push({ object: "slab", rect, radius, height: rise, base, taper: Math.min(taper, rise), material: materialFor(element, face), state });
          tops.set(element, base + rise);
        }
        continue;
      }
      if (face === "well" && element.matches("input[type='checkbox'], input[type='radio']")) {
        // A checkbox, radio or switch: a well sunk into the surface; its mark, dot or knob stands on its floor.
        const depth = Math.max(1, level(element, "well"));
        entries.push({ object: "well", rect, radius, height: depth, base, taper: Math.min(taper, depth), material: materialFor(element, face), state });
        floors.set(element.closest("label") ?? element.parentElement!, base - depth);
        continue;
      }
      if (face === "well") {
        // A text field: its well, and a bezel ring just inside it (the text sits on the face).
        entries.push({ face, rect, radius, height: level(element, "well"), material: materialFor(element, face), state });
        entries.push({ object: "bezel", rect, radius, height: Math.max(1, keyHeight / 4), base, taper: 1, width: Math.max(3, tokens.number("bevel.width", 6) / 2),
          material: materialFor(element, face), state: { disabled: state.disabled } });
        continue;
      }
      if (face === "mark") {
        entries.push({ object: "mark", rect, radius, height: Math.max(1, keyHeight / 4), base: floorOf(element), taper: 1, material: materialFor(element, face), state });
        continue;
      }
      if (face === "knob") {
        // A switch knob or radio dot: a dome in the control's colour, kept inside the control (the label around it).
        const control = element.closest("label") ?? element.parentElement!;
        entries.push({ object: "knob", rect, height: Math.min(rect[2], rect[3]) / 2, base: floorOf(element), material: materialFor(element, face),
          colour: tokens.colour(element.matches(".ug-radio__dot") ? "accent" : "knob"), bounds: rectWithin(control, panel), state });
        options.domes?.add(element);
        continue;
      }
    }
    if (element.matches("input[type='range']")) {
      // A slider: the face is the input's box; the groove is its rail, and the knob is placed from the value.
      const input = element as HTMLInputElement;
      const rail = Number.parseFloat(getComputedStyle(element).getPropertyValue("--_rail")) || 6;
      entries.push({ face: "groove", rect: [rect[0], rect[1] + (rect[3] - rail) / 2, rect[2], rail], radius: rail / 2, height: level(element, "well"),
        material: materialFor(element, "groove"), state: { disabled: state.disabled } });
      const min = Number(input.min || 0), max = Number(input.max || 100), along = max > min ? (Number(input.value) - min) / (max - min) : 0;
      const size = rect[3];
      entries.push({ face: "knob", rect: [rect[0] + along * (rect[2] - size), rect[1], size, size], radius: size / 2, height: level(element, "raised"),
        material: material(tokens.raw("material.roles.knob") || "satin"), state });
      continue;
    }
    if (face === "ring") {
      // A spinner: the ring is its arc's box; the turning arc stays in the captured content.
      const arc = element.querySelector(".ug-spinner__arc");
      if (arc) rect = rectWithin(arc, panel);
      entries.push({ face, rect, height: level(element, "well"), material: materialFor(element, face), state,
        ring: { thickness: Math.max(2, Math.min(rect[2], rect[3]) / 8), start: 0, sweep: 0, colour: tokens.colour("accent") } });
      continue;
    }
    entries.push({
      face, rect, radius,
      height: face === "flat" ? 0 : face === "raised" || face === "knob" ? level(element, "raised") : level(element, "well"),
      material: materialFor(element, face),
      finish: face === "raised" && element.matches("button, [role='button'], .ug-button, .ug-segmented__key") && element.getAttribute("data-strata-finish") !== "off",
      state,
    });
  }
  // The outset reaches the farthest shadow: the offset plus the softness of the tallest caster, hovered.
  const elevation = (tokens.number("light.elevation", 41) * Math.PI) / 180;
  const top = (entry: SceneEntry) => (isSceneObject(entry) ? (entry.base ?? 0) + (entry.object === "well" ? 0 : entry.height) : entry.height);
  // Hover multiplies a primitive's height, and raises an object's cap by a quarter of its height.
  const tallest = Math.max(...entries.map(entry => top(entry) * (isSceneObject(entry) ? 1.25 : tokens.number("state.hoverHeight", 1.6))));
  const shadowReach = Math.min(128, Math.ceil(tallest / Math.tan(elevation) + 1.5 * tallest + 1));
  // A panel with lights draws at least the emitters' outset (48 px), so a lamp near its edge lights the page past it.
  const reach = emitters.length ? Math.max(shadowReach, EMITTER_OUTSET) : shadowReach;
  const settings = {
    extent: { width, height },
    outset: { top: reach, right: reach, bottom: reach, left: reach },
    backdrop: tokens.colour("stage"),
    light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) },
    bevel: { width: tokens.number("bevel.width", 6), gain: tokens.number("bevel.gain", 0.55), profile: (tokens.raw("bevel.profile") || "quarter-round") as StrataScene["bevel"]["profile"] },
    shadow: { strength: tokens.number("shadow.strength", 0.24) },
    interior: { max: Math.min(0.1, tokens.number("interior.max", 0.04)) },
    state: { hoverHeight: tokens.number("state.hoverHeight", 1.6), pressHeight: tokens.number("state.pressHeight", 0.25),
      hoverLift: tokens.number("state.hoverLift", 0.04), pressSink: tokens.number("state.pressSink", 0.06) },
    focus: { colour: tokens.colour("accent"), width: tokens.number("focus.width", 3), offset: tokens.number("focus.offset", 0.5) },
    materials,
  };
  // The lights of the panel's lenses, with the text they must not wash out (the guard, design language section 3).
  const lights = emitters.length ? { emitters, protected: protectedRects(panel, rects), feather: Math.max(...[...lamps.values(), ...segmentInfos.values()].map(info => info.feather)) } : undefined;
  if (instrumentLayer) {
    return instrumentScene(panel, options, { settings, entries: entries as ScenePrimitive[], knobs, faders, switches, keys, plates, found: mine, displays: mineDisplays, tabs: mineTabs,
      states, materialFor, tokens, reach, lamps, instrumentLamps, lights, instrumentMeters, meterInfos, segmentInfos, instrumentIndicators, rects });
  }
  if (!entries.some(isSceneObject)) {
    return { scene: lights ? { format: "strata-scene", version: 4, ...settings, primitives: entries as ScenePrimitive[], ...lights }
      : { format: "strata-scene", version: 1, ...settings, primitives: entries } };
  }
  // The camera (design language section 2): centred on the stage, at D = max(camera.distance, r · h / taper + h),
  // with r the stage's half-diagonal, so every solid keeps the taper rule wherever its panel sits.
  const outer = rects.rect(panel), stage = rects.rect(options.stage ?? panel.parentElement ?? panel);
  const scale = outer.width / Math.max(panel.offsetWidth, 1) || 1;
  const steepest = Math.max(0, ...entries.filter(isSceneObject).filter(entry => entry.taper).map(entry => entry.height / entry.taper!));
  const highest = Math.max(0, ...entries.map(top));
  const distance = Math.max(tokens.number("camera.distance", 1600), Math.ceil(Math.hypot(stage.width, stage.height) / 2 / scale * steepest + highest + 1));
  return { scene: {
    format: "strata-scene", version: lights ? 4 : options.environment ? 3 : 2, ...(options.environment ? { environment: options.environment } : {}),
    camera: { distance, vanish: [(stage.left + stage.width / 2 - outer.left) / scale, (stage.top + stage.height / 2 - outer.top) / scale] },
    ...settings, primitives: entries, ...lights,
  } as StrataScene | StrataLightScene };
}
