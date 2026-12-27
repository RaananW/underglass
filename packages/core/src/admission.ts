/**
 * Functional admission probe. Instead of trusting that the HTML-in-Canvas methods exist, admission
 * builds a tiny drawable element and checks the resulting pixels (`verifyProbePixels`), native hit
 * geometry (`verifyProbeGeometry`) and whether hits stop at the canvas edge (`verifyFrameBounds`).
 * It builds on the native helpers in `native.ts`.
 */
import { validateAppliedGeometry, type DrawableCanvas } from "./native.js";

// Expected RGBA of the two probe marker points: the red body and the green inner band.
const colors = [[207, 37, 83, 255], [31, 179, 113, 255]];

/**
 * Where native hit testing for `host` is asked: the shadow root it is in, when it is in one (the document retargets every hit
 * inside a shadow tree to the shadow host, so the probe would never be found), otherwise its document.
 */
function hitRoot(host: DrawableCanvas): DocumentOrShadowRoot {
  const root = host.getRootNode();
  return root instanceof ShadowRoot ? root : host.ownerDocument;
}

type Point = { x: number; y: number };

/** The innermost element that native hit testing finds at a point of the canvas (CSS px from its border box). */
function hitAt(host: DrawableCanvas, point: Point): Element | null {
  const rect = host.getBoundingClientRect();
  return hitRoot(host).elementFromPoint(rect.x + point.x, rect.y + point.y);
}

/**
 * Whether the canvas, or something in it, takes the pointer at every one of `points`. If not, a page element is over the canvas
 * there (or an ancestor clips it), and a hit at that point says nothing about how the browser hit-tests the canvas's content.
 */
function uncovered(host: DrawableCanvas, points: Point[]): boolean {
  return points.every(point => { const hit = hitAt(host, point); return !!hit && host.contains(hit); });
}

/** At most this many places are looked at along each axis of the visible stage. */
const MAX_PLACES = 12;

/**
 * The places to try a proof at, as centres in the canvas's content box (CSS px): `first`, then a grid over the part of the
 * content box that is in the viewport, `margin` away from its edges and at least `margin` apart.
 */
function* places(host: DrawableCanvas, origin: Point, first: Point, margin: number): Generator<Point> {
  yield first;
  const view = host.ownerDocument.defaultView!, style = view.getComputedStyle(host), rect = host.getBoundingClientRect();
  const axis = (start: number, size: number, viewport: number) => {
    const low = Math.max(0, -start) + margin, high = Math.min(size, viewport - start) - margin;
    if (high < low) return [];
    const count = Math.min(MAX_PLACES, Math.floor((high - low) / margin) + 1);
    return Array.from({ length: count }, (_, index) => count === 1 ? low : low + (high - low) * index / (count - 1));
  };
  const xs = axis(rect.x + origin.x, host.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight), view.innerWidth);
  const ys = axis(rect.y + origin.y, host.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom), view.innerHeight);
  for (const y of ys) for (const x of xs) yield { x, y };
}

/**
 * Builds the admission probe: a small two-colour `drawable` element appended to the capture canvas
 * `host`, plus the canvas-space transform and clip used to test it. `points` are two interior marker
 * points (one per colour band, in the element's local space) and `clipped` is a point the clip must
 * exclude. The probe goes near the visible stage's top left corner, or, when a page element takes the
 * pointer there, to the first place where none does; call it while the canvas takes the pointer.
 * Throws when the canvas is too small (under 16 CSS pixels per axis) to host it.
 */
