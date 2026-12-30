/**
 * Lightweight scene schema, validation, and Relief face projection for the `instrument` material
 * (Rendering Model part 2D, version 4, `kind: "instrument"`).
 *
 * Kept separate from `instrument.ts` (3D parametric mesh builders, rigid-body posing, face casters,
 * and travel containment) so `@underglass/core`'s initial entry chunk can validate instrument scenes
 * and render their Relief face step-down without statically bundling the 3D geometry stack.
 */
import { validateReliefScene, type ReliefPrimitive, type ReliefScene } from "./relief.js";
import { validateLight, type ProtectedRects, type SceneEmitter } from "./emitters.js";
import { meshGeometry, validateMeshProfile, type InstrumentMeshProfile, type MeshProfile } from "./instrument-mesh.js";
export type { InstrumentMeshProfile, InstrumentMeshSource, PartGeometry } from "./instrument-mesh.js";

/** Parts one layer may draw (I0.1); above it the layer is drawn at the Relief level and reported. */
export const INSTRUMENT_PARTS_PER_LAYER = 2048;
/** Parts all instrument layers of one stage may draw together (I0.1). */
export const INSTRUMENT_PARTS_PER_STAGE = 6000;
/** Part kinds (draw calls) per layer before a warning; the design language's "about 16". */
export const INSTRUMENT_KINDS_PER_LAYER = 16;
/** Part kinds per layer above which the layer is drawn at the Relief level. */
export const INSTRUMENT_KINDS_CEILING = 64;
/** Objects per scene; with the face's primitives at most 256 in all, so every step-down fits the relief list. */
export const INSTRUMENT_OBJECTS = 256;
/** Parts a scene may describe; the budget (2,048 per layer) is the renderer's, not the format's. */
export const INSTRUMENT_SCENE_PARTS = 8192;
/** Parts per object. */
export const INSTRUMENT_OBJECT_PARTS = 64;
/** Analytic face casters per object (I0.5 drew 6). */
export const INSTRUMENT_CASTERS_PER_OBJECT = 8;

/** Profiles and materials a scene may name. */
export const INSTRUMENT_PROFILES = 64;
/** Materials a layer draws with: a scene naming more is valid but drawn at Relief (`budget`, detail names the count). */
export const INSTRUMENT_MATERIALS = 16;
/** Materials a scene may name; above it the format refuses the scene (between the two the layer steps down). */
export const INSTRUMENT_MATERIALS_CEILING = 64;
/** The containment margin of 2D.9: every vertex projects at least this far inside `bounds`. */
export const CONTAINMENT_MARGIN = 0.5;
/** The camera rule's floor (2D.3, design language section 6). */
export const CAMERA_FLOOR = 2400;
/**
 * The longest the time limit of a successor composition's preparation waits for a running mesh build (the compile gate) before it
 * starts anyway. Measured on Canary 158.0.8110.0 (RTX 3080): a start with three instrument layers is ready in
 * 0.88–1.33 s and a racing successor waited 323–717 ms, so 3 s is two to three times the measured need. A hung build
 * then delays the diagnosis of a slow successor by at most 3 s (the presented layers stay fresh meanwhile), and a successor
 * that still cannot compile falls back, diagnosed, after 3 s + 15 s; the build's own deadline stays 10 s.
 */
export const INSTRUMENT_SUCCESSOR_DEFERRAL_MS = 3000;

/** The part vocabulary of design language section 6; `custom` is a part whose profile is a `mesh` (core work item 5). */
export const PART_KINDS = ["cap", "skirt", "collar", "chamfer", "pointer", "carriage", "slot", "grip", "lever", "pivot", "ball", "nut",
  "bushing", "plate", "paddle", "bezel", "lens", "window", "needle", "dial", "segment", "plinth", "custom"] as const;

type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Box = [number, number, number, number];

/** A pose (2D.2); every field defaults to 0. Angles in degrees, lengths in px. */
export interface InstrumentPose {
  /** Along the face normal; negative sinks. */
  travel?: number;
  /** In the face plane. */
  slide?: Vec2;
  /** About the face normal, clockwise as seen. */
  turn?: number;
  /** About the in-plane axis at `axis` degrees clockwise from +x; positive raises the side at `axis + 90°`. */
  tilt?: number;
  axis?: number;
  /** Part-local: the point `turn` and `tilt` are about. */
  pivot?: Vec3;
}
/** A part shape (2D.2), in part-local px with the origin at the centre of the part's base. */
export type InstrumentProfile =
  /** `points` are `[r, z, nr, nz]`, outermost first; a repeated point with another normal is a crease. */
  | { type: "lathe"; points: [number, number, number, number][]; segments?: number }
  /** A rounded rectangle raised to `height`, its top inset by `taper`, with a `chamfer` at the top edge. */
  | { type: "prism"; width: number; length: number; radius?: number; height: number; taper?: number; chamfer?: number }
  /** An `[x, z]` side outline (star-shaped from its mean point) extruded across `width` along y. */
  | { type: "extrude"; outline: Vec2[]; width: number }
  /** Explicit triangles, inline or a glB/glTF reference (custom parts, `instrument-mesh.ts`). */
  | InstrumentMeshProfile;
