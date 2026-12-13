/**
 * The `instrument` material's 3D geometry, posing, casters, containment, and structure helpers (Rendering Model
 * part 2D, version 4, `kind: "instrument"`). Re-exports the lightweight schema, validation, and Relief face projection
 * from `instrument-scene.ts`.
 *
 * This module has no GPU and no DOM and is only loaded dynamically as part of the lazy `instrument-pass` chunk when a
 * layer uses `material.kind === "instrument"`.
 *
 * Coordinates are layer-local CSS px: x to the right, y down, z up from the face towards the viewer (the scene's own
 * axes, 2D.2). A part's profile is built in part-local px with its origin at the centre of the part's base.
 */
import { capCasterHeight, meshFootprint, meshGeometry, placeholderGeometry, type MeshProfile, type PartGeometry } from "./instrument-mesh.js";
import {
  CAMERA_FLOOR, CONTAINMENT_MARGIN, INSTRUMENT_KINDS_CEILING, INSTRUMENT_MATERIALS, INSTRUMENT_PARTS_PER_LAYER,
  INSTRUMENT_PARTS_PER_STAGE,
  type InstrumentCaster, type InstrumentObject, type InstrumentPart, type InstrumentPose, type InstrumentProfile,
  type InstrumentScene, type StudioTokens,
} from "./instrument-scene.js";
export * from "./instrument-scene.js";

type Vec2 = [number, number];
type Vec3 = [number, number, number];
type Box = [number, number, number, number];

// Lazily derived per-scene metadata: the structure (what the meshes are built from), the layout (each part's kind,
// in order) and the part count.
interface Derived { structure: string; layout: string; parts: number }
const derived = new WeakMap<InstrumentScene, Derived>();

/** The studio's default tokens (design language section 4; I0.4's `studioTokens`). */
export const STUDIO_DEFAULTS: StudioTokens = { key: 12, keyRadius: 0.24, fill: 1.2, front: 0.12, strip: 2.5, floor: 0.03, ceiling: 0.25 };

// ---------------------------------------------------------------------------------------------------------------------
// Geometry (2D.2): the triangles are the part.

const geometries = new Map<string, PartGeometry>();
const byShape = new WeakMap<InstrumentProfile, PartGeometry>();
const normalise = (x: number, y: number, z: number): Vec3 => { const length = Math.hypot(x, y, z) || 1; return [x / length, y / length, z / length]; };

/**
 * Builds (and caches by its parameters) a profile's triangles. Every triangle is wound the same way against its outward
 * normal: in the layer's axes, `(b − a) × (c − a)` points against the normal, which is a front face in Lite's world once
 * the layer's axes become its (y up, +z away). Lite's double-sided PBR shades a back face with its normal flipped, so a
 * triangle wound the other way is lit as if it faced inward: prism and extrude faces were drawn dark while lathes were
 * lit. `face` orients each triangle by its vertices' normals, whatever order a builder lists them in.
 */