export function createAdmissionProbe(host: DrawableCanvas, origin: Point = { x: 0, y: 0 }) {
  const extent = Math.min(32, Math.floor(Math.min(host.width, host.height) / 4));
  if (extent < 4) throw new Error("Functional admission requires a capture surface of at least 16 CSS pixels per axis");
  // Marker points sit well inside their colour band and the clip. Chromium clips hits on a
  // rotated layer to the clip's canvas-space bounding box, not the rotated rectangle
  // (crbug.com/573454036, WICG html-in-canvas#186), so the clipped point lies beyond that box:
  // top right, where the rotated clip edge leans inward. Every margin is several CSS pixels, so
  // fractional canvas offsets cannot flip a result.
  const points = [{ x: extent * 0.15, y: extent / 2 }, { x: extent * 0.52, y: extent / 2 }];
  const clipped = { x: extent * 0.9, y: extent * 0.15 };
  // Hit verification needs the probe inside the viewport: place it in the visible
  // part of the canvas (a scrolled page still admits); fully offscreen stays refused.
  const rect = host.getBoundingClientRect(), view = host.ownerDocument.defaultView!;
  const place = (start: number, size: number, viewport: number) => {
    const visible = Math.max(0, -start), limit = Math.min(size, viewport - start);
    return visible > 0 && visible + extent * 3 <= limit ? visible + extent * 1.5 : extent * 1.5;
  };
  const at = (centre: Point) => new DOMMatrix().translate(centre.x, centre.y).rotate(11).scale(0.75);
  const first = { x: place(rect.x, rect.width, view.innerWidth), y: place(rect.y, rect.height, view.innerHeight) };
  let matrix = at(first);
  for (const centre of places(host, origin, first, extent * 1.5)) {
    const candidate = at(centre);
    const free = uncovered(host, [...points, clipped].map(point => candidate.transformPoint(point)).map(point => ({ x: origin.x + point.x, y: origin.y + point.y })));
    if (free) { matrix = candidate; break; }
  }
  const { element } = appendProbe(host, extent);
  return { element, extent, matrix, points, clipped,
    clip: { x: 0, y: 0, width: extent * 0.75, height: extent } };
}

/** Appends the two-colour drawable probe element, `extent` CSS px square, to the canvas. */
function appendProbe(host: DrawableCanvas, extent: number) {
  const element = host.ownerDocument.createElement("div");
  const half = host.ownerDocument.createElement("div");
  element.setAttribute("drawable", "");
  element.setAttribute("aria-hidden", "true");
  // Forced colours repaint every element that does not opt out, which would recolour the marker pixels read
  // back below. `forced-color-adjust:none` must follow `all:initial` (which resets it to `auto`) and sits on
  // both elements. Only this internal probe opts out: user content is captured as painted, in forced colours.
  element.style.cssText = `all:initial;forced-color-adjust:none;display:block;position:absolute;left:0;top:0;width:${extent}px;height:${extent}px;background:rgb(207,37,83);pointer-events:auto;`;
  half.style.cssText = `all:initial;forced-color-adjust:none;display:block;position:absolute;left:35%;top:0;width:35%;height:100%;background:rgb(31,179,113);`;
  element.append(half);
  host.append(element);
  return { element, extent };
}

/**
 * Checks that the two marker pixels read back from `stage` (the native capture or the GPU output)
 * match the probe colours within 2 levels per channel. Throws when pixels are missing or wrong.
 */
export function verifyProbePixels(pixels: number[][], stage: "native" | "GPU"): void {
  if (pixels.length !== colors.length || pixels.some((pixel, index) =>
    pixel.length !== 4 || pixel.some((value, channel) =>
      !Number.isFinite(value) || Math.abs(value - colors[index]![channel]!) > 2))) {
    throw new Error(`Functional ${stage} capture probe returned missing or incorrect marker pixels`);
  }
}

/**
 * Applies the probe's transform and clip (offset by `origin`, the canvas content-box origin) and
 * proves native hit geometry with `elementFromPoint`: both interior markers must hit the probe and
 * the clipped point must not. Throws when the geometry is not applied, a probe point is outside the
 * viewport (hit testing cannot be verified) or a hit result is wrong. Returns the evidence.
 */
