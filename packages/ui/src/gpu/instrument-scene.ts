/**
 * The Instrument scene of a panel (`instrumentScene`): its knobs, faders, switches, lamps, meters, plates, displays, keys, pads, wheels, rotary
 * selectors and push buttons as objects of parts, over the face's relief primitives. Called by `scene-extract.ts` with what its faces loop found.
 */
import { type SceneFace, type ScenePrimitive, type StrataScene } from "../tokens/scene.ts";
import { liveStrataMeter } from "../dom/meter.ts";
import { pushHeight, pushMaterialsOf, pushObject } from "./instrument-push.ts";
import { addBankKey, addBankPlinth, type BankScene } from "./instrument-bank.ts";
import { followSpring } from "./instrument-rotary.ts";
import { pushPosition } from "../shared/push-button.ts";
import { rotaryFraction } from "../shared/rotary-selector.ts";
import { lampHeight, lampMaterialsOf, lampObject, lensMaterial } from "./instrument-lamp.ts";
import type { LampEmitter } from "../shared/lamp.ts";
import { padKeypadObjects } from "./pad-keypad.ts";
import { meterBarObject, meterDialObject, meterHeight, meterMaterials } from "./instrument-meter.ts";
import { meterSprings } from "../shared/meter.ts";
import { wave3Objects } from "./wave3.ts";
import type { StudioTokens } from "../tokens/instrument.ts";
import { advanceSpring, depthScale, INSTRUMENT_CAMERA, keyObject, knobObject, knobSprings, premiumMaterials, profileKey, type InstrumentObject,
  type InstrumentProfile, type InstrumentRecipe } from "./instrument.ts";
import { characterMaterials } from "./instrument-character.ts";
import { faderMaterials, faderObject, faderParts, faderSpring } from "./instrument-fader.ts";
import { wheelHeight, wheelObject } from "./instrument-wheel.ts";
import { switchHeight, switchMaterials, switchObject } from "./instrument-switch.ts";
import { plateMargin, plateMaterials, plateObject, plateParts, plateTokenDefaults } from "./instrument-plate.ts";
import type { StrataSwitchForm } from "../shared/switch-forms.ts";
import { bezelCaster, displayHeight, displayMaterials, displayObject } from "./instrument-display.ts";
import { tabPosition, tabState } from "./tabs-forms.ts";
import { createKeyRegistry, INSTRUMENT_KEY_BODY_MATERIALS, INSTRUMENT_PUSH_MATERIALS, type StrataGpuDiagnostics } from "./instrument-keys.ts";
import { createRectCache, hex, radiiOf, radiusOf, reader, reducedMotion, type RectCache } from "./read.ts";
import type { FoundDisplays, FoundPushes, FoundTabs, LampInfo, MeterInfo, PlateInfo, StrataInstrumentScene, StrataSceneOptions } from "./scene-model.ts";

/**
 * A knob's diameter to half a px: the CSS sizes are even px, and a layer that moves (a Dialog entering through depth) reports them with float noise, which
 * would make a new knob profile, and so a rebuild of the layer, every frame.
 */
const halfPx = (value: number) => Math.round(value * 2) / 2;

/** What `instrumentScene` returns: the scene, and the report of its material count and its Relief keys (`StrataGpu.diagnostics`). */
export interface InstrumentSceneResult { scene: StrataInstrumentScene; report: StrataGpuDiagnostics }

/** What `strataScene`'s faces loop found for the Instrument scene (see `instrumentScene`). */
export interface InstrumentContext {
  settings: Omit<StrataScene, "format" | "version" | "primitives">;
  entries: ScenePrimitive[];
  knobs: Set<HTMLElement>; faders: Set<HTMLElement>; switches: Set<HTMLElement>; keys: HTMLElement[]; plates: PlateInfo[];
  /** The push buttons, rotary selectors and bank plinths, the displays and the rail Tabs found in this panel. */
  found: FoundPushes; displays: FoundDisplays; tabs: FoundTabs;
  /** The lamps and StatusLights at the Instrument level, every visible lens's info, and the panel's lights. */
  instrumentLamps: Set<HTMLElement>; lamps: Map<HTMLElement, LampInfo>;
  lights?: { emitters: LampEmitter[]; protected: [number, number, number, number][] | "extent"; feather: number };
  /** The Meters and Gauges at the Instrument level, every visible meter's info and every visible segment's. */
  instrumentMeters: Set<HTMLElement>; meterInfos: Map<HTMLElement, MeterInfo>; segmentInfos: Map<HTMLElement, LampInfo>;
  /** The indicator forms' lenses drawn as objects (their infos are in `segmentInfos`). */
  instrumentIndicators: Set<HTMLElement>;
  states: (element: Element) => { hover: boolean; pressed: boolean; focus: boolean; disabled: boolean };
  materialFor: (element: Element, face: SceneFace) => string; tokens: ReturnType<typeof reader>; reach: number;
  rects?: RectCache;
}

