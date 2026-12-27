/** The types, and the level ladder, that the scene builders and the attach loop share (re-exported from `gpu/index.ts`). */
import type { StrataScene, ScenePrimitive } from "../tokens/scene.ts";
import type { EnvironmentMap } from "../tokens/stage.ts";
import type { StudioTokens } from "../tokens/instrument.ts";
import type { CustomPartSource, InstrumentObject, InstrumentProfile, InstrumentRecipe, KnobSpring } from "./instrument.ts";
import type { PeakState } from "../shared/meter.ts";
import type { LampEmitter } from "../shared/lamp.ts";
import type { LampKind } from "./instrument-lamp.ts";
import type { PlateForm, PlateOpen } from "./instrument-plate.ts";

/** A presentation level (design language section 16). */
export type StrataLevel = "relief" | "objects" | "instrument" | "scene";

/** What a caller may override in a panel's scene. */
export interface StrataSceneOptions {
  /** The panel's own height, in CSS px, instead of its elevation (panel motion carries it through depth). */
  height?: number;
  /** The level where neither the panel, its components nor a scope around them set one; `relief` by default. */
  level?: StrataLevel;
  /** The stage the camera is centred on (the Underglass root); the panel's parent by default. */
  stage?: Element;
  /** Collects the elements drawn as domes, whose own CSS paint the helper hides while GPU presents them. */
  domes?: Set<Element>;
  /** The highest level to present at (the adjust policy's cap); `scene` by default. */
  cap?: StrataLevel;
  /** An environment map for the objects to reflect: the scene becomes version 3. */
  environment?: EnvironmentMap;
  /**
   * At the Instrument level, each knob's spring (its pointer's position along the travel), kept between scenes; the
   * knobs whose spring is still moving are added to `moving`, so the caller builds another scene next frame.
   */
  springs?: WeakMap<Element, KnobSpring>;
  moving?: Set<Element>;
  /** A bar meter's held peak, kept between scenes (`ug-meter--peak`); the meters whose peak is still falling are added to `moving`. */
  peaks?: WeakMap<Element, PeakState>;
  /**
   * At the Instrument level, glBs for named parts of the built-in components (`parts: { knobCap }`, the plan's custom slot):
   * the part is replaced by core's custom part (`docs/archive/instrument-phase2.md`, item 5). Absent, every component
   * looks as it always did. While the file loads (and if it fails or does not fit its box) the part is not drawn.
   */
  parts?: { knobCap?: CustomPartSource };
  /** The time the springs advance to (ms, `performance.now()` by default). */
  now?: number;
  /** How far a Dialog's plate or a Drawer's tray stands out of the chassis now, 0–1 (the panel motion's eased progress; 1 at rest). */
  rise?: number;
  /**
   * The panel's zoom at rest (its box on the page over its layout width), while a panel motion scales it. The sizes of the parts come from it, so a
   * depth entry never changes a part's shape: a new shape rebuilds the layer, which shows its parts as Relief meanwhile. The zoom as measured by default.
   */
  restZoom?: number;
}

/** The levels from lowest to highest. */
export const strataLevels: readonly StrataLevel[] = ["relief", "objects", "instrument", "scene"];
export const lower = (a: StrataLevel, b: StrataLevel) => (strataLevels.indexOf(a) <= strataLevels.indexOf(b) ? a : b);
/** The level an element is presented at: its own `data-strata-level`, or the nearest scope's, or the default. */
export function strataLevel(element: Element, fallback: StrataLevel = "relief"): StrataLevel {
  const level = element.closest("[data-strata-level]")?.getAttribute("data-strata-level");
  return level === "relief" || level === "objects" || level === "instrument" || level === "scene" ? level : fallback;
}

/**
 * A version 4 scene of kind `relief` (Rendering Model 2D.1 and 2D.4), as the helper writes it for a panel with lights at
 * the Relief level (no camera) or the Objects level (a camera): the version 1 or 2 scene's fields, with the lights of its
 * lamps and LEDs (`emitters`), the text they must not wash out (`protected`) and the guard's `feather`.
 */