export function profileGeometry(shape: InstrumentProfile): PartGeometry {
  // A mesh brings its triangles (already in core's winding): inline ones from validation, a reference's once loaded.
  if (shape.type === "mesh") return meshGeometry(shape) ?? placeholderGeometry(shape, shape.bounds);
  // A validated shape never changes: looked up by the object, so no frame serializes it (the key below is for equal shapes).
  const own = byShape.get(shape);
  if (own) return own;
  const key = JSON.stringify(shape);
  const cached = geometries.get(key);
  if (cached) { byShape.set(shape, cached); return cached; }
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  const vertex = (p: Vec3, n: Vec3, uv: Vec2) => { positions.push(...p); normals.push(...n); uvs.push(...uv); return positions.length / 3 - 1; };
  const face = (a: number, b: number, c: number) => {
    const at = (index: number, axis: number) => positions[index * 3 + axis]!, normal = (axis: number) => normals[a * 3 + axis]! + normals[b * 3 + axis]! + normals[c * 3 + axis]!;
    const e1 = [0, 1, 2].map(axis => at(b, axis) - at(a, axis)), e2 = [0, 1, 2].map(axis => at(c, axis) - at(a, axis));
    const cross = [e1[1]! * e2[2]! - e1[2]! * e2[1]!, e1[2]! * e2[0]! - e1[0]! * e2[2]!, e1[0]! * e2[1]! - e1[1]! * e2[0]!];
    if (cross[0]! * normal(0) + cross[1]! * normal(1) + cross[2]! * normal(2) > 0) indices.push(a, c, b); else indices.push(a, b, c);
  };
  if (shape.type === "lathe") {
    // One ring per profile point, each with that point's normal revolved, so bands are smooth across the profile and a
    // repeated point with another normal is a crease. u runs around the axis (a circular brush), v along the profile.
    const segments = shape.segments ?? 48, count = shape.points.length;
    shape.points.forEach(([r, z, nr, nz], index) => {
      for (let step = 0; step <= segments; step++) {
        const angle = (step / segments) * Math.PI * 2, cos = Math.cos(angle), sin = Math.sin(angle);
        vertex([r * cos, r * sin, z], normalise(nr * cos, nr * sin, nz), [step / segments, index / (count - 1)]);
      }
    });
    for (let index = 0; index + 1 < count; index++) for (let step = 0; step < segments; step++) {
      const a = index * (segments + 1) + step, b = a + segments + 1;
      face(a, b, a + 1); face(a + 1, b, b + 1);
    }
  } else if (shape.type === "prism") {
    const { width, length, height } = shape, radius = shape.radius ?? 0, taper = shape.taper ?? 0, chamfer = shape.chamfer ?? 0;
    // Three outlines: the base, the top of the side (inset by the taper), the top (inset by the chamfer as well).
    const rings = [{ inset: 0, z: 0 }, { inset: taper, z: height - chamfer }, { inset: taper + chamfer, z: height }]
      .map(({ inset, z }) => ({ z, ...outline(width - 2 * inset, length - 2 * inset, Math.max(0, radius - inset)) }));
    const count = rings[0]!.points.length;
    for (let band = 0; band < 2; band++) {
      const lower = rings[band]!, upper = rings[band + 1]!, start = positions.length / 3;
      if (upper.z - lower.z <= 1e-9) continue;
      for (let index = 0; index < count; index++) {
        const [x0, y0] = lower.points[index]!, [x1, y1] = upper.points[index]!, [nx, ny] = lower.normals[index]!;
        // The side leans in by its inset over its rise; the normal is perpendicular to that slope.
        const rise = upper.z - lower.z, run = Math.hypot(x1 - x0, y1 - y0);
        const normal = normalise(nx * rise, ny * rise, run);
        vertex([x0, y0, lower.z], normal, [index / count, band / 2]);
        vertex([x1, y1, upper.z], normal, [index / count, (band + 1) / 2]);
      }
      for (let index = 0; index < count; index++) {
        const next = (index + 1) % count, a = start + index * 2, b = a + 1, c = start + next * 2, d = c + 1;
        face(a, c, b); face(b, c, d);
      }
    }
    // The top, fanned from its centre; its UVs map x and y across the prism's box, so a linear brush runs along x.
    const top = rings[2]!, centre = vertex([0, 0, height], [0, 0, 1], [0.5, 0.5]);
    for (const [x, y] of top.points) vertex([x, y, height], [0, 0, 1], [x / width + 0.5, y / length + 0.5]);
    for (let index = 0; index < count; index++) face(centre, centre + 1 + index, centre + 1 + ((index + 1) % count));
  } else {
    // An [x, z] outline swept along y; flat facets, both ends fanned from the outline's mean point.
    const { outline: points, width } = shape, half = width / 2, count = points.length;
    const [cx, cz] = points.reduce((sum, [x, z]) => [sum[0] + x / count, sum[1] + z / count], [0, 0]);
    const span = Math.max(1e-6, Math.max(...points.map(point => point[0])) - Math.min(...points.map(point => point[0])));
    const minX = Math.min(...points.map(point => point[0]));
    for (let index = 0; index < count; index++) {
      const [x0, z0] = points[index]!, [x1, z1] = points[(index + 1) % count]!;
      // The facet's normal in the (x, z) plane, pointing away from the mean point.
      let nx = z1 - z0, nz = -(x1 - x0);
      if (nx * ((x0 + x1) / 2 - cx) + nz * ((z0 + z1) / 2 - cz) < 0) { nx = -nx; nz = -nz; }
      const normal = normalise(nx, 0, nz), start = positions.length / 3;
      for (const [px, py, pz] of [[x0, -half, z0], [x0, half, z0], [x1, half, z1], [x1, -half, z1]] as const) {
        vertex([px, py, pz], normal, [(px - minX) / span, (py + half) / width]);
      }
      face(start, start + 1, start + 2); face(start, start + 2, start + 3);
    }
    for (const side of [-1, 1]) {
      const centre = vertex([cx, side * half, cz], [0, side, 0], [(cx - minX) / span, side < 0 ? 0 : 1]);
      for (const [x, z] of points) vertex([x, side * half, z], [0, side, 0], [(x - minX) / span, side < 0 ? 0 : 1]);
      for (let index = 0; index < count; index++) face(centre, centre + 1 + index, centre + 1 + ((index + 1) % count));
    }
  }
  const result = { positions: new Float32Array(positions), normals: new Float32Array(normals), uvs: new Float32Array(uvs), indices: new Uint32Array(indices) };
  geometries.set(key, result);
  byShape.set(shape, result);
  return result;
}

/** Points of a rounded rectangle centred on the origin, clockwise on screen (y down), with outward unit normals. */
function outline(width: number, length: number, radius: number, segments = 8) {
  const rad = Math.max(0, Math.min(radius, width / 2, length / 2));
  const hx = width / 2 - rad, hy = length / 2 - rad;
  const corners: [number, number, number][] = [[hx, -hy, -Math.PI / 2], [hx, hy, 0], [-hx, hy, Math.PI / 2], [-hx, -hy, Math.PI]];
  const points: Vec2[] = [], normals: Vec2[] = [];
  for (const [cx, cy, start] of corners) for (let step = 0; step <= segments; step++) {
    const angle = start + (step / segments) * (Math.PI / 2), nx = Math.cos(angle), ny = Math.sin(angle);
    points.push([cx + nx * rad, cy + ny * rad]);
    normals.push([nx, ny]);
  }
  return { points, normals };
}

// ---------------------------------------------------------------------------------------------------------------------
// Poses (2D.2).

/** A part's pose at `t` (clamped to 0..1): `mix(from, to, t)` field by field; `axis` and `pivot` from `from`. */
export function poseAt(part: InstrumentPart, t: number): Required<InstrumentPose> {
  const k = Math.min(1, Math.max(0, Number.isFinite(t) ? t : 0));
  const from = part.pose?.from ?? {}, to = part.pose?.to ?? from;
  const mix = (a = 0, b = 0) => a + (b - a) * k;
  return { travel: mix(from.travel, to.travel), slide: [mix(from.slide?.[0], to.slide?.[0]), mix(from.slide?.[1], to.slide?.[1])],
    turn: mix(from.turn, to.turn), tilt: mix(from.tilt, to.tilt), axis: from.axis ?? 0, pivot: [...(from.pivot ?? [0, 0, 0])] as Vec3 };
}