export function verifyProbeGeometry(host: DrawableCanvas, probe: ReturnType<typeof createAdmissionProbe>,
  origin = { x: 0, y: 0 }) {
  const matrix = new DOMMatrix().translate(origin.x, origin.y).multiply(probe.matrix);
  host.updateElementGeometry(probe.element, { canvasTransform: matrix, canvasClip: probe.clip });
  validateAppliedGeometry(host, probe.element, matrix);
  const rect = host.getBoundingClientRect();
  const locations = [...probe.points, probe.clipped]
    .map(point => matrix.transformPoint(point))
    .map(point => ({ x: rect.x + point.x, y: rect.y + point.y }));
  const doc = host.ownerDocument;
  const view = doc.defaultView!;
  const inViewport = locations.every(point => point.x >= 0 && point.y >= 0
    && point.x < view.innerWidth && point.y < view.innerHeight);
  // A plain `Error` carrying a code, so the reason text (`Error: …`) stays what it was.
  if (!inViewport) throw Object.assign(new Error("Functional native clipping is unproven: admission deferred until the owning output probe is inside the viewport; explicitly enable again when visible"), { code: "offscreen" as const });
  const hits = locations.map(point => {
    const hit = hitRoot(host).elementFromPoint(point.x, point.y);
    return hit === probe.element || !!hit && probe.element.contains(hit);
  });
  // The probe was placed where the stage is free, if there was such a place, so a miss under a page element is that element's.
  if ((!hits[0] || !hits[1]) && !uncovered(host, locations.map(point => ({ x: point.x - rect.x, y: point.y - rect.y })))) {
    throw new Error("Functional native geometry/clip probe failed interior/clipped hit testing (possibly occluded): a page element covers the stage wherever the probe could be placed; enable again when it is gone");
  }
  if (!hits[0] || !hits[1] || hits[2]) throw new Error("Functional native geometry/clip probe failed interior/clipped hit testing (possibly occluded)");
  return { expected: [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f],
    actual: Array.from(host.getElementTransform(probe.element).toFloat64Array()), hits,
    hitCheck: "elementFromPoint: two interiors and one clipped exterior" };
}

/**
 * Coded reasons for a refused admission, for a page to act on without reading the reason text (whose wording is not
 * an API). `"offscreen"`: the admission probe could not be placed inside the viewport, so native hits are unproven
 * until enough of the stage is visible; `enable({ whenVisible: true })` waits for that and admits then (#335).
 */
export type AdmissionReasonCode = "offscreen";
/** The code an admission error carries, if any. */
export function admissionReasonCode(error: unknown): AdmissionReasonCode | undefined {
  return error instanceof Error && Reflect.get(error, "code") === "offscreen" ? "offscreen" : undefined;
}

/** Outcome of `verifyFrameBounds`; see there for what each value means. */
export type FrameBounds = "bounded" | "unbounded" | "unverifiable";

/**
 * Functional proof that native hit testing stops at the output canvas content
 * box. The probe is rotated across one visible content edge with no clip beyond
 * its own extent: the inner half must hit the probe and the outer half must not.
 * When that holds, a transformed layer crossing the frame edge needs no extra
 * frame clip, because the canvas bounds its GPU pixels and its native hits alike.
 * `unverifiable` means no content edge is visible with room on both sides, or the
 * inner half is occluded; callers then keep the frame clip requirement.
 */