export interface StrataLightScene extends Omit<StrataScene, "version"> {
  version: 4;
  emitters: LampEmitter[];
  protected: [number, number, number, number][] | "extent";
  feather: number;
}

/**
 * A version 4 scene for core's `instrument` material (Rendering Model part 2D), as the helper writes it: the face's
 * relief primitives, and the knobs, keys, switches, lamps and LEDs as objects of parts, with the lights of the lenses.
 */
export interface StrataInstrumentScene extends Omit<StrataScene, "version" | "primitives" | "materials" | "environment" | "light"> {
  version: 4;
  kind: "instrument";
  camera: { distance: number; vanish: [number, number] };
  environment: { source: "studio"; strength: number; studio?: Partial<StudioTokens> };
  light: { azimuth: number; elevation: number; intensity: number };
  materials: Record<string, InstrumentRecipe>;
  primitives: ScenePrimitive[];
  profiles: Record<string, InstrumentProfile>;
  objects: InstrumentObject[];
  /** Present when the panel has a lens: its lights, the text they must not wash out, and the guard's feather. */
  emitters?: LampEmitter[];
  protected?: [number, number, number, number][] | "extent";
  feather?: number;
}

/** Whether a version 4 scene is for the `instrument` material (a lights-only scene is of kind `relief`). */
export const isInstrumentScene = (scene: { version: number; kind?: string }): scene is StrataInstrumentScene => scene.version === 4 && scene.kind === "instrument";

/** A visible lens now: what the Lamp and StatusLight parts need of it. */
export interface LampInfo {
  kind: LampKind;
  /** The role colour, `#rrggbb`, and how lit it is (`--strata-lit`, 0–1). */
  role: string;
  lit: number;
  /** The lens's diameter, and its place in the scene's `emitters`. */
  lens: number;
  index: number;
  /** The native control's box in the panel (a lamp's input, a StatusLight's object) and the control itself. */
  box: [number, number, number, number];
  control: HTMLElement;
  feather: number;
}

/** A visible Display now: its native element and box, and the pane's, for its Instrument object. */
export interface DisplayInfo {
  native: HTMLElement;
  box: [number, number, number, number];
  pane: [number, number, number, number];
  /** Whether the finish zone may draw: no text can reach it. */
  finish: boolean;
}

/** A visible Meter or Gauge now: its form, its native meter and the meter's box in the panel. */
export interface MeterInfo {
  form: "bar" | "needle" | "dial";
  native: HTMLMeterElement;
  box: [number, number, number, number];
}

/** A visible push button now: what its parts need of its ring and LED (`--strata-lit`, `--strata-led` are read for their emitters). */
export interface PushInfo {
  form: "momentary" | "latching";
  /** The role colour, `#rrggbb`. */
  role: string;
  /** Whether the host is a latching form's key (a Checkbox's, a bank's: `.ug-latch`) and not a `<button>`. */
  latch: boolean;
  /** The ring's place in the scene's `emitters` (a bank key has no ring), and the LED's (latching). */
  ring?: number;
  led?: number;
}

/** A plate or tray at the Instrument level: its element, its form, whether the panel motion lifts it and a tray's open side. */
export interface PlateInfo { element: HTMLElement; form: PlateForm; rises: boolean; open?: PlateOpen }

/** What a scene's faces loop found for the push buttons and rotary selectors of a panel, for its Instrument scene. */
export interface FoundPushes { pushes: Map<HTMLElement, PushInfo>; instrumentPushes: Set<HTMLElement>; rotaries: Set<HTMLElement>; banks: Set<HTMLElement> }
/** What a scene's faces loop found for the displays of a panel, for its Instrument scene. */
export interface FoundDisplays { infos: Map<HTMLElement, DisplayInfo>; instrument: Set<HTMLElement> }
/** What a scene's faces loop found for the rail Tabs of a panel, for its Instrument scene: each tablist (the plinth) and each tab (a key with its LED). */
export interface FoundTabs { lists: Set<HTMLElement>; keys: Set<HTMLElement> }