/** 4 × 4 matrices, column-major (`m[column * 4 + row]`), mapping column vectors. */
export type Matrix = Float64Array;
const identity = (): Matrix => { const m = new Float64Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; };
const translation = (x: number, y: number, z: number): Matrix => { const m = identity(); m[12] = x; m[13] = y; m[14] = z; return m; };
/** Rotation by `angle` radians about the unit axis `(x, y, z)` (Rodrigues). */
function rotation(x: number, y: number, z: number, angle: number): Matrix {
  const c = Math.cos(angle), s = Math.sin(angle), k = 1 - c, m = identity();
  m[0] = c + x * x * k; m[1] = y * x * k + z * s; m[2] = z * x * k - y * s;
  m[4] = x * y * k - z * s; m[5] = c + y * y * k; m[6] = z * y * k + x * s;
  m[8] = x * z * k + y * s; m[9] = y * z * k - x * s; m[10] = c + z * z * k;
  return m;
}
/** `a × b` (column-major), into `out` when given (a per-frame scratch, #275); `out` must be neither `a` nor `b`. */
export function multiply(a: Matrix, b: Matrix, out?: Matrix): Matrix {
  const m = out ?? new Float64Array(16);
  for (let column = 0; column < 4; column++) for (let row = 0; row < 4; row++) {
    let sum = 0;
    for (let k = 0; k < 4; k++) sum += a[k * 4 + row]! * b[column * 4 + k]!;
    m[column * 4 + row] = sum;
  }
  return m;
}
/** `m` applied to a point. */
export function transform(m: Matrix, x: number, y: number, z: number): Vec3 {
  return [m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, m[2]! * x + m[6]! * y + m[10]! * z + m[14]!];
}

/**
 * A part's placement at `t` in layer px (2D.2), rigid with no scale or shear:
 * `T(at) · T(slide.x, slide.y, travel) · T(pivot) · R(axis, tilt) · R(z, turn) · T(−pivot)`.
 * In the layer's axes (y down) a positive turn takes +x towards +y, clockwise as seen; a positive tilt raises the side
 * at `axis + 90°`.
 */
export function partMatrix(part: InstrumentPart, t: number): Matrix {
  const pose = poseAt(part, t), [px, py, pz] = pose.pivot, deg = Math.PI / 180;
  const axis = pose.axis * deg;
  let m = translation(part.at[0] + pose.slide[0], part.at[1] + pose.slide[1], part.at[2] + pose.travel);
  m = multiply(m, translation(px, py, pz));
  if (pose.tilt) m = multiply(m, rotation(Math.cos(axis), Math.sin(axis), 0, pose.tilt * deg));
  if (pose.turn) m = multiply(m, rotation(0, 0, 1, pose.turn * deg));
  return multiply(m, translation(-px, -py, -pz));
}

// ---------------------------------------------------------------------------------------------------------------------
// Containment (2D.9) and the camera (2D.3).

/** Signed distance from a point to a rounded box `[x, y, width, height]` with `radius`; negative inside. */
export function roundedBoxDistance(x: number, y: number, rect: Box, radius: number): number {
  const [left, top, width, height] = rect, r = Math.max(0, Math.min(radius, width / 2, height / 2));
  const qx = Math.abs(x - left - width / 2) - width / 2 + r, qy = Math.abs(y - top - height / 2) - height / 2 + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}
/** How far a point `h` above the face, `r` from the vanishing point, moves on screen (2D.3); `|h|` for sunk points. */
export const drift = (r: number, h: number, distance: number) => (r * Math.abs(h)) / (distance - h);
/** The I0.2 box rule's margin: `ceil(drift(h_max) + 1)`, at the reference stage (1920 × 1080, `D` = 2,400) by default. */
export function boxMargin(height: number, stage = { width: 1920, height: 1080 }, distance = CAMERA_FLOOR) {
  return Math.ceil(drift(Math.hypot(stage.width, stage.height) / 2, height, distance) + 1);
}
/** The camera rule (2D.3): `max(2400, max over binding vertices of r · h / (inset − 0.5) + h)`, `r` the stage's half-diagonal. */
export function cameraDistance(stage: { width: number; height: number }, bindings: readonly { height: number; inset: number }[]) {
  const r = Math.hypot(stage.width, stage.height) / 2;
  return Math.max(CAMERA_FLOOR, ...bindings.filter(binding => binding.height > 0).map(({ height, inset }) =>
    inset > CONTAINMENT_MARGIN ? (r * height) / (inset - CONTAINMENT_MARGIN) + height : Infinity));
}

/**
 * The travel steps 2D.9 asks for: at least 32, and enough that a turning or tilting vertex's chord strays less than
 * 0.45 px from its arc (the 0.5 px of the rule, with room for the projection's scale).
 */
export function travelSteps(object: InstrumentObject, profiles: Record<string, InstrumentProfile>): number {
  let steps = 32;
  for (const part of object.parts) {
    if (!part.pose) continue;
    const { from, to } = part.pose, geometry = profileGeometry(profiles[part.profile]!), pivot = from.pivot ?? [0, 0, 0];
    const angle = (Math.abs((to.turn ?? 0) - (from.turn ?? 0)) + Math.abs((to.tilt ?? 0) - (from.tilt ?? 0))) * (Math.PI / 180);
    if (!angle) continue;
    let reach = 0;
    for (let index = 0; index < geometry.positions.length; index += 3) {
      reach = Math.max(reach, Math.hypot(geometry.positions[index]! - pivot[0], geometry.positions[index + 1]! - pivot[1], geometry.positions[index + 2]! - pivot[2]));
    }
    if (reach > 0.45) steps = Math.max(steps, Math.ceil(angle / (2 * Math.acos(1 - 0.45 / reach))));
  }
  return Math.min(steps, 4096);
}