export function verifyFrameBounds(host: DrawableCanvas, probe: ReturnType<typeof createAdmissionProbe>,
  origin = { x: 0, y: 0 }): { result: FrameBounds; edge?: string; hits?: boolean[] } {
  const view = host.ownerDocument.defaultView!;
  const style = view.getComputedStyle(host);
  const rect = host.getBoundingClientRect();
  const width = host.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  const height = host.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
  const content = { left: rect.x + origin.x, top: rect.y + origin.y, right: rect.x + origin.x + width, bottom: rect.y + origin.y + height };
  const margin = probe.extent;
  const visible = (low: number, high: number, limit: number) => {
    const start = Math.max(low, 0), end = Math.min(high, limit);
    return end - start > margin * 2 ? (start + end) / 2 : undefined;
  };
  const middleY = visible(content.top, content.bottom, view.innerHeight);
  const middleX = visible(content.left, content.right, view.innerWidth);
  const fits = (value: number, low: number, high: number) => value - margin >= low && value + margin <= high;
  const edges = [
    { edge: "right", at: { x: content.right, y: middleY }, angle: 0, ok: middleY !== undefined && fits(content.right, Math.max(content.left, 0), view.innerWidth) },
    { edge: "bottom", at: { x: middleX, y: content.bottom }, angle: 90, ok: middleX !== undefined && fits(content.bottom, Math.max(content.top, 0), view.innerHeight) },
    { edge: "left", at: { x: content.left, y: middleY }, angle: 180, ok: middleY !== undefined && fits(content.left, 0, Math.min(content.right, view.innerWidth)) },
    { edge: "top", at: { x: middleX, y: content.top }, angle: 270, ok: middleX !== undefined && fits(content.top, 0, Math.min(content.bottom, view.innerHeight)) },
  ];
  const candidate = edges.find(entry => entry.ok);
  if (!candidate) return { result: "unverifiable" };
  const half = probe.extent / 2;
  // Local +x points out of the canvas; 11 degrees keeps the probe non-axis-aligned.
  const matrix = new DOMMatrix().translate(candidate.at.x! - rect.x, candidate.at.y! - rect.y)
    .rotate(candidate.angle + 11).translate(-half, -half);
  host.updateElementGeometry(probe.element, { canvasTransform: matrix, canvasClip: { x: 0, y: 0, width: probe.extent, height: probe.extent } });
  validateAppliedGeometry(host, probe.element, matrix);
  const hits = [{ x: probe.extent * .15, y: half }, { x: probe.extent * .85, y: half }]
    .map(point => matrix.transformPoint(point))
    .map(point => {
      const hit = hitRoot(host).elementFromPoint(rect.x + point.x, rect.y + point.y);
      return hit === probe.element || !!hit && probe.element.contains(hit);
    });
  return { result: !hits[0] ? "unverifiable" : hits[1] ? "unbounded" : "bounded", edge: candidate.edge, hits };
}

/**
 * Outcome of `verifyProjectiveHits`. `proven` and `failed` were observed on the free stage. `covered`: a page element took the
 * pointer at every place tried. `unverifiable`: no place is in the viewport, or the stage is too small for the witnesses.
 * Only `proven` allows tilt; `covered` and `unverifiable` say nothing about the browser and may be asked again.
 */
export type ProjectiveHits = { result: "proven" | "failed" | "covered" | "unverifiable"; hits?: boolean[] };

/**
 * Functional proof that native hit testing follows a projective (tilted) `canvasTransform` through its perspective,
 * as P0.1 showed: the probe is tilted 50 degrees about its vertical axis, viewed from its own size away, so its near
 * edge magnifies and its far edge shrinks. A point inside the projected probe that a flat stand-in (the same matrix
 * without perspective) would miss must hit; a point inside the flat stand-in but outside the projected probe must
 * not. Margins under 1.5 CSS px are `unverifiable`.
 *
 * The proof is made at the first place where both points are in the viewport and the canvas takes the pointer. Both answers
 * must change there: the probe is first put, untilted, over the second point only. So neither a page element nor an
 * answer the browser kept from before the tilt can stand in for a hit or a miss. Chromium does keep them: until the DOM
 * changes, `elementFromPoint` at a point it was just asked about ignores `updateElementGeometry` (seen on Canary
 * 162.0.8242.0; compare crbug.com/592087362), hence the attribute written before each look.
 *
 * Without `probe` a temporary element is used, and only once a free place is found: the later proof, while GPU presents.
 */