/**
 * The Instrument scene of a panel (design language section 16, `gpu/instrument.ts`): the face as the Relief level
 * draws it (its primitives), each knob at the Instrument level as the premium knob, its pointer turned by its spring,
 * each fader's carriage as the premium fader's, slid by its spring, and each button at the Objects level or above as a
 * key with a captured cap. Everything else stays a Relief primitive. The report comes back with the scene, not through shared state.
 */
export function instrumentScene(panel: HTMLElement, options: StrataSceneOptions, context: InstrumentContext): InstrumentSceneResult {
  const { settings, entries, tokens } = context;
  // Every key-like object registers its body here (`gpu/instrument-keys.ts`), so the scene can trim it to fit core's cap.
  const keyCaps = createKeyRegistry();
  const report = keyCaps.report;
  const materials: Record<string, InstrumentRecipe> = {};
  for (const [name, layers] of Object.entries(settings.materials)) {
    materials[name] = { base: { roughness: layers.base?.roughness ?? 1, metallic: layers.base?.metallic ?? 0 }, coat: { ...layers.coat }, emissive: { strength: layers.emissive?.strength ?? 0 } };
  }
  const profiles: Record<string, InstrumentProfile> = {};
  const profile = (name: string, shape: InstrumentProfile) => {
    const key = profileKey(name, shape);
    profiles[key] ??= shape;
    return key;
  };
  // A character on the page (`data-strata-character`) names the part materials; without one the premium tables stand.
  const character = characterMaterials(path => tokens.raw(path), tokens.colour("glowOn"));
  const springOf = (name: string, fallback: { stiffness: number; damping: number }) =>
    ({ stiffness: tokens.number(`spring.${name}.stiffness`, fallback.stiffness), damping: tokens.number(`spring.${name}.damping`, fallback.damping) });
  const use = (name: string) => { materials[name] ??= character?.[name] ?? premiumMaterials[name] ?? faderMaterials[name as keyof typeof faderMaterials] ?? switchMaterials[name as keyof typeof switchMaterials] ?? meterMaterials[name as keyof typeof meterMaterials] ?? plateMaterials[name as keyof typeof plateMaterials]; return name; };
  const rects = context.rects ?? createRectCache();
  const rectWithin = rects.within;
  const scale = depthScale(tokens.number("depth", 0.5)), raised = tokens.number("elevation.raised", 3);
  const outer = rects.rect(panel), stageBox = rects.rect(options.stage ?? panel.parentElement ?? panel);
  const zoom = outer.width / Math.max(panel.offsetWidth, 1) || 1;
  // What the parts' margins are sized for: the stage in panel px at rest, not as a panel motion scales the layer this frame.
  const restZoom = options.restZoom ?? zoom, stage = { width: stageBox.width / restZoom, height: stageBox.height / restZoom };
  const objects: InstrumentObject[] = [];
  const ids = new Set<string>(), idOf = (element: Element, prefix: string) => {
    let id = (element.id || `${prefix}-${objects.length + 1}`).slice(0, 64);
    while (ids.has(id)) id = `${id.slice(0, 60)}-${ids.size}`;
    ids.add(id);
    return id;
  };
  const now = options.now ?? performance.now(), instant = reducedMotion();
  /** Where a range input's value sits, 0–1, as its spring has it now (section 12): a uniform update, never a capture. */
  const follow = (input: HTMLInputElement | HTMLMeterElement, constants: { stiffness: number; damping: number }, live?: number) => {
    const min = Number.parseFloat(String(input.min)) || 0, max = Number.isFinite(Number.parseFloat(String(input.max))) ? Number.parseFloat(String(input.max)) : 100;
    const target = max > min ? Math.min(1, Math.max(0, ((live ?? Number(input.value)) - min) / (max - min))) : 0;
    if (!options.springs) return target;
    let spring = options.springs.get(input);
    if (!spring || instant) { spring = { t: target, v: 0, time: now }; options.springs.set(input, spring); }
    else {
      // A spring at rest starts one frame back, so the first frame after a change already moves.
      if (spring.v === 0 && spring.t === target) spring.time = now;
      else if (spring.v === 0 && now - spring.time > 50) spring.time = now - 16;
      if (!advanceSpring(spring, target, now, constants)) options.moving?.add(input);
    }
    return spring.t;
  };
  let tallest = 0;
  for (const root of context.knobs) {
    const input = root.querySelector<HTMLInputElement>(".ug-knob__input"), skirt = root.querySelector(".ug-knob__skirt"), cap = root.querySelector(".ug-knob__cap");
    if (!input || !skirt || !cap || objects.length + entries.length >= 255) continue;
    // The pointer follows the value on its spring.
    const t = follow(input, root.matches(".ug-knob--detented") ? springOf("detent", knobSprings.detent) : springOf("knob", knobSprings.knob));
    const state = context.states(skirt);
    const sweep = reader(root).number("knob.sweep", 270);
    objects.push(knobObject({ id: idOf(input, "knob"), box: rectWithin(input, panel), skirt: halfPx(rectWithin(skirt, panel)[2]), cap: halfPx(rectWithin(cap, panel)[2]), t, sweep, scale,
      state: { hover: state.hover, disabled: state.disabled }, relief: { height: raised, material: use("knobCap") },
      ...(tokens.raw("knob.pointer.width") ? { pointerWidth: tokens.number("knob.pointer.width", 2.2) } : {}),
      ...(options.parts?.knobCap ? { customCap: options.parts.knobCap } : {}) }, profile));
    for (const name of ["knobSkirt", "knobChamfer", "knobInk"]) use(name);
    options.domes?.add(skirt); options.domes?.add(cap);
    tallest = Math.max(tallest, options.parts?.knobCap ? 2.5 * scale + options.parts.knobCap.bounds.high[2] + 1 : (2.5 + 16 + 1.2) * scale);
  }
  const light = { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) };
  for (const root of context.faders) {
    const input = root.querySelector<HTMLInputElement>(".ug-fader__input"), slot = root.querySelector(".ug-fader__slot"), carriage = root.querySelector(".ug-fader__carriage");
    if (!input || !slot || !carriage || objects.length + entries.length >= 255) continue;
    // The carriage slides with the value on `spring.fader`; the slot stays a groove and the scale captured on the face.
    const t = follow(input, springOf("fader", faderSpring));
    const state = context.states(carriage), box = rectWithin(input, panel), slotBox = rectWithin(slot, panel);
    if (box[2] <= 0 || box[3] <= 0 || slotBox[2] <= 0 || slotBox[3] <= 0) continue;
    // A thumbwheel (the Slider's `wheel` form): the roller stays in the slot and rolls under the value; its ridges are the part's geometry (`instrument-wheel.ts`).
    if (root.matches(".ug-fader--wheel")) {
      const read = reader(root);
      objects.push(wheelObject({ id: idOf(input, "wheel"), box, slot: slotBox, t, scale, light, sweep: read.number("wheel.sweep", 150), ridges: read.number("wheel.ridges", 12),
        state: { hover: state.hover, disabled: state.disabled }, relief: { rect: rectWithin(carriage, panel), height: raised, material: use("faderCap") } }, profile));
      use("knobSkirt"); use("knobInk");
      options.domes?.add(carriage);
      tallest = Math.max(tallest, wheelHeight(scale));
      continue;
    }
    const vertical = !root.matches(".ug-fader--horizontal");
    // The carriage's caster is capped where its shadow would leave the box (full depth), so the shadow stays in it.
    objects.push(faderObject({ id: idOf(input, "fader"), box, slot: slotBox, vertical, t, scale, light, state: { hover: state.hover, disabled: state.disabled },
      relief: { rect: rectWithin(carriage, panel), height: raised, material: use("faderCap") } }, profile));
    for (const name of ["faderChamfer", "faderInk"]) use(name);
    options.domes?.add(carriage);
    tallest = Math.max(tallest, faderParts(vertical, scale).carriage.height + 0.13);
  }
  for (const root of context.switches) {
    const input = root.querySelector<HTMLInputElement>(":scope > .ug-switch__input"), part = root.querySelector(".ug-switch__block, .ug-switch__bezel, .ug-switch__plate, .ug-switch__nut");
    if (!input || !part || objects.length + entries.length >= 255) continue;
    const box = rectWithin(input, panel), form = root.getAttribute("data-strata-form") as StrataSwitchForm;
    if (box[2] <= 0 || box[3] <= 0) continue;
    // The throw's position as the CSS transition has it this frame (`--strata-switch-t`, on the form's spring), the same
    // number the Relief and Objects levels follow; the checked state where the stylesheet is absent.
    const read = Number.parseFloat(getComputedStyle(root).getPropertyValue("--strata-switch-t"));
    const t = Math.min(1, Math.max(0, Number.isFinite(read) ? read : input.checked ? 1 : 0)), state = context.states(part);
    // The wall plate is gunmetal on a dark faceplate.
    const [red = 1, green = 1, blue = 1] = [1, 3, 5].map(at => Number.parseInt(tokens.colour("panel").slice(at, at + 2), 16) / 255);
    const object = switchObject({ id: idOf(input, "switch"), form, box, t, checked: input.checked, scale, light, dark: 0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.4,
      state: { hover: state.hover, disabled: state.disabled }, relief: { rect: rectWithin(part, panel), height: raised, material: use("switchCap") } }, profile);
    objects.push(object as unknown as InstrumentObject);
    for (const switchPart of object.parts) use(switchPart.material);
    tallest = Math.max(tallest, switchHeight(form, scale));
  }
  // Lamps and LEDs: a polished bezel and a glass lens whose emitter (index `info.index`) is lit by `--strata-lit`, read this
  // frame. The parts never depend on the state, so a toggle or a blink changes the emitter alone: no rebuild, no capture.
  const opaque = typeof matchMedia === "function" && matchMedia("(prefers-reduced-transparency: reduce)").matches;
  for (const root of context.instrumentLamps) {
    const info = context.lamps.get(root), part = root.querySelector(".ug-lamp__bezel, .ug-status-light__lens");
    if (!info || !part || objects.length + entries.length >= 255 || info.box[2] <= 0 || info.box[3] <= 0) continue;
    const state = context.states(part), bezel = root.querySelector(".ug-lamp__bezel") ?? root.querySelector(".ug-status-light__lens")!;
    const input = { id: idOf(info.control.id ? info.control : root, info.kind), kind: info.kind, box: info.box, lens: info.lens, scale, role: info.role, emitter: info.index, opaque,
      state: { hover: state.hover, disabled: state.disabled }, light, relief: { rect: rectWithin(bezel, panel), height: raised } };
    objects.push(lampObject(input, profile) as unknown as InstrumentObject);
    Object.assign(materials, lampMaterialsOf(input));
    tallest = Math.max(tallest, lampHeight(info.kind, info.lens, scale));
  }
  // The indicator forms' lenses: a glass LED lens each, its emitter (index `info.index`) lit by the `--strata-lit` read this frame, so a chase, a
  // hover preview or a value changes the emitter alone: no rebuild, no capture.
  for (const lens of context.instrumentIndicators) {
    const info = context.segmentInfos.get(lens);
    if (!info || objects.length + entries.length >= 255 || info.box[2] <= 0 || info.box[3] <= 0) continue;
    const state = context.states(lens), place = rectWithin(lens, panel);
    const input = { id: idOf(info.control.id ? info.control : lens, "led"), kind: "led" as const, box: info.box, lens: info.lens, centre: [place[0] + place[2] / 2, place[1] + place[3] / 2] as [number, number], scale, role: info.role, emitter: info.index, opaque,
      state: { hover: state.hover, disabled: state.disabled }, light, relief: { rect: place, height: raised } };
    objects.push(lampObject(input, profile) as unknown as InstrumentObject);
    Object.assign(materials, lampMaterialsOf(input));
    tallest = Math.max(tallest, lampHeight("led", info.lens, scale));
  }
  // Meters and Gauges: a bar is a glass window and an LED lens per segment (lit by its emitter, so the parts never depend on the
  // value); a needle meter or gauge is a window, a needle turned by its value's place on its spring, and its hub (a gauge: a bezel).
  for (const root of context.instrumentMeters) {
    const info = context.meterInfos.get(root), windowElement = root.querySelector<HTMLElement>(".ug-meter__window");
    if (!info || !windowElement || objects.length + entries.length >= 255) continue;
    const pane = rectWithin(windowElement, panel), paneRadius = radiusOf(windowElement, pane[2]);
    if (pane[2] <= 0 || pane[3] <= 0) continue;
    const id = idOf(info.native.id ? info.native : root, "meter");
    if (info.form === "bar") {
      const segments = [...root.querySelectorAll<HTMLElement>(".ug-meter__segment")].flatMap(element => {
        const segment = context.segmentInfos.get(element), emitter = segment && context.lights?.emitters[segment.index];
        return segment && emitter ? [{ centre: [emitter.position[0], emitter.position[1]] as [number, number], lens: segment.lens, emitter: segment.index,
          material: opaque ? lensMaterial({ role: segment.role, opaque }) : "meterGlass", role: segment.role }] : [];
      });
      if (!segments.length) continue;
      // The glass pane covers the printed scale under the LEDs (its text is exact), not the LEDs: core's glass parts do not write depth,
      // so a pane over an opaque capture would hide the lenses and the light of the lit ones.
      const scaleElement = root.querySelector<HTMLElement>(".ug-meter__scale"), strip = scaleElement && rectWithin(scaleElement, panel);
      const glass: [number, number, number, number] = strip ? [pane[0] + 4, strip[1] - 2, pane[2] - 8, pane[1] + pane[3] - 4 - (strip[1] - 2)] : pane;
      objects.push(meterBarObject({ id, box: info.box, window: glass, windowRadius: strip ? 4 : paneRadius, scale, segments, opaque, relief: { height: raised, material: use("meterGlass") } }, profile) as unknown as InstrumentObject);
      use("meterGlass");
      for (const segment of segments) if (opaque) Object.assign(materials, lampMaterialsOf({ kind: "led", role: segment.role, opaque }));
      tallest = Math.max(tallest, meterHeight("bar", segments[0]!.lens, scale));
    } else {
      const needle = root.querySelector<HTMLElement>(".ug-meter__needle"), hub = root.querySelector<HTMLElement>(".ug-meter__hub"), bezel = root.querySelector<HTMLElement>(".ug-meter__bezel");
      if (!needle || !hub) continue;
      const pivotBox = rectWithin(hub, panel), dial = info.form === "dial";
      // The needle's reach from the pivot is the CSS blade less its 12 px tail; it turns on `spring.meter` or `spring.gauge`.
      const length = Number.parseFloat(getComputedStyle(needle).height) - 12, sweep = reader(root).number(dial ? "gauge.sweep" : "meter.sweep", dial ? 240 : 100);
      const t = follow(info.native, dial ? meterSprings.gauge : meterSprings.meter, liveStrataMeter(info.native));
      if (!(length > 4) || pivotBox[2] <= 0) continue;
      objects.push(meterDialObject({ id, box: info.box, window: pane, windowRadius: paneRadius, ...(dial && bezel ? { bezel: rectWithin(bezel, panel) } : {}), pivot: [pivotBox[0] + pivotBox[2] / 2, pivotBox[1] + pivotBox[3] / 2],
        length, sweep, t, scale, relief: { height: raised, material: use("knobSkirt") } }, profile) as unknown as InstrumentObject);
      for (const name of ["knobSkirt", "knobCap", "knobInk", "meterGlass"]) use(name);
      options.domes?.add(needle);
      tallest = Math.max(tallest, meterHeight(info.form, 0, scale));
    }
  }
  // Plates and trays: a rim or a wall of parts inside each element's box, rising with a Dialog's or Drawer's motion.
  const panelColour = tokens.colour("panel"), [pr = 1, pg = 3, pb = 5] = [1, 3, 5].map(at => Number.parseInt(panelColour.slice(at, at + 2), 16) / 255);
  const dark = 0.2126 * pr + 0.7152 * pg + 0.0722 * pb < 0.4;
  const plateTokens = { rim: tokens.number("plate.rim", plateTokenDefaults.rim), height: tokens.number("plate.height", plateTokenDefaults.height), chamfer: tokens.number("plate.chamfer", plateTokenDefaults.chamfer),
    wall: tokens.number("plate.wall", plateTokenDefaults.wall), slope: tokens.number("plate.slope", plateTokenDefaults.slope) };
  for (const plate of context.plates) {
    if (objects.length + entries.length >= 255) break;
    const box = plate.element === panel ? [0, 0, panel.offsetWidth, panel.offsetHeight] as [number, number, number, number] : rectWithin(plate.element, panel);
    const parts = plateParts(plate.form, scale, plateTokens);
    // Room for the margin, the part and some of the face inside it; a smaller element stays a Relief slab or well.
    if (Math.min(box[2], box[3]) < 2 * (plateMargin(plate.form, scale, stage, plateTokens) + parts.width) + 8) continue;
    const state = context.states(plate.element), name = plate.form === "plate" ? (dark ? "plateEdgeDark" : "plateEdge") : dark ? "trayWallDark" : "trayWall";
    objects.push(plateObject({ id: idOf(plate.element, plate.form), box, radii: radiiOf(plate.element, box[2]), form: plate.form, t: options.rise ?? 1, rises: plate.rises, ...(plate.open ? { open: plate.open } : {}),
      scale, stage, dark, disabled: state.disabled, tokens: plateTokens,
      relief: { height: plate.form === "plate" ? raised : tokens.number("elevation.well", 2), material: context.materialFor(plate.element, plate.form === "plate" ? "raised" : "well") } }, profile) as unknown as InstrumentObject);
    use(name);
    tallest = Math.max(tallest, parts.height + 0.5);
  }
  // Displays: a polished bezel and a glass pane over the window (the printed text is exact under it); the backlight is the emitters, lit by
  // `--strata-lit`, so the parts never depend on the state and a toggle is a uniform write.
  for (const root of context.displays.instrument) {
    const info = context.displays.infos.get(root), bezel = root.querySelector<HTMLElement>(".ug-display__bezel"), pane = root.querySelector<HTMLElement>(".ug-display__window");
    if (!info || !bezel || !pane || objects.length + entries.length >= 255) continue;
    const bezelBox = rectWithin(bezel, panel), bezelRadius = radiusOf(bezel, bezelBox[2]), paneRadius = radiusOf(pane, info.pane[2]), displayTokens = reader(root);
    if (bezelBox[2] <= 0 || bezelBox[3] <= 0) continue;
    const caster = bezelCaster(bezelBox, info.box, bezelRadius, scale, light);
    objects.push(displayObject({ id: idOf(info.native.id ? info.native : root, "display"), box: info.box, bezel: bezelBox, bezelRadius, window: info.pane, windowRadius: paneRadius, scale,
      ...(info.finish ? { finish: { band: displayTokens.number("display.finish.band", 0.3), horizon: displayTokens.number("display.finish.horizon", 0.25) } } : {}), opaque, ...(caster ? { caster } : {}),
      relief: { height: raised, material: "displayBezel" } }, profile) as unknown as InstrumentObject);
    for (const name of ["displayBezel", "displayGlass"] as const) materials[name] ??= displayMaterials[name];
    tallest = Math.max(tallest, displayHeight(scale));
  }
  // Keys on a plinth (`gpu/instrument-bank.ts`): one construction for a RadioGroup's bank, a SegmentedControl's latching form and a rail Tabs, each component's
  // mapping naming its plinth, its keys and their LEDs. The rail Tabs: the plinth is the tablist itself (no room round it, so flush), each tab a key with its LED.
  const bank: BankScene = { objects, entries, materials, registry: keyCaps, layers: settings.materials, profile, light, scale, opaque, raised, use, room: () => objects.length + entries.length < 255 };
  const rails = context.tabs;
  for (const list of rails.lists) {
    const box = rectWithin(list, panel);
    tallest = Math.max(tallest, addBankPlinth(bank, { id: idOf(list, "rail"), box, plinth: box, radius: radiusOf(list, box[2]), state: { hover: false, pressed: false, disabled: false }, flush: { stage } }));
  }
  for (const tab of rails.keys) {
    const cap = tab.querySelector<HTMLElement>(".ug-tab__cap"), led = tab.querySelector<HTMLElement>(".ug-tab__led");
    if (!cap) continue;
    const box = rectWithin(tab, panel), capBox = rectWithin(cap, panel);
    if (box[2] <= 0 || box[3] <= 0 || capBox[2] <= 0 || capBox[3] <= 0) continue;
    const info = led ? context.segmentInfos.get(led) : undefined, state = tabState(tab), capRadius = radiusOf(cap, capBox[2]);
    // The throw's position as the CSS transition has it this frame (`--strata-push-t`: 0.45 selected, 1 held), the number the other levels follow.
    const t = tabPosition(Number.parseFloat(getComputedStyle(tab).getPropertyValue("--strata-push-t")), state);
    addBankKey(bank, { element: tab, id: idOf(tab, "tab"), box, cap: capBox, capRadius, boxRadius: 0, ...(led && info ? { led: rectWithin(led, panel), emitter: info.index } : {}), role: info?.role ?? "#ff9228",
      colour: hex(getComputedStyle(cap).backgroundColor), capMaterial: context.materialFor(cap, "raised"), t, state, onPlinth: true, relief: { rect: capBox, radius: capRadius } });
  }
  // Pads and keypads (`gpu/instrument-pad.ts`): a pad's glass rim with its emitter, body and captured cap; a keypad's plinth and, per key, a body and a captured cap.
  const padded = padKeypadObjects(panel, { scale, light, raised, opaque, profile, materials, layers: settings.materials, materialFor: context.materialFor, use, idOf, room: () => objects.length + entries.length < 255,
    helpers: { hex, reader, rectWithin, radiusOf }, domes: options.domes, entries });
  objects.push(...padded.objects);
  tallest = Math.max(tallest, padded.tallest);
  for (const element of context.keys) {
    if (objects.length + entries.length >= 255) break;
    const colour = hex(getComputedStyle(element).backgroundColor), name = `key ${colour}`;
    const box = rectWithin(element, panel), state = context.states(element), height = 5 * scale;
    // A body per colour (the button's own face colour, in its material's roughness), within core's 16 materials.
    const key = materials[name] || Object.keys(materials).length < INSTRUMENT_KEY_BODY_MATERIALS
      ? keyObject({ id: idOf(element, "key"), box, radius: radiusOf(element, box[2]), material: name, height, travel: 2.5 * scale, pressed: state.pressed,
        state: { hover: state.hover, pressed: state.pressed, disabled: state.disabled }, stage, relief: { height: raised, material: use("keyCap") } }, profile)
      : undefined;
    if (!key) { keyCaps.keyAtRelief(element); entries.push({ face: "raised", rect: box, radius: radiusOf(element, box[2]), height: raised, material: context.materialFor(element, "raised"), state }); continue; }
    const layers = settings.materials[context.materialFor(element, "raised")];
    materials[name] ??= { base: { colour, roughness: layers?.base?.roughness ?? 0.45, metallic: layers?.base?.metallic ?? 0 }, coat: { ...layers?.coat } };
    objects.push(key);
    keyCaps.registerKeyBody({ element, object: key, name, height: height + 1, relief: { face: "raised", rect: box, radius: radiusOf(element, box[2]), height: raised, material: context.materialFor(element, "raised"), state } });
  }
  // The JogWheel's wheel and the PatchPoint's jack (`gpu/wave3.ts`): parts on the knob's spring and `spring.patch`.
  const wave3 = wave3Objects(panel, { now, instant, springs: options.springs, moving: options.moving, scale, light, raised, room: () => objects.length + entries.length < 255,
    rectOf: part => rectWithin(part, panel), states: context.states, idOf, profile, materials });
  objects.push(...wave3.objects);
  tallest = Math.max(tallest, wave3.tallest);
  // Rotary selectors and push buttons (`gpu/instrument-rotary.ts`, `gpu/instrument-push.ts`). A rotary selector: the knob's parts, the pointer turned to the
  // selected option on `spring.detent` (one detent per option). A push button: a polished bezel, a glass ring with its emitter, the cap on the
  // CSS throw (`--strata-push-t`), and a latching button's LED.
  const mine = context.found;
  for (const root of mine.rotaries) {
    // A Select's selector has its select to follow; a RadioGroup's (`.ug-rotary--group`) has its dial's box and the checked radio (the cap rests at the first position when none is).
    const select = root.querySelector<HTMLSelectElement>(".ug-rotary__select"), skirt = root.querySelector(".ug-rotary__skirt"), cap = root.querySelector(".ug-rotary__cap");
    const radios = select ? [] : [...root.querySelectorAll<HTMLInputElement>(".ug-rotary__radio")], host = select ?? (radios.length ? root.querySelector<HTMLElement>(".ug-rotary__dial") : null);
    if (!host || !skirt || !cap || objects.length + entries.length >= 255) continue;
    const box = rectWithin(host, panel);
    if (box[2] <= 0 || box[3] <= 0) continue;
    const index = select ? Math.max(0, select.selectedIndex) : Math.max(0, radios.findIndex(radio => radio.checked)), count = select ? select.options.length : radios.length;
    const t = followSpring(options.springs, options.moving, host, rotaryFraction(index, count), knobSprings.detent, now, instant);
    const state = context.states(skirt);
    objects.push(knobObject({ id: idOf(select ?? root.closest("fieldset") ?? host, "rotary"), box, skirt: rectWithin(skirt, panel)[2], cap: rectWithin(cap, panel)[2], t, sweep: reader(root).number("knob.sweep", 270), scale,
      state: { hover: state.hover, disabled: state.disabled || (!select && !!root.closest("fieldset:disabled")) }, relief: { height: raised, material: use("knobCap") } }, profile));
    for (const name of ["knobSkirt", "knobChamfer", "knobInk"]) use(name);
    options.domes?.add(skirt); options.domes?.add(cap);
    tallest = Math.max(tallest, (2.5 + 16 + 1.2) * scale);
  }
  // A bank's plinths first, then its keys: the group's native box holds the plinth and its shadow.
  for (const plinth of mine.banks) {
    const group = plinth.closest<HTMLElement>("fieldset") ?? plinth, box = rectWithin(group, panel), at = rectWithin(plinth, panel), state = context.states(plinth);
    tallest = Math.max(tallest, addBankPlinth(bank, { id: idOf(group, "bank"), box, plinth: at, radius: radiusOf(plinth, at[2]), state: { hover: state.hover, pressed: false, disabled: state.disabled } }));
  }
  for (const root of mine.instrumentPushes) {
    const info = mine.pushes.get(root), bezel = root.querySelector<HTMLElement>(".ug-push__bezel"), ring = root.querySelector<HTMLElement>(".ug-push__ring"), cap = root.querySelector<HTMLElement>(".ug-push__cap");
    const led = root.querySelector<HTMLElement>(".ug-push__led");
    if (!info || !cap || (!info.latch && (!bezel || !ring)) || objects.length + entries.length >= 255) continue;
    const box = rectWithin(root, panel), state = context.states(cap);
    if (box[2] <= 0 || box[3] <= 0) continue;
    const style = getComputedStyle(root), colour = hex(getComputedStyle(cap).backgroundColor), name = `key ${colour}`;
    const input = info.latch ? root.querySelector<HTMLInputElement>(":scope > input") : null;
    const disabled = input ? input.disabled : root.matches(":disabled, [aria-disabled='true']");
    // The throw's position as the CSS transition has it this frame, the same number the Relief and Objects levels follow. (A disabled
    // latching key keeps its latched place: a selected disabled radio is still the one that is down.)
    const read = Number.parseFloat(style.getPropertyValue("--strata-push-t"));
    const t = Math.min(1, Math.max(0, input ? (Number.isFinite(read) ? read : input.checked ? 0.45 : 0) : disabled ? 0 : Number.isFinite(read) ? read : pushPosition({ held: root.matches(":active:not([data-strata-down='false']), [data-strata-down='true']"), latched: root.getAttribute("aria-pressed") === "true", disabled })));
    // A bank key stands on its plinth: the keys-on-a-plinth construction (`gpu/instrument-bank.ts`), the Tabs' rail's too.
    if (info.latch && root.closest(".ug-bank__plinth")) {
      const capBox = rectWithin(cap, panel), boxRadius = radiusOf(root, box[2]);
      addBankKey(bank, { element: root, id: idOf(input?.id ? input : root, "push"), box, cap: capBox, capRadius: radiusOf(cap, capBox[2]), boxRadius, ...(led && info.led !== undefined ? { led: rectWithin(led, panel), emitter: info.led } : {}),
        role: info.role, colour, capMaterial: context.materialFor(cap, "raised"), t, state, onPlinth: true, relief: { rect: box, radius: boxRadius } });
      for (const part of [root, led]) if (part) options.domes?.add(part);
      continue;
    }
    if (!materials[name] && Object.keys(materials).length >= INSTRUMENT_PUSH_MATERIALS) { keyCaps.keyAtRelief(root); entries.push({ face: "raised", rect: box, radius: radiusOf(root, box[2]), height: raised, material: context.materialFor(cap, "raised"), state }); continue; }
    const layers = settings.materials[context.materialFor(cap, "raised")];
    materials[name] ??= { base: { colour, roughness: layers?.base?.roughness ?? 0.45, metallic: layers?.base?.metallic ?? 0 }, coat: { ...layers?.coat } };
    const bezelBox = bezel ? rectWithin(bezel, panel) : undefined;
    const ringBox = ring && info.ring !== undefined ? rectWithin(ring, panel) : undefined;
    const capBox = rectWithin(cap, panel);
    const pushInput = { id: idOf(input?.id ? input : root, "push"), form: info.form, box, ...(bezelBox ? { bezel: bezelBox } : {}), ...(ringBox ? { ring: ringBox } : {}), cap: capBox,
      ...(led && info.led !== undefined ? { led: rectWithin(led, panel) } : {}),
      ...(info.latch ? { radii: { box: radiusOf(root, box[2]), cap: radiusOf(cap, capBox[2]), ...(bezel && bezelBox ? { bezel: radiusOf(bezel, bezelBox[2]) } : {}), ...(ring && ringBox ? { ring: radiusOf(ring, ringBox[2]) } : {}) } } : {}),
      scale, role: info.role, emitters: { ...(info.ring !== undefined ? { ring: info.ring } : {}), ...(info.led !== undefined ? { led: info.led } : {}) }, t, material: name, opaque,
      state: { hover: state.hover, pressed: state.pressed, disabled: state.disabled }, light, relief: { height: raised, material: use("keyCap") } };
    objects.push(pushObject(pushInput, profile) as unknown as InstrumentObject);
    Object.assign(materials, pushMaterialsOf(pushInput));
    for (const part of [root, bezel, ring, led]) if (part) options.domes?.add(part);
    tallest = Math.max(tallest, pushHeight(scale));
  }
  const elevation = (tokens.number("light.elevation", 41) * Math.PI) / 180;
  // The lamps' and push buttons' materials come after the key bodies, so a scene can still pass core's cap (which draws the whole layer at Relief):
  // the later colours' keys become Relief keys until it fits, and the diagnostics say which. The remaining bodies set the reach.
  tallest = Math.max(tallest, keyCaps.trim({ objects, entries, materials }));
  const reach = Math.min(128, Math.max(context.reach, Math.ceil(tallest / Math.tan(elevation) + 1.5 * tallest + 1)));
  // The application's character names the room (`studio.*`, declared on the root only); without one the defaults stand.
  const studio = Object.fromEntries((["key", "keyRadius", "fill", "front", "strip", "floor", "ceiling"] as const)
    .flatMap(key => (tokens.raw(`studio.${key}`) ? [[key, tokens.number(`studio.${key}`)] as const] : []))) as Partial<StudioTokens>;
  report.materials.count = Object.keys(materials).length;
  const scene: StrataInstrumentScene = {
    ...settings, format: "strata-scene", version: 4, kind: "instrument",
    outset: { top: reach, right: reach, bottom: reach, left: reach },
    camera: { distance: Math.max(INSTRUMENT_CAMERA, tokens.number("camera.distance", 1600)),
      vanish: [(stageBox.left + stageBox.width / 2 - outer.left) / zoom, (stageBox.top + stageBox.height / 2 - outer.top) / zoom] },
    environment: { source: "studio", strength: Math.min(3, Math.max(0, tokens.number("environment.intensity", 1))),
      ...(Object.keys(studio).length ? { studio } : {}) },
    light: { ...settings.light, intensity: 1.6 },
    materials, primitives: entries, profiles, objects,
    ...(context.lights ?? {}),
  };
  return { scene, report };
}