/** One vertex's worst case for the frontier: its orthographic inset in `bounds` and its height. */
interface Witness { inset: number; height: number }
/** An object's containment frontier: per part, the (inset, height) pairs no other pair dominates, over the travel. */
export interface ContainmentFrontier { steps: number; parts: Witness[][] }

/** Every posed vertex of a part at `t`, in layer px. */
export function posedVertices(part: InstrumentPart, shape: InstrumentProfile, t: number): Float64Array {
  const geometry = profileGeometry(shape), m = partMatrix(part, t), out = new Float64Array(geometry.positions.length);
  for (let index = 0; index < geometry.positions.length; index += 3) {
    const [x, y, z] = transform(m, geometry.positions[index]!, geometry.positions[index + 1]!, geometry.positions[index + 2]!);
    out[index] = x; out[index + 1] = y; out[index + 2] = z;
  }
  return out;
}

/** Vertex-steps above which a part's witnesses are bucketed by height (a dense mesh): below it every one is kept. */
const BUCKETED_SAMPLES = 20000;
const HEIGHT_BUCKET = 0.05;
const HEIGHT_BUCKETS = 4096;
/**
 * The witnesses of a dense part without a pair per vertex and step: for each height bucket (0.05 px; the height magnitude rounded up, on
 * both sides of the face, which is conservative on both: the drift r|h| / (D − h) grows with |h|) the least inset any vertex has there over the
 * whole travel. The frontier of those is the same as the frontier of all of them, to within the 0.05 px of height, and a
 * 16,384-vertex mesh costs tens of milliseconds, not hundreds. Heights past the buckets are kept as they are.
 */
function bucketedWitnesses(part: InstrumentPart, geometry: PartGeometry, steps: number, bounds: { rect: Box; radius?: number }): Witness[] {
  const above = new Float64Array(HEIGHT_BUCKETS).fill(Infinity), below = new Float64Array(HEIGHT_BUCKETS).fill(Infinity), rest: Witness[] = [];
  const [left, top, width, height] = bounds.rect, radius = Math.max(0, Math.min(bounds.radius ?? 0, width / 2, height / 2)), cx = left + width / 2, cy = top + height / 2;
  const hx = width / 2 - radius, hy = height / 2 - radius, positions = geometry.positions;
  for (let step = 0; step <= steps; step++) {
    const m = partMatrix(part, steps ? step / steps : 0);
    for (let index = 0; index < positions.length; index += 3) {
      const x = positions[index]!, y = positions[index + 1]!, z = positions[index + 2]!;
      const px = m[0]! * x + m[4]! * y + m[8]! * z + m[12]!, py = m[1]! * x + m[5]! * y + m[9]! * z + m[13]!, pz = m[2]! * x + m[6]! * y + m[10]! * z + m[14]!;
      const qx = Math.abs(px - cx) - hx, qy = Math.abs(py - cy) - hy;
      const inset = -(Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) + Math.min(Math.max(qx, qy), 0) - radius);
      const bucket = Math.ceil(Math.abs(pz) / HEIGHT_BUCKET);
      if (bucket >= HEIGHT_BUCKETS) { rest.push({ inset, height: pz }); continue; }
      const side = pz >= 0 ? above : below;
      if (inset < side[bucket]!) side[bucket] = inset;
    }
  }
  const pairs = rest;
  for (let bucket = 0; bucket < HEIGHT_BUCKETS; bucket++) {
    if (Number.isFinite(above[bucket]!)) pairs.push({ inset: above[bucket]!, height: bucket * HEIGHT_BUCKET });
    if (Number.isFinite(below[bucket]!)) pairs.push({ inset: below[bucket]!, height: -bucket * HEIGHT_BUCKET - (bucket === 0 ? 1e-9 : 0) });
  }
  return pairs;
}
/**
 * The frontier of an object over its whole travel (independent of where the layer stands): for each part, the pairs of
 * orthographic inset (px inside `bounds`, negative outside) and height that are not dominated by a pair with no more
 * inset and no less height. A vertex's drift grows with its height, so the binding vertex is always on this frontier.
 */
export function containmentFrontier(object: InstrumentObject, profiles: Record<string, InstrumentProfile>): ContainmentFrontier {
  const steps = travelSteps(object, profiles), bounds = object.bounds ?? { rect: object.rect, radius: 0 };
  const parts = object.parts.map(part => {
    const moving = !!part.pose;
    let pairs: Witness[] = [];
    const geometry = profileGeometry(profiles[part.profile]!);
    if ((geometry.positions.length / 3) * ((moving ? steps : 0) + 1) > BUCKETED_SAMPLES) pairs = bucketedWitnesses(part, geometry, moving ? steps : 0, bounds);
    else for (let step = 0; step <= (moving ? steps : 0); step++) {
      const vertices = posedVertices(part, profiles[part.profile]!, moving ? step / steps : 0);
      for (let index = 0; index < vertices.length; index += 3) {
        pairs.push({ inset: -roundedBoxDistance(vertices[index]!, vertices[index + 1]!, bounds.rect, bounds.radius ?? 0), height: vertices[index + 2]! });
      }
    }
    // Pareto frontier, separately above and below the face: a point at +h drifts more than one at −h (D / (D − h)
    // against D / (D + h)), so heights of opposite sign never dominate each other. By |height| descending, keep a pair
    // only if its inset is below every taller pair's of the same sign.
    const frontier: Witness[] = [];
    for (const side of [pairs.filter(pair => pair.height >= 0), pairs.filter(pair => pair.height < 0)]) {
      side.sort((a, b) => Math.abs(b.height) - Math.abs(a.height) || a.inset - b.inset);
      let least = Infinity;
      for (const pair of side) if (pair.inset < least - 1e-9) { frontier.push(pair); least = pair.inset; }
    }
    return frontier;
  });
  return { steps, parts };
}