export function verifyProjectiveHits(host: DrawableCanvas, probe?: { element: HTMLElement; extent: number; matrix: DOMMatrix },
  origin: Point = { x: 0, y: 0 }): ProjectiveHits {
  const extent = probe?.extent ?? Math.min(32, Math.floor(Math.min(host.clientWidth, host.clientHeight) / 4)), half = extent / 2;
  if (extent < 4) return { result: "unverifiable" };
  // Matrices and points relative to the probe's centre.
  const tilted = new DOMMatrix(`perspective(${extent}px) rotateY(50deg) translate(${-half}px, ${-half}px)`);
  const flat = new DOMMatrix(`rotateY(50deg) translate(${-half}px, ${-half}px)`);
  const projectPoint = (m: DOMMatrixReadOnly, x: number, y: number) => { const p = m.transformPoint({ x, y }); return { x: p.x / p.w, y: p.y / p.w }; };
  // Local position of a canvas point under a matrix, through the inverse homography of its z = 0 plane.
  const unproject = (m: DOMMatrixReadOnly, point: { x: number; y: number }) => {
    const [[a, b, c], [d, e, f], [g, h, i]] = [[m.m11, m.m21, m.m41], [m.m12, m.m22, m.m42], [m.m14, m.m24, m.m44]] as const;
    const det = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
    const inv = [[(e * i - f * h) / det, (c * h - b * i) / det, (b * f - c * e) / det], [(f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det],
      [(d * h - e * g) / det, (b * g - a * h) / det, (a * e - b * d) / det]];
    const w = inv[2]![0]! * point.x + inv[2]![1]! * point.y + inv[2]![2]!;
    return { x: (inv[0]![0]! * point.x + inv[0]![1]! * point.y + inv[0]![2]!) / w, y: (inv[1]![0]! * point.x + inv[1]![1]! * point.y + inv[1]![2]!) / w };
  };
  // Signed distance (local px) from the probe square: positive outside.
  const outside = ({ x, y }: { x: number; y: number }) => Math.max(-x, x - extent, -y, y - extent);
  const inside = projectPoint(tilted, extent * 0.08, extent * 0.08);
  const beyond = projectPoint(flat, extent * 0.97, half);
  if (outside(unproject(flat, inside)) < 1.5 || outside(unproject(tilted, beyond)) < 1.5) return { result: "unverifiable" };
  const rect = host.getBoundingClientRect(), view = host.ownerDocument.defaultView!;
  const first = probe ? { x: probe.matrix.e, y: probe.matrix.f } : { x: extent * 1.5, y: extent * 1.5 };
  let onScreen = false;
  for (const place of places(host, origin, first, extent * 1.5)) {
    const centre = { x: origin.x + place.x, y: origin.y + place.y };
    const witnesses = [inside, beyond].map(point => ({ x: centre.x + point.x, y: centre.y + point.y }));
    if (witnesses.some(({ x, y }) => rect.x + x < 0 || rect.y + y < 0 || rect.x + x >= view.innerWidth || rect.y + y >= view.innerHeight)) continue;
    onScreen = true;
    if (!uncovered(host, witnesses)) continue;
    const element = probe?.element ?? appendProbe(host, extent).element;
    try {
      const look = (matrix: DOMMatrix, name: string) => {
        host.updateElementGeometry(element, { canvasTransform: matrix, canvasClip: { x: 0, y: 0, width: extent, height: extent } });
        validateAppliedGeometry(host, element, matrix);
        element.setAttribute("data-look", name);
        return witnesses.map(point => { const hit = hitAt(host, point); return !!hit && element.contains(hit); });
      };
      const before = look(new DOMMatrix().translate(centre.x + beyond.x - half, centre.y + beyond.y - half), "flat");
      const hits = look(new DOMMatrix().translate(centre.x, centre.y).multiply(tilted), "tilted");
      return { result: !before[0] && before[1] && hits[0] && !hits[1] ? "proven" : "failed", hits };
    } finally { if (!probe) element.remove(); }
  }
  return { result: onScreen ? "covered" : "unverifiable" };
}