/** What a part casts on the face (2D.7), in layer px. */
export interface InstrumentCaster { rect: Box; radius: number; height: number }
export interface InstrumentPart {
  kind: (typeof PART_KINDS)[number];
  profile: string;
  /** Where the profile's origin stands; `z` is the height of the surface below it. */
  at: Vec3;
  /** Moving parts only: the poses at the two stops. */
  pose?: { from: InstrumentPose; to: InstrumentPose };
  material: string;
  /** A cap that carries the layer's capture (2D.8); it may only travel. Not for custom parts. */
  captured?: boolean;
  /** Glass parts (2D.6), drawn by the glass shader (`instrument-glass.ts`). */
  glass?: "lens" | "window";
  stand?: { radius: number; colour: string };
  /** A window's finish zone (2D.6): `true` is its defaults (band 0.3, horizon 0.25). */
  finish?: boolean | { band?: number; horizon?: number };
  /** Omitted: resolved from the posed part. `null`: the part casts nothing. */
  caster?: InstrumentCaster | null;
  /** The emitter this part is the lens of. */
  emitter?: number;
  /**
   * A custom part only: parametric parts core draws in its place while its file is `loading` and after it `failed` (the built-in
   * part standing in), and stops drawing in the frame the mesh is. Validation expands them into `fallbackFor` parts before it. A hand-written part marked `fallbackFor` is dropped and expanded again from its custom part (so a validated scene validates again); with no custom part after it, it is simply gone.
   */
  fallback?: InstrumentPart[];
  /** Set by validation on an expanded stand-in: shown while the next part without this mark (its custom part) has no triangles. */
  fallbackFor?: true;
  state?: { hover?: boolean; pressed?: boolean; focus?: boolean; disabled?: boolean };
}
export interface InstrumentObject {
  /** Unique in the scene; diagnostics name it. */
  id: string;
  /** The native control's border box. */
  rect: Box;
  /** The rounded box every drawn pixel must stay inside (2D.9); default `rect`, radius 0. */
  bounds?: { rect: Box; radius?: number };
  /** The position along the travel, clamped to 0..1. */
  t?: number;
  parts: InstrumentPart[];
  /** Drawn in the face's list instead when the object cannot be drawn as parts; default a raised box over `bounds`. */
  relief?: ReliefPrimitive;
}
/** A material recipe (2D.5); colours are sRGB `#rrggbb`. */
export interface InstrumentRecipe {
  base?: { colour?: string; roughness?: number; metallic?: number; direct?: number };
  coat?: { strength?: number; roughness?: number; ior?: number };
  reflectance?: { f0?: number; tint?: string };
  emissive?: { strength?: number; colour?: string };
  sheen?: { strength?: number; roughness?: number; colour?: string };
  iridescence?: { strength?: number; thickness?: number };
  brush?: { strength?: number; direction?: "radial" | "linear" | "circular" };
  grain?: { kind?: "hairline" | "knurl" | "fluted" | "sandblast"; strength?: number; scale?: number };
  glass?: { ior?: number; tint?: string | Vec3; absorption?: number; reflection?: number };
  dispersion?: { strength?: number };
  subsurface?: { strength?: number; tint?: string; thickness?: number };
}
/** An emitter (2D.4): a point light on the face, the outset and the parts (`emitters.ts`). */
export type InstrumentEmitter = SceneEmitter;
export interface StudioTokens { key: number; keyRadius: number; fill: number; front: number; strip: number; floor: number; ceiling: number }
/** A version 4 Instrument scene (Rendering Model 2D). */
export interface InstrumentScene {
  format: "strata-scene";
  version: 4;
  kind: "instrument";
  camera: { distance: number; vanish: Vec2 };
  environment: { source: "studio"; strength: number; studio?: Partial<StudioTokens>; page?: { enabled?: boolean; size?: number; height?: number } };
  extent: { width: number; height: number };
  outset?: { top: number; right: number; bottom: number; left: number };
  backdrop: string;
  light: { azimuth: number; elevation: number; intensity?: number; ambient?: number };
  bevel: ReliefScene["bevel"];
  shadow: { strength: number; map?: { size?: number; bias?: number; darkness?: number } };
  interior: { max: number };
  state: ReliefScene["state"];
  focus: ReliefScene["focus"];
  materials: Record<string, InstrumentRecipe>;
  /** The face's relief primitives (part 2), back to front. */
  primitives: ReliefPrimitive[];
  profiles: Record<string, InstrumentProfile>;
  objects: InstrumentObject[];
  /** Point lights (2D.4): up to 1,024 in the format; the renderer draws the 64 with the most reach into the layer. */
  emitters?: InstrumentEmitter[];
  /** The layer's text runs, or `"extent"`: inside them the face's whole change stays within `interior.max`. */
  protected?: ProtectedRects;
  /** px over which the guard eases off outside a protected rect, 0..16, default 4. */
  feather?: number;
  post?: { smaa?: boolean; bloom?: boolean; taa?: boolean; contact?: boolean; ssgi?: boolean };
}