/** The layer's 2D similarity (`DOMMatrix` a–f) and its scale, or undefined when it is not a similarity. */
export function similarity(matrix: { a: number; b: number; c: number; d: number; e: number; f: number; is2D?: boolean; m33?: number; m34?: number; m14?: number; m24?: number; m44?: number; m43?: number; m31?: number; m32?: number; m13?: number; m23?: number }) {
  if (matrix.is2D === false) return undefined;
  const { a, b, c, d } = matrix, scale = Math.hypot(a, b);
  if (!(scale > 1e-9) || Math.abs(Math.hypot(c, d) - scale) > 1e-6 * scale || Math.abs(a * c + b * d) > 1e-6 * scale * scale || a * d - b * c <= 0) return undefined;
  return { a, b, c, d, e: matrix.e, f: matrix.f, scale };
}
/**
 * The whole-layer budget ladder of an instrument layer, in the order of its note: the first rung the layer fails steps
 * every object down, for that reason and detail. `undefined` when the layer passes every rung. `faceMaterials` is
 * asked only when the materials rung fails. Pure (#275).
 */
export function layerBudget(layer: { orderUnavailable?: string; similarity: boolean; parts: number; materials: number; faceMaterials: () => number; kinds: number; stageParts: number }):
  { reason: "order-unavailable" | "transform" | "budget"; detail: string } | undefined {
  if (layer.orderUnavailable) return { reason: "order-unavailable", detail: layer.orderUnavailable };
  if (!layer.similarity) return { reason: "transform", detail: "the layer's matrix is not a similarity (rotation, uniform scale and translation)" };
  if (layer.parts > INSTRUMENT_PARTS_PER_LAYER) return { reason: "budget", detail: `${layer.parts} parts in the layer, above ${INSTRUMENT_PARTS_PER_LAYER}` };
  if (layer.materials > INSTRUMENT_MATERIALS) {
    // The face binds 16 too: past that its own primitives are drawn in the first 16 face materials (the layer is stepped down already).
    const face = layer.faceMaterials();
    return { reason: "budget", detail: `${layer.materials} materials in the layer, above ${INSTRUMENT_MATERIALS}${face > INSTRUMENT_MATERIALS ? `; ${face} face materials, above ${INSTRUMENT_MATERIALS}` : ""}` };
  }
  if (layer.kinds > INSTRUMENT_KINDS_CEILING) return { reason: "budget", detail: `${layer.kinds} part kinds in the layer, above ${INSTRUMENT_KINDS_CEILING}` };
  if (layer.stageParts + layer.parts > INSTRUMENT_PARTS_PER_STAGE) return { reason: "budget", detail: `${layer.stageParts + layer.parts} parts on the stage, above ${INSTRUMENT_PARTS_PER_STAGE}` };
  return undefined;
}
/**
 * The triangle budget of a layer's custom parts: `triangles[index]` is what object `index` still draws (0 for one already
 * stepped down). Past `limit`, the last objects holding any step down, until the layer fits. Returns their indices, last
 * object first. Pure (#275).
 */
export function triangleBudget(triangles: readonly number[], limit: number): number[] {
  let total = 0;
  for (const value of triangles) total += value;
  const over: number[] = [];
  for (let index = triangles.length - 1; index >= 0 && total > limit; index--) {
    if (!triangles[index]) continue;
    total -= triangles[index]!;
    over.push(index);
  }
  return over;
}
/** Where a layer stands on the stage: its similarity, the vanishing point (canvas px) and the camera distance. */
export interface Placement { matrix: { a: number; b: number; c: number; d: number; e: number; f: number; scale: number }; vanish: Vec2; distance: number }

/**
 * Whether an object's `bounds` lie inside its layer's box (0, 0, width, height), within half a pixel: parts drawn outside
 * it would cover other content. The half pixel keeps a control laid out flush with a fractional layer edge (headful
 * scrollbars put layers on fractional pixels) drawn as parts; containment still keeps every vertex 0.5 px inside `bounds`.
 */
export const BOUNDS_TOLERANCE = 0.5;
export function boundsInside(object: InstrumentObject, extent: { width: number; height: number }): boolean {
  const [x, y, width, height] = (object.bounds ?? { rect: object.rect }).rect;
  return x >= -BOUNDS_TOLERANCE && y >= -BOUNDS_TOLERANCE && x + width <= extent.width + BOUNDS_TOLERANCE && y + height <= extent.height + BOUNDS_TOLERANCE;
}
/** The outcome of checking one object at one placement. */
export interface Containment { contained: boolean; part: number; inset: number; overshoot: number; exact: boolean }

/**
 * 2D.9 at a placement. First the frontier bound: a point at height `h` drifts at most `r · |h| / (D − h)` on screen, with
 * `r` the distance from the vanishing point to the object's farthest bounds corner, so if every frontier pair keeps at
 * least 0.5 px of inset after that drift the object is contained. Otherwise every vertex is projected at every step at
 * this placement (`exact`). `inset` is the smallest projected inset in canvas px (negative outside), `overshoot` how
 * far that vertex lies past `bounds`, and `part` the binding part.
 */
export function checkContainment(object: InstrumentObject, profiles: Record<string, InstrumentProfile>, frontier: ContainmentFrontier, placement: Placement): Containment {
  const { matrix: m, vanish: [vx, vy], distance } = placement, bounds = object.bounds ?? { rect: object.rect, radius: 0 };
  const [bx, by, bw, bh] = bounds.rect;
  const reach = Math.max(...[[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]].map(([x, y]) =>
    Math.hypot(m.a * x! + m.c * y! + m.e - vx, m.b * x! + m.d * y! + m.f - vy)));
  let fast = Infinity, fastPart = 0;
  frontier.parts.forEach((pairs, index) => {
    for (const pair of pairs) {
      const height = pair.height * m.scale;
      const value = pair.inset * m.scale - (height >= distance ? Infinity : drift(reach, height, distance));
      if (value < fast) { fast = value; fastPart = index; }
    }
  });
  if (fast >= CONTAINMENT_MARGIN) return { contained: true, part: fastPart, inset: fast, overshoot: 0, exact: false };
  // The exact projection: every vertex at every step, mapped to the canvas, projected and mapped back.
  const det = m.a * m.d - m.b * m.c;
  let least = Infinity, part = 0;
  // The posed vertices are transformed in place of `posedVertices` (no array per vertex): a dense mesh near the limit pays this
  // every frame its layer moves.
  const [left, top, width, height] = bounds.rect, radius = Math.max(0, Math.min(bounds.radius ?? 0, width / 2, height / 2)), cx = left + width / 2, cy = top + height / 2;
  const hx = width / 2 - radius, hy = height / 2 - radius;
  object.parts.forEach((entry, index) => {
    const moving = !!entry.pose, positions = profileGeometry(profiles[entry.profile]!).positions;
    for (let step = 0; step <= (moving ? frontier.steps : 0); step++) {
      const pose = partMatrix(entry, moving ? step / frontier.steps : 0);
      for (let at = 0; at < positions.length; at += 3) {
        const gx = positions[at]!, gy = positions[at + 1]!, gz = positions[at + 2]!;
        const x = pose[0]! * gx + pose[4]! * gy + pose[8]! * gz + pose[12]!, y = pose[1]! * gx + pose[5]! * gy + pose[9]! * gz + pose[13]!;
        const z = (pose[2]! * gx + pose[6]! * gy + pose[10]! * gz + pose[14]!) * m.scale;
        if (z >= distance) { least = -Infinity; part = index; return; }
        const k = distance / (distance - z);
        const sx = vx + (m.a * x + m.c * y + m.e - vx) * k - m.e, sy = vy + (m.b * x + m.d * y + m.f - vy) * k - m.f;
        // Back to layer px through the inverse of the 2 × 2 part.
        const lx = (m.d * sx - m.c * sy) / det, ly = (-m.b * sx + m.a * sy) / det;
        const qx = Math.abs(lx - cx) - hx, qy = Math.abs(ly - cy) - hy;
        const inset = -(Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) + Math.min(Math.max(qx, qy), 0) - radius) * m.scale;
        if (inset < least) { least = inset; part = index; }
      }
    }
  });
  return { contained: least >= CONTAINMENT_MARGIN, part, inset: least, overshoot: Math.max(0, -least), exact: true };
}

// ---------------------------------------------------------------------------------------------------------------------
// Casters (2D.7) and the face.

/** A profile's local bounds: x, y and z ranges, and its largest radius about the z axis. */
const boundsCache = new WeakMap<PartGeometry, { low: Vec3; high: Vec3; radius: number }>();
export function profileBounds(shape: InstrumentProfile) {
  const geometry = profileGeometry(shape), cached = boundsCache.get(geometry);
  if (cached) return cached;
  const values = geometry.positions;
  const low: Vec3 = [Infinity, Infinity, Infinity], high: Vec3 = [-Infinity, -Infinity, -Infinity];
  let radius = 0;
  for (let index = 0; index < values.length; index += 3) {
    for (let axis = 0; axis < 3; axis++) { low[axis] = Math.min(low[axis]!, values[index + axis]!); high[axis] = Math.max(high[axis]!, values[index + axis]!); }
    radius = Math.max(radius, Math.hypot(values[index]!, values[index + 1]!));
  }
  const result = { low, high, radius };
  boundsCache.set(geometry, result);
  return result;
}
/**
 * What a part casts on the face at `t` (2D.7): its `caster`, `null` for none, or (omitted) the rounded box bounding the
 * posed part's orthographic footprint at the part's mean height. A lathe that does not tilt is a disc about its posed
 * axis; any other part takes the box around its posed local bounds (exact for parts that slide or travel, slightly
 * larger for a turned prism). A mesh takes the xy extent of its posed convex hull (`meshFootprint`), a rounded box as round
 * as the hull, and `limit` (the object's bounds and the light's offset per px of height) caps its height so that the
 * shadow stays inside the box, as the Fader's helper does (`capCasterHeight`). Constant time per part (the hull's
 * points, not the mesh's), so casters follow poses every frame.
 */