const fail = (path: string, rule: string): never => { throw new Error(`Instrument scene ${path} ${rule}`); };
const record = (value: unknown, path: string): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path || "(root)", "requires an object");
  return value as Record<string, unknown>;
};
const number = (value: unknown, path: string, min = -1e6, max = 1e6): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) fail(path, `requires a number in ${min}..${max}`);
  return value as number;
};
const optional = (value: unknown, path: string, min: number, max: number, fallback: number) => (value === undefined ? fallback : number(value, path, min, max));
const integer = (value: unknown, path: string, min: number, max: number, fallback: number) => {
  const result = optional(value, path, min, max, fallback);
  if (!Number.isInteger(result)) fail(path, "requires an integer");
  return result;
};
const flag = (value: unknown, path: string, fallback = false) => {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") fail(path, "requires a boolean");
  return value as boolean;
};
const hex = (value: unknown, path: string, fallback?: string): string => {
  if (value === undefined && fallback !== undefined) return fallback;
  if (typeof value !== "string" || !/^#[0-9a-f]{6}$/i.test(value)) fail(path, "requires a #rrggbb colour");
  return value as string;
};
const tuple = (value: unknown, path: string, length: number, min = -1e6, max = 1e6): number[] => {
  if (!Array.isArray(value) || value.length !== length) fail(path, `requires ${length} numbers`);
  return (value as unknown[]).map((part, index) => number(part, `${path}[${index}]`, min, max));
};
const box = (value: unknown, path: string): Box => {
  const [x, y, width, height] = tuple(value, path, 4);
  if (width! < 0 || height! < 0) fail(path, "requires [x, y, width, height] with a width and height of at least 0");
  return [x!, y!, width!, height!];
};
const choice = <T extends string>(value: unknown, path: string, options: readonly T[], fallback?: T): T => {
  if (value === undefined && fallback !== undefined) return fallback;
  if (!options.includes(value as T)) fail(path, `requires one of ${options.join(", ")}`);
  return value as T;
};
/** Copies the keys of `value` that `allowed` names, and refuses any other key, so a typo is an error. */
const known = (value: Record<string, unknown>, path: string, allowed: readonly string[]) => {
  for (const key of Object.keys(value)) if (!allowed.includes(key)) fail(path ? `${path}.${key}` : key, "is not a field of this part of the format");
};

/** The tallest point of a profile above its base. */
export function profileHeight(shape: InstrumentProfile): number {
  if (shape.type === "mesh") {
    if (shape.source) return shape.bounds?.high[2] ?? 0;
    const geometry = meshGeometry(shape);
    if (!geometry) return shape.bounds?.high[2] ?? 0;
    let highZ = -Infinity;
    for (let index = 2; index < geometry.positions.length; index += 3) {
      const z = geometry.positions[index]!;
      if (z > highZ) highZ = z;
    }
    return Number.isFinite(highZ) ? highZ : 0;
  }
  if (shape.type === "lathe") return Math.max(...shape.points.map(point => point[1]));
  if (shape.type === "prism") return shape.height;
  return Math.max(...shape.outline.map(point => point[1]));
}

/**
 * Validates a scene for the `instrument` material and returns a deep, normalized copy (defaults filled in, `t`
 * clamped to its stops). Throws on the first problem with its path, so an invalid scene changes nothing. Fields of
 * later core work items (custom parts) are validated and kept but not drawn yet (`docs/archive/instrument-phase2.md`).
 */
export function validateInstrumentScene(input: InstrumentScene): InstrumentScene {
  const scene = record(input, "");
  if (scene.format !== "strata-scene" || scene.version !== 4 || scene.kind !== "instrument") {
    throw new Error('Instrument material requires a version 4 strata-scene with kind "instrument"');
  }
  known(scene, "", ["format", "version", "kind", "camera", "environment", "extent", "outset", "backdrop", "light", "bevel", "shadow", "interior",
    "state", "focus", "materials", "primitives", "profiles", "objects", "emitters", "protected", "feather", "post"]);
  // Camera (2D.3): the distance is the camera rule's, the vanishing point the stage centre (see `docs/.../instrument-phase2.md`).
  const camera = record(scene.camera, "camera");
  const distance = number(camera.distance, "camera.distance", 100, 1e6);
  const vanish = tuple(camera.vanish, "camera.vanish", 2) as Vec2;
  const light = record(scene.light, "light");
  const environment = record(scene.environment, "environment");
  if (environment.source !== "studio") fail("environment.source", 'requires "studio" (an Instrument layer always has an environment)');
  const studio = environment.studio === undefined ? undefined : record(environment.studio, "environment.studio");
  const page = environment.page === undefined ? undefined : record(environment.page, "environment.page");
  const shadow = record(scene.shadow, "shadow");
  const map = shadow.map === undefined ? undefined : record(shadow.map, "shadow.map");
  if (map?.size !== undefined && map.size !== 2048 && map.size !== 4096) fail("shadow.map.size", "requires 2048 or 4096");
  // Materials: the face's relief layers are checked with the face below; the Instrument layers here.
  const materials = record(scene.materials, "materials");
  const names = Object.keys(materials);
  if (names.length > INSTRUMENT_MATERIALS_CEILING) fail("materials", `holds more than ${INSTRUMENT_MATERIALS_CEILING} materials`);
  const recipes = Object.fromEntries(names.map(name => [name, recipe(record(materials[name], `materials.${name}`), `materials.${name}`)]));
  // Profiles.
  const profiles = record(scene.profiles, "profiles");
  const profileNames = Object.keys(profiles);
  if (profileNames.length > INSTRUMENT_PROFILES) fail("profiles", `holds more than ${INSTRUMENT_PROFILES} profiles`);
  const shapes = Object.fromEntries(profileNames.map(name => [name, profile(record(profiles[name], `profiles.${name}`), `profiles.${name}`)]));
  // Emitters, protected rects and the feather (item 2, `emitters.ts`).
  const lights = validateLight(scene, "Instrument scene");
  const emitters = lights.emitters ?? [];
  // Objects and their parts.
  if (!Array.isArray(scene.objects) || scene.objects.length > INSTRUMENT_OBJECTS) fail("objects", `requires an array of at most ${INSTRUMENT_OBJECTS}`);
  const primitivesIn = scene.primitives;
  if (!Array.isArray(primitivesIn)) fail("primitives", "requires an array");
  if ((primitivesIn as unknown[]).length + (scene.objects as unknown[]).length > INSTRUMENT_OBJECTS) {
    fail("primitives", `and objects together exceed ${INSTRUMENT_OBJECTS}, so every object's Relief primitive could not fit the face's list`);
  }
  const ids = new Set<string>();
  let partCount = 0;
  const objects = (scene.objects as unknown[]).map((value, index) => {
    const at = `objects[${index}]`, entry = record(value, at);
    known(entry, at, ["id", "rect", "bounds", "t", "parts", "relief"]);
    if (typeof entry.id !== "string" || !entry.id || entry.id.length > 64) fail(`${at}.id`, "requires a non-empty string of at most 64 characters");
    if (ids.has(entry.id as string)) fail(`${at}.id`, `"${entry.id as string}" is not unique`);
    ids.add(entry.id as string);
    const rect = box(entry.rect, `${at}.rect`);
    const bounds = entry.bounds === undefined ? undefined : record(entry.bounds, `${at}.bounds`);
    const boundsRect = bounds ? box(bounds.rect, `${at}.bounds.rect`) : rect;
    const radius = bounds ? optional(bounds.radius, `${at}.bounds.radius`, 0, 1e6, 0) : 0;
    // 2D.2: `t` stays within the travel, so a pose never passes a stop.
    const t = Math.min(1, Math.max(0, optional(entry.t, `${at}.t`, -1e6, 1e6, 0)));
    if (!Array.isArray(entry.parts) || !entry.parts.length || entry.parts.length > INSTRUMENT_OBJECT_PARTS) fail(`${at}.parts`, `requires 1..${INSTRUMENT_OBJECT_PARTS} parts`);
    // A validated scene is valid input: the stand-ins validation expanded are dropped and expanded again from their custom part.
    const given = (entry.parts as unknown[]).filter(part => !(typeof part === "object" && part !== null && (part as { fallbackFor?: unknown }).fallbackFor === true));
    const checked = given.map((part, partIndex) => validatePart(record(part, `${at}.parts[${partIndex}]`), `${at}.parts[${partIndex}]`, shapes, names, emitters.length));
    const parts = checked.flatMap(part => (part.fallback ? [...part.fallback.map((stand): InstrumentPart => ({ ...stand, fallbackFor: true })), part] : [part]));
    if (parts.length > INSTRUMENT_OBJECT_PARTS) fail(`${at}.parts`, `and their fallbacks hold ${parts.length} parts, above ${INSTRUMENT_OBJECT_PARTS}`);
    partCount += parts.length;
    if (partCount > INSTRUMENT_SCENE_PARTS) fail("objects", `hold more than ${INSTRUMENT_SCENE_PARTS} parts`);
    return { id: entry.id as string, rect, bounds: { rect: boundsRect, radius: Math.min(radius, boundsRect[2] / 2, boundsRect[3] / 2) }, t, parts,
      relief: entry.relief as ReliefPrimitive | undefined };
  });
  // The face (part 2), with each object's Relief primitive checked in the same list: validated as a version 1 scene.
  const reliefOf = (object: (typeof objects)[number]): ReliefPrimitive => object.relief ?? { face: "raised", rect: object.bounds.rect,
    radius: object.bounds.radius, height: Math.min(16, Math.max(1, ...object.parts.map(part => part.at[2] + profileHeight(shapes[part.profile]!)))), material: object.parts[0]!.material };
  // The face binds at most RELIEF_MATERIALS (16): a scene past the layer's cap (drawn at Relief, `budget`) gives it the materials its primitives use.
  const faceEntries = [...(primitivesIn as ReliefPrimitive[]), ...objects.map(reliefOf)];
  const collapsed = collapseFace(names.map(name => [name, recipes[name]!] as const), faceEntries);
  const reliefMaterials = collapsed.materials;
  let face: ReliefScene;
  try {
    face = validateReliefScene({ format: "strata-scene", version: 1, extent: scene.extent, ...(scene.outset === undefined ? {} : { outset: scene.outset }),
      backdrop: scene.backdrop, light: { azimuth: light.azimuth, elevation: light.elevation }, bevel: scene.bevel, shadow: { strength: shadow.strength },
      interior: scene.interior, state: scene.state, focus: scene.focus, materials: reliefMaterials,
      primitives: collapsed.entries } as ReliefScene);
  } catch (error) {
    // Report the face's paths in the Instrument scene's terms: an object's step-down primitive is `objects[i].relief`.
    const count = (primitivesIn as unknown[]).length;
    throw new Error(String((error as Error).message).replace(/^Relief scene/, "Instrument scene")
      .replace(/primitives\[(\d+)\]/, (all, index: string) => (Number(index) >= count ? `objects[${Number(index) - count}].relief` : all)));
  }
  const result: InstrumentScene = {
    format: "strata-scene", version: 4, kind: "instrument",
    camera: { distance, vanish },
    environment: { source: "studio", strength: number(environment.strength, "environment.strength", 0, 3),
      ...(studio ? { studio: studioTokens(studio) } : {}),
      ...(page ? { page: { enabled: flag(page.enabled, "environment.page.enabled", true), size: integer(page.size, "environment.page.size", 128, 1024, 512),
        height: optional(page.height, "environment.page.height", 0, 1e5, 300) } } : {}) },
    extent: face.extent, ...(face.outset ? { outset: face.outset } : {}), backdrop: face.backdrop,
    light: { ...face.light, intensity: optional(light.intensity, "light.intensity", 0, 20, 1.6), ambient: optional(light.ambient, "light.ambient", 0, 4, 0) },
    bevel: face.bevel,
    shadow: { strength: face.shadow.strength, ...(map ? { map: { size: (map.size as number | undefined) ?? 4096, bias: optional(map.bias, "shadow.map.bias", 0, 100, 1.95),
      darkness: optional(map.darkness, "shadow.map.darkness", 0, 1, 0.1) } } : {}) },
    interior: face.interior, state: face.state, focus: face.focus,
    materials: recipes,
    primitives: face.primitives.slice(0, (primitivesIn as unknown[]).length).map((entry, at) => ({ ...entry, material: faceEntries[at]!.material })) as ReliefPrimitive[],
    profiles: shapes,
    objects: objects.map((object, index) => ({ ...object, relief: { ...face.primitives[(primitivesIn as unknown[]).length + index], material: faceEntries[(primitivesIn as unknown[]).length + index]!.material } as ReliefPrimitive })),
    ...lights,
    ...(scene.post !== undefined ? { post: post(record(scene.post, "post")) } : {}),
  };
  return result;
}

/** One part (2D.2), with its pose's stops checked against each other. */
function validatePart(part: Record<string, unknown>, at: string, profiles: Record<string, InstrumentProfile>, materials: string[], emitters: number, inFallback = false): InstrumentPart {
  known(part, at, ["kind", "profile", "at", "pose", "material", "captured", "glass", "stand", "finish", "caster", "emitter", "state", "fallback"]);
  const kind = choice(part.kind, `${at}.kind`, PART_KINDS);
  if (typeof part.profile !== "string" || !(part.profile in profiles)) fail(`${at}.profile`, "requires one of the scene's profiles");
  const shape = profiles[part.profile as string]!;
  if (kind === "custom" && shape.type !== "mesh") fail(`${at}.profile`, 'of a custom part requires a profile of type "mesh"');
  if (typeof part.material !== "string" || !materials.includes(part.material)) fail(`${at}.material`, "requires one of the scene's materials");
  const position = tuple(part.at, `${at}.at`, 3) as Vec3;
  let pose: InstrumentPart["pose"];
  if (part.pose !== undefined) {
    const stops = record(part.pose, `${at}.pose`);
    known(stops, `${at}.pose`, ["from", "to"]);
    const from = validatePose(record(stops.from, `${at}.pose.from`), `${at}.pose.from`), to = validatePose(record(stops.to, `${at}.pose.to`), `${at}.pose.to`);
    // 2D.2: `axis` and `pivot` are the same at both stops; a pose only mixes travel, slide, turn and tilt.
    if (from.axis !== to.axis) fail(`${at}.pose.to.axis`, "must equal pose.from.axis");
    if (from.pivot!.some((value, index) => value !== to.pivot![index])) fail(`${at}.pose.to.pivot`, "must equal pose.from.pivot");
    // A mesh profile's pivot is the default of a pose that gives none.
    const given = (stop: unknown) => (stop as Record<string, unknown>).pivot !== undefined;
    if (shape.type === "mesh" && shape.pivot && !given(stops.from) && !given(stops.to)) { from.pivot = [...shape.pivot]; to.pivot = [...shape.pivot]; }
    pose = { from, to };
  }
  const captured = flag(part.captured, `${at}.captured`);
  if (shape.type === "mesh" && captured) fail(`${at}.captured`, "is not for custom parts: a custom part carries no captured content");
  // Design language section 6: only parts that stay parallel to the face carry captured content.
  if (captured && pose && [pose.from, pose.to].some(stop => stop.turn || stop.tilt || stop.slide![0] || stop.slide![1])) {
    fail(`${at}.captured`, "is only for parts that travel: turning, tilting and sliding parts never carry captured content");
  }
  const glass = part.glass === undefined ? undefined : choice(part.glass, `${at}.glass`, ["lens", "window"] as const);
  if (part.stand !== undefined && glass !== "lens") fail(`${at}.stand`, "is only for lenses");
  if (part.stand !== undefined && shape.type === "mesh") fail(`${at}.stand`, "is not for custom parts");
  const stand = part.stand === undefined ? undefined : record(part.stand, `${at}.stand`);
  let finish: InstrumentPart["finish"];
  if (part.finish === undefined || typeof part.finish === "boolean") finish = part.finish === true;
  else {
    const zones = record(part.finish, `${at}.finish`);
    finish = { band: optional(zones.band, `${at}.finish.band`, 0, 1, 0.3), horizon: optional(zones.horizon, `${at}.finish.horizon`, 0, 1, 0.25) };
  }
  let caster: InstrumentCaster | null | undefined;
  if (part.caster === null) caster = null;
  else if (part.caster !== undefined) {
    const shape = record(part.caster, `${at}.caster`);
    caster = { rect: box(shape.rect, `${at}.caster.rect`), radius: optional(shape.radius, `${at}.caster.radius`, 0, 1e6, 0), height: number(shape.height, `${at}.caster.height`, 0, 1e4) };
  }
  if (part.emitter !== undefined && (!Number.isInteger(part.emitter) || (part.emitter as number) < 0 || (part.emitter as number) >= emitters)) fail(`${at}.emitter`, "requires an index into emitters");
  const states = part.state === undefined ? {} : record(part.state, `${at}.state`);
  let fallback: InstrumentPart[] | undefined;
  if (part.fallback !== undefined) {
    if (shape.type !== "mesh") fail(`${at}.fallback`, "is only for custom parts (a part with a mesh profile)");
    if (inFallback) fail(`${at}.fallback`, "may not nest");
    if (!Array.isArray(part.fallback) || !part.fallback.length || part.fallback.length > 8) fail(`${at}.fallback`, "requires 1..8 parts");
    fallback = (part.fallback as unknown[]).map((stand, index) => {
      const checked = validatePart(record(stand, `${at}.fallback[${index}]`), `${at}.fallback[${index}]`, profiles, materials, emitters, true);
      if (profiles[checked.profile]!.type === "mesh") fail(`${at}.fallback[${index}].profile`, "requires a parametric profile: a stand-in is drawn while the mesh is not there");
      return checked;
    });
  }
  return { kind, profile: part.profile as string, at: position, ...(pose ? { pose } : {}), material: part.material as string,
    ...(captured ? { captured } : {}), ...(glass ? { glass } : {}),
    ...(stand ? { stand: { radius: number(stand.radius, `${at}.stand.radius`, 0), colour: hex(stand.colour, `${at}.stand.colour`) } } : {}),
    ...(finish ? { finish } : {}), ...(caster !== undefined ? { caster } : {}),
    ...(part.emitter !== undefined ? { emitter: part.emitter as number } : {}), ...(fallback ? { fallback } : {}),
    state: { hover: flag(states.hover, `${at}.state.hover`), pressed: flag(states.pressed, `${at}.state.pressed`),
      focus: flag(states.focus, `${at}.state.focus`), disabled: flag(states.disabled, `${at}.state.disabled`) } };
}
/** One pose with its defaults. */
function validatePose(pose: Record<string, unknown>, at: string): Required<InstrumentPose> {
  known(pose, at, ["travel", "slide", "turn", "tilt", "axis", "pivot"]);
  return { travel: optional(pose.travel, `${at}.travel`, -1e4, 1e4, 0), slide: pose.slide === undefined ? [0, 0] : tuple(pose.slide, `${at}.slide`, 2, -1e4, 1e4) as Vec2,
    turn: optional(pose.turn, `${at}.turn`, -720, 720, 0), tilt: optional(pose.tilt, `${at}.tilt`, -90, 90, 0),
    axis: optional(pose.axis, `${at}.axis`, -360, 360, 0), pivot: pose.pivot === undefined ? [0, 0, 0] : tuple(pose.pivot, `${at}.pivot`, 3, -1e4, 1e4) as Vec3 };
}
/** One profile (2D.2). */
function profile(value: Record<string, unknown>, at: string): InstrumentProfile {
  if (value.type === "mesh") return validateMeshProfile(value, at);
  const type = choice(value.type, `${at}.type`, ["lathe", "prism", "extrude"] as const);
  if (type === "lathe") {
    known(value, at, ["type", "points", "segments"]);
    if (!Array.isArray(value.points) || value.points.length < 2 || value.points.length > 256) fail(`${at}.points`, "requires 2..256 points [r, z, nr, nz]");
    const points = (value.points as unknown[]).map((point, index) => {
      const [r, z, nr, nz] = tuple(point, `${at}.points[${index}]`, 4, -1e4, 1e4);
      if (r! < 0) fail(`${at}.points[${index}][0]`, "requires a radius of at least 0");
      if (Math.hypot(nr!, nz!) < 1e-9) fail(`${at}.points[${index}]`, "requires a non-zero normal");
      return [r!, z!, nr!, nz!] as [number, number, number, number];
    });
    return { type, points, segments: integer(value.segments, `${at}.segments`, 3, 256, 48) };
  }
  if (type === "prism") {
    known(value, at, ["type", "width", "length", "radius", "height", "taper", "chamfer"]);
    const width = number(value.width, `${at}.width`, 1e-3, 1e4), length = number(value.length, `${at}.length`, 1e-3, 1e4), height = number(value.height, `${at}.height`, 1e-3, 1e4);
    const taper = optional(value.taper, `${at}.taper`, 0, 1e4, 0), chamfer = optional(value.chamfer, `${at}.chamfer`, 0, 1e4, 0);
    if (2 * (taper + chamfer) >= Math.min(width, length)) fail(`${at}.taper`, "and chamfer must leave a top: 2 · (taper + chamfer) < min(width, length)");
    if (chamfer >= height) fail(`${at}.chamfer`, "must be less than the height");
    return { type, width, length, radius: Math.min(optional(value.radius, `${at}.radius`, 0, 1e4, 0), width / 2, length / 2), height, taper, chamfer };
  }
  known(value, at, ["type", "outline", "width"]);
  if (!Array.isArray(value.outline) || value.outline.length < 3 || value.outline.length > 256) fail(`${at}.outline`, "requires 3..256 points [x, z]");
  return { type, outline: (value.outline as unknown[]).map((point, index) => tuple(point, `${at}.outline[${index}]`, 2, -1e4, 1e4) as Vec2),
    width: number(value.width, `${at}.width`, 1e-3, 1e4) };
}
/** One material recipe (2D.5) with its defaults. */
function recipe(value: Record<string, unknown>, at: string): InstrumentRecipe {
  known(value, at, ["base", "coat", "reflectance", "emissive", "sheen", "iridescence", "brush", "grain", "glass", "dispersion", "subsurface", "transmission"]);
  const layer = (key: string) => (value[key] === undefined ? undefined : record(value[key], `${at}.${key}`));
  const base = layer("base"), coat = layer("coat"), reflectance = layer("reflectance"), emissive = layer("emissive"), sheen = layer("sheen");
  const iridescence = layer("iridescence"), brush = layer("brush"), grain = layer("grain"), glass = layer("glass"), dispersion = layer("dispersion"), subsurface = layer("subsurface");
  const result: InstrumentRecipe = {
    base: { colour: hex(base?.colour, `${at}.base.colour`, "#ffffff"), roughness: optional(base?.roughness, `${at}.base.roughness`, 0, 1, 1),
      metallic: optional(base?.metallic, `${at}.base.metallic`, 0, 1, 0), direct: optional(base?.direct, `${at}.base.direct`, 0, 1, 1) },
    coat: { strength: optional(coat?.strength, `${at}.coat.strength`, 0, 1, 0), roughness: optional(coat?.roughness, `${at}.coat.roughness`, 0, 1, 0), ior: optional(coat?.ior, `${at}.coat.ior`, 1, 3, 1.5) },
    emissive: { strength: optional(emissive?.strength, `${at}.emissive.strength`, 0, 4, 0), colour: hex(emissive?.colour, `${at}.emissive.colour`, "#ffffff") },
  };
  if (reflectance) result.reflectance = { f0: optional(reflectance.f0, `${at}.reflectance.f0`, 0, 1, 1), tint: hex(reflectance.tint, `${at}.reflectance.tint`, "#ffffff") };
  if (sheen) result.sheen = { strength: optional(sheen.strength, `${at}.sheen.strength`, 0, 1, 0), roughness: optional(sheen.roughness, `${at}.sheen.roughness`, 0, 1, 0.5), colour: hex(sheen.colour, `${at}.sheen.colour`, "#ffffff") };
  if (iridescence) result.iridescence = { strength: optional(iridescence.strength, `${at}.iridescence.strength`, 0, 1, 0), thickness: optional(iridescence.thickness, `${at}.iridescence.thickness`, 100, 1200, 400) };
  if (brush) result.brush = { strength: optional(brush.strength, `${at}.brush.strength`, 0, 1, 0), direction: choice(brush.direction, `${at}.brush.direction`, ["radial", "linear", "circular"] as const, "circular") };
  if (grain) result.grain = { kind: choice(grain.kind, `${at}.grain.kind`, ["hairline", "knurl", "fluted", "sandblast"] as const, "hairline"),
    strength: optional(grain.strength, `${at}.grain.strength`, 0, 1, 0), scale: optional(grain.scale, `${at}.grain.scale`, 0.1, 1e3, 1) };
  if (glass) result.glass = { ior: optional(glass.ior, `${at}.glass.ior`, 1, 3, 1.5),
    tint: Array.isArray(glass.tint) ? tuple(glass.tint, `${at}.glass.tint`, 3, 0, 1) as Vec3 : hex(glass.tint, `${at}.glass.tint`, "#d6ede6"),
    absorption: optional(glass.absorption, `${at}.glass.absorption`, 0, 10, 0.03), reflection: optional(glass.reflection, `${at}.glass.reflection`, 0, 10, 1.5) };
  if (dispersion) result.dispersion = { strength: optional(dispersion.strength, `${at}.dispersion.strength`, 0, 1, 0) };
  if (subsurface) result.subsurface = { strength: optional(subsurface.strength, `${at}.subsurface.strength`, 0, 1, 0), tint: hex(subsurface.tint, `${at}.subsurface.tint`, "#ffffff"),
    thickness: optional(subsurface.thickness, `${at}.subsurface.thickness`, 0, 1e3, 1) };
  return result;
}
/** The relief layers of a recipe, for the face's primitives (rendering model part 1). */
function faceMaterial(value: InstrumentRecipe) {
  return { base: { roughness: value.base!.roughness, metallic: value.base!.metallic }, coat: { strength: value.coat!.strength, roughness: value.coat!.roughness, ior: value.coat!.ior },
    emissive: { strength: value.emissive!.strength } };
}
function studioTokens(value: Record<string, unknown>): Partial<StudioTokens> {
  known(value, "environment.studio", ["key", "keyRadius", "fill", "front", "strip", "floor", "ceiling"]);
  const ranges: Record<keyof StudioTokens, [number, number]> = { key: [0, 40], keyRadius: [0.05, 0.6], fill: [0, 10], front: [0, 2], strip: [0, 10], floor: [0, 1], ceiling: [0, 2] };
  return Object.fromEntries(Object.entries(ranges).filter(([key]) => value[key] !== undefined)
    .map(([key, [min, max]]) => [key, number(value[key], `environment.studio.${key}`, min, max)]));
}
function post(value: Record<string, unknown>) {
  known(value, "post", ["smaa", "bloom", "taa", "contact", "ssgi"]);
  return { smaa: flag(value.smaa, "post.smaa", true), bloom: flag(value.bloom, "post.bloom", true), taa: flag(value.taa, "post.taa", false),
    contact: flag(value.contact, "post.contact", false), ssgi: flag(value.ssgi, "post.ssgi", false) };
}

/**
 * The face's materials: every material of the scene, or, past the 16 the Relief binding holds (a scene the layer steps down for its
 * materials), those the face's `entries` use.
 */
function collapseFace(all: (readonly [string, InstrumentRecipe])[], entries: readonly ReliefPrimitive[]) {
  if (all.length <= INSTRUMENT_MATERIALS) return { materials: Object.fromEntries(all.map(([name, recipe]) => [name, faceMaterial(recipe)])), entries: [...entries] };
  const used = new Set(entries.map(entry => entry.material));
  // The face binds 16: the first 16 used, in scene order; the rest of the face's entries are drawn in the first (the layer is stepped down, `budget`).
  const kept = all.filter(([name]) => used.has(name)).slice(0, INSTRUMENT_MATERIALS);
  const keep = new Set(kept.map(([name]) => name)), known = new Set(all.map(([name]) => name));
  return { materials: Object.fromEntries(kept.map(([name, recipe]) => [name, faceMaterial(recipe)])),
    // Only an entry naming a known material outside the first 16 is remapped; an unknown or missing name stays, so the face's validation refuses it as at 16.
    entries: entries.map(entry => (keep.has(entry.material) || !kept.length || !known.has(entry.material) ? entry : { ...entry, material: kept[0]![0] })) };
}
/** The materials the face's own entries (the primitives and every object's Relief primitive) use; the face binds 16 (`budget` above). */
export function faceMaterialCount(scene: InstrumentScene): number {
  return new Set([...scene.primitives, ...scene.objects.map(object => object.relief!)].map(entry => entry.material).filter(name => name in scene.materials)).size;
}

/**
 * The face's relief scene (version 1): the scene's primitives, then the Relief primitive of every object in `stepped`
 * (by index), in object order. Cached per scene and step-down set, so `reliefUniforms` packs it once.
 */
const faces = new WeakMap<InstrumentScene, Map<string, ReliefScene>>();
export function instrumentFaceScene(scene: InstrumentScene, stepped: readonly number[]): ReliefScene {
  const key = stepped.join(",");
  let cache = faces.get(scene);
  if (!cache) { cache = new Map(); faces.set(scene, cache); }
  const cached = cache.get(key);
  if (cached) return cached;
  if (cache.size > 64) cache.clear();
  const collapsed = collapseFace(Object.entries(scene.materials), [...scene.primitives, ...stepped.map(index => scene.objects[index]!.relief!)]);
  const value: ReliefScene = {
    format: "strata-scene", version: 1, extent: scene.extent, ...(scene.outset ? { outset: scene.outset } : {}), backdrop: scene.backdrop,
    light: { azimuth: scene.light.azimuth, elevation: scene.light.elevation }, bevel: scene.bevel, shadow: { strength: scene.shadow.strength },
    interior: scene.interior, state: scene.state, focus: scene.focus, materials: collapsed.materials,
    primitives: collapsed.entries,
  };
  cache.set(key, value);
  return value;
}

export type { MeshProfile };