export function partCaster(part: InstrumentPart, shape: InstrumentProfile, t: number, bounds = profileBounds(shape),
  limit?: { box: Box; light: [number, number] }): InstrumentCaster | null {
  if (part.caster !== undefined) return part.caster;
  const m = partMatrix(part, t), tilted = (part.pose?.from.tilt ?? 0) !== 0 || (part.pose?.to.tilt ?? 0) !== 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
  if (shape.type === "mesh") {
    const footprint = meshFootprint(profileGeometry(shape));
    for (const z of tilted ? [footprint.low[2], footprint.high[2]] : [footprint.low[2]]) for (let at = 0; at < footprint.hull.length; at += 2) {
      const [px, py] = transform(m, footprint.hull[at]!, footprint.hull[at + 1]!, z);
      minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py);
    }
    for (const x of [footprint.low[0], footprint.high[0]]) for (const y of [footprint.low[1], footprint.high[1]]) for (const z of [footprint.low[2], footprint.high[2]]) {
      const [, , pz] = transform(m, x, y, z);
      minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz);
    }
    const height = (minZ + maxZ) / 2, width = maxX - minX, length = maxY - minY;
    if (!(height > 0) || !(width > 0) || !(length > 0)) return null;
    const rect: Box = [minX, minY, width, length];
    const capped = limit ? capCasterHeight(rect, height, limit.box, limit.light) : height;
    return capped > 0 ? { rect, radius: footprint.roundness * Math.min(width, length) / 2, height: capped } : null;
  }
  if (shape.type === "lathe" && !tilted) {
    const [cx, cy, z0] = transform(m, 0, 0, bounds.low[2]);
    minX = cx - bounds.radius; maxX = cx + bounds.radius; minY = cy - bounds.radius; maxY = cy + bounds.radius;
    minZ = z0; maxZ = z0 + bounds.high[2] - bounds.low[2];
  } else {
    for (const x of [bounds.low[0], bounds.high[0]]) for (const y of [bounds.low[1], bounds.high[1]]) for (const z of [bounds.low[2], bounds.high[2]]) {
      const [px, py, pz] = transform(m, x, y, z);
      minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py); maxY = Math.max(maxY, py); minZ = Math.min(minZ, pz); maxZ = Math.max(maxZ, pz);
    }
  }
  const height = (minZ + maxZ) / 2, width = maxX - minX, length = maxY - minY;
  if (!(height > 0) || !(width > 0) || !(length > 0)) return null;
  const radius = shape.type === "lathe" ? Math.min(width, length) / 2 : shape.type === "prism" ? Math.min(shape.radius ?? 0, width / 2, length / 2) : 0;
  return { rect: [minX, minY, width, length], radius, height };
}

/** One part kind: one mesh and material, thin-instanced (design language section 6, *Part budgets*). */
export interface PartKind { key: string; profile: string; material: string; captured: boolean; glass?: "lens" | "window"; instances: { object: number; part: number }[] }
/** The kind a part belongs to: parts that share profile, material, `captured` and glass mode are one kind (one mesh, one material). */
export const partKindKey = (part: Pick<InstrumentPart, "profile" | "material" | "captured" | "glass">): string =>
  `${part.profile}\u0000${part.material}\u0000${part.captured ? 1 : 0}\u0000${part.glass ?? ""}`;
/** The part kinds of a scene in first-appearance order (glass parts are kinds of their own, drawn by the glass shader). */
export function partKinds(scene: InstrumentScene): PartKind[] {
  const kinds = new Map<string, PartKind>();
  scene.objects.forEach((object, objectIndex) => object.parts.forEach((part, partIndex) => {
    const captured = part.captured === true, key = partKindKey(part);
    let kind = kinds.get(key);
    if (!kind) { kind = { key, profile: part.profile, material: part.material, captured, ...(part.glass ? { glass: part.glass } : {}), instances: [] }; kinds.set(key, kind); }
    kind.instances.push({ object: objectIndex, part: partIndex });
  }));
  return [...kinds.values()];
}
/**
 * The structure (profiles, materials, the set of part kinds, the light and the environment) and the layout (each part's
 * kind, in order) of a scene.
 */
function structureOf(scene: InstrumentScene) {
  const keys = new Set<string>();
  let layout = "";
  for (const object of scene.objects) {
    for (const part of object.parts) {
      const key = partKindKey(part);
      keys.add(key);
      layout += `${key}\u0001`;
    }
    layout += "\u0002";
  }
  // The light and the environment are built into the scene (key light, fill, studio image and rotation, material
  // environment intensity), so a change to them rebuilds it like a new profile does; so is the clustered light
  // container, which a scene has when it has an `emitters` field (emitter values themselves update in place).
  return { structure: JSON.stringify([scene.profiles, scene.materials, [...keys].sort(), scene.light, scene.environment, scene.emitters !== undefined]), layout };
}
function derivedOf(scene: InstrumentScene): Derived {
  let cached = derived.get(scene);
  if (!cached) {
    cached = { ...structureOf(scene), parts: scene.objects.reduce((sum, object) => sum + object.parts.length, 0) };
    derived.set(scene, cached);
  }
  return cached;
}
/** What the scene is built from (profiles, materials, part kinds, light, environment): only a rebuild changes it; counts do not. */
export function instrumentStructure(scene: InstrumentScene): string {
  return derivedOf(scene).structure;
}
/** Each part's kind, in order: equal layouts give equal `partKinds`. */
export function instrumentLayout(scene: InstrumentScene): string {
  return derivedOf(scene).layout;
}
const samePose = (x?: InstrumentPose, y?: InstrumentPose) => (x?.travel ?? 0) === (y?.travel ?? 0) && (x?.turn ?? 0) === (y?.turn ?? 0)
  && (x?.tilt ?? 0) === (y?.tilt ?? 0) && (x?.axis ?? 0) === (y?.axis ?? 0) && (x?.slide?.[0] ?? 0) === (y?.slide?.[0] ?? 0)
  && (x?.slide?.[1] ?? 0) === (y?.slide?.[1] ?? 0) && (x?.pivot?.[0] ?? 0) === (y?.pivot?.[0] ?? 0)
  && (x?.pivot?.[1] ?? 0) === (y?.pivot?.[1] ?? 0) && (x?.pivot?.[2] ?? 0) === (y?.pivot?.[2] ?? 0);
/**
 * Whether two scenes of the same structure place the same geometry, apart from `t` and states: the same objects' bounds
 * and the same parts (profile, `at`, pose stops, casters), so containment over the whole travel and the face shadows are
 * unchanged. Numbers are compared and nothing is serialized, so it is cheap enough for every frame.
 */
export function sameGeometry(a: InstrumentScene, b: InstrumentScene): boolean {
  if (a === b) return true;
  if (a.objects.length !== b.objects.length) return false;
  for (let index = 0; index < a.objects.length; index++) {
    const p = a.objects[index]!, q = b.objects[index]!, pb = p.bounds ?? { rect: p.rect, radius: 0 }, qb = q.bounds ?? { rect: q.rect, radius: 0 };
    if (p.parts.length !== q.parts.length || (pb.radius ?? 0) !== (qb.radius ?? 0) || pb.rect.some((value, at) => value !== qb.rect[at])) return false;
    for (let at = 0; at < p.parts.length; at++) {
      const r = p.parts[at]!, s = q.parts[at]!;
      if (r.profile !== s.profile || r.glass !== s.glass || r.at[0] !== s.at[0] || r.at[1] !== s.at[1] || r.at[2] !== s.at[2] || !!r.pose !== !!s.pose) return false;
      if (r.pose && (!samePose(r.pose.from, s.pose!.from) || !samePose(r.pose.to, s.pose!.to))) return false;
      // Casters do not change containment, but they change what the face shadows draw.
      const c = r.caster, d = s.caster;
      if (c !== d && (!c || !d || c.height !== d.height || c.radius !== d.radius || c.rect.some((value, index) => value !== d.rect[index]))) return false;
    }
  }
  return true;
}
/**
 * Whether the box a layer has now is not the one a scene was judged at, while the scene itself is the one that was judged
 * there: it declares the same `extent` as `judged` did (same width and height) and the layer's box has changed. Core keeps
 * such a scene's verdict until a scene built for the new box arrives, because the producer can only answer a layout change
 * after core's own observer has drawn it.
 */
export function staleLayout(judged: InstrumentScene, scene: InstrumentScene, judgedExtent: { width: number; height: number }, extent: { width: number; height: number }): boolean {
  return (judgedExtent.width !== extent.width || judgedExtent.height !== extent.height)
    && judged.extent.width === scene.extent.width && judged.extent.height === scene.extent.height;
}
/** The number of parts a scene describes. */
export function instrumentPartCount(scene: InstrumentScene): number {
  return derivedOf(scene).parts;
}
/** A key for what an object's containment depends on, apart from where its layer stands: everything but `t` and states. */
export function containmentKey(object: InstrumentObject, profiles: Record<string, InstrumentProfile>): string {
  // A reference counts once its triangles are there: the same shape is a different thing to check.
  return JSON.stringify([object.bounds ?? object.rect, object.parts.map(part => [profiles[part.profile], meshReady(profiles[part.profile]!), part.at, part.pose ?? null])]);
}

// ---------------------------------------------------------------------------------------------------------------------
// Custom parts (core work item 5).

/** Whether a profile has its triangles: always, except a mesh reference whose file is not loaded (yet, or at all). */
export const meshReady = (shape: InstrumentProfile): boolean => shape.type !== "mesh" || meshGeometry(shape) !== undefined;
const twins = new WeakMap<InstrumentPart[], Int16Array>();
/** For each stand-in part (`fallbackFor`) the index of its custom part, the next part without the mark; -1 for any other part. */
function twinsOf(parts: InstrumentPart[]): Int16Array {
  let result = twins.get(parts);
  if (!result) {
    result = new Int16Array(parts.length).fill(-1);
    for (let index = 0; index < parts.length; index++) {
      if (!parts[index]!.fallbackFor) continue;
      let next = index + 1;
      while (next < parts.length && parts[next]!.fallbackFor) next++;
      result[index] = next < parts.length ? next : -1;
    }
    twins.set(parts, result);
  }
  return result;
}
/**
 * Whether part `index` of `object` is drawn: a custom part once it has its triangles, a stand-in only until then, every other
 * part always.
 */
export function partDrawn(object: InstrumentObject, index: number, profiles: Record<string, InstrumentProfile>): boolean {
  const part = object.parts[index]!;
  if (part.fallbackFor) { const twin = twinsOf(object.parts)[index]!; return twin < 0 || !meshReady(profiles[object.parts[twin]!.profile]!); }
  return meshReady(profiles[part.profile]!);
}
/** A mesh profile of a scene, by name. */
export interface MeshReference { name: string; shape: MeshProfile }
/** The scene's mesh profiles that are references to a file (the asset store loads these). */
export function meshReferences(scene: InstrumentScene): MeshReference[] {
  return Object.entries(scene.profiles).flatMap(([name, shape]) => (shape.type === "mesh" && shape.source ? [{ name, shape: shape as MeshProfile }] : []));
}
/** The custom parts of a scene: each part whose profile is a mesh, with the profile's name. */
export function customParts(scene: InstrumentScene): { object: number; part: number; profile: string }[] {
  return scene.objects.flatMap((object, objectIndex) => object.parts.flatMap((part, partIndex) => (scene.profiles[part.profile]?.type === "mesh" ? [{ object: objectIndex, part: partIndex, profile: part.profile }] : [])));
}
