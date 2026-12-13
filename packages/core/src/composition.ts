/**
 * Packs layer state into uniform buffers and generates the WGSL that composites layers. Each layer
 * is described by a fixed block of 14 vec4s (see `BLOCK`): the inverse transform, extent, opacity,
 * ripple, up to three effects, the clip, the material and the inverse's projective row. The uploaded inverse layer matrix maps each output
 * pixel back into layer-local space, where the shader applies compiled motion and effects, then samples the
 * captured texture. `renderer.ts` draws one pass per layer (`layerShader`/`layerUniforms`);
 * `compositionShader`/`compositionUniforms` is the single-pass variant. Effect packing is in
 * `effects.ts` and compiled motion in `compiled.ts`.
 */
import type { EffectWrapperOptions } from "@babylonjs/lite";
import { homography, invertRows, validateGeometry } from "./native.js";
import type { Ripple } from "./ripple.js";
import { customDefinition, effectUniforms, isSceneMaterial, materialUniforms, MATERIAL_INTERIOR_CEILING, type EffectDescriptor, type ApplicationEffect, type MaterialDescriptor } from "./effects.js";
import { LAYER_BLOCK_FLOATS, LAYER_PASS_FLOATS, type CompiledMotion } from "./compiled.js";
import { RELIEF_VEC4S, reliefWGSL } from "./relief.js";

/**
 * What the compositor reads from a layer. Optional members are absent for layers without that
 * feature. Coordinates are CSS pixels; `matrix()` maps layer-local to canvas space.
 */
interface CompositeLayer {
  matrix(): DOMMatrix;
  /** Visible region in layer-local pixels; the optional matrix is the layer's canvas-space matrix. */
  clip?(matrix?: DOMMatrixReadOnly): { x: number; y: number; width: number; height: number } | undefined;
  opacity(): number;
  extent: { width: number; height: number };
  /** Captured texture size (`pixel*`) against the layer's CSS size, when they differ. */
  contentExtent?: { width: number; height: number; pixelWidth: number; pixelHeight: number };
  ripple?(): Ripple | undefined;
  effects?(): readonly EffectDescriptor[];
  effectsEnabled?(): boolean;
  /** The layer's persistent material, applied before its effect chain. */
  material?(): MaterialDescriptor | undefined;
  /** Present while a compiled CSS animation drives the layer inside the shader. */
  compiledMotion?(): CompiledMotion | undefined;
}

/** Uniform floats per layer block (14 vec4s): inverse matrix + grid, extent/opacity, ripple, 3 effects, clip, material, projective row. */
const BLOCK = LAYER_BLOCK_FLOATS;
/** vec4s per layer block. */
const BLOCK_VEC4S = BLOCK / 4;

/**
 * What a layer pass is built with beyond the plain layer program: its effect chain's custom definitions (a color
 * function as `effect`, a displacement), and its material, either a custom definition or the built-in relief (which
 * adds the relief uniform binding). Interned by `passShaders`, so passes built for the same combination compare
 * with `===`.
 */
export interface PassShaders { readonly effect?: ApplicationEffect; readonly displacement?: ApplicationEffect; readonly material?: ApplicationEffect; readonly relief: boolean }
// WeakMap-based interning avoids retaining dynamic ApplicationEffect definitions after callers drop them.
const NONE = {};
const RELIEF = {};
const interned = new WeakMap<object, WeakMap<object, WeakMap<object, PassShaders>>>();
const effectKey = (value: ApplicationEffect | undefined): object => value ?? NONE;
const materialKey = (value: ApplicationEffect | "relief" | undefined): object => value === "relief" ? RELIEF : value ?? NONE;
/** The interned combination for `effect`, `material` and `displacement`, or undefined when the pass needs none of them. */
export function passShaders(effect?: ApplicationEffect, material?: ApplicationEffect | "relief", displacement?: ApplicationEffect): PassShaders | undefined {
  if (!effect && !material && !displacement) return undefined;
  const k0 = effectKey(effect), k1 = materialKey(material), k2 = effectKey(displacement);
  let row = interned.get(k0);
  if (!row) interned.set(k0, row = new WeakMap());
  let cell = row.get(k1);
  if (!cell) row.set(k1, cell = new WeakMap());
  let shaders = cell.get(k2);
  if (!shaders) cell.set(k2, shaders = Object.freeze({ effect, displacement, material: material === "relief" ? undefined : material, relief: material === "relief" }));
  return shaders;
}

/**
 * The rectangle a layer pass draws, in layer-local CSS px: the clipped layer box, grown by a relief material's
 * shadow outset on every side the clip does not cut, so shadows never spill out of a viewport that clips the layer.
 */
export function drawRectangle(clip: { x: number; y: number; width: number; height: number }, extent: { width: number; height: number },
  outset?: { top: number; right: number; bottom: number; left: number }) {
  const low = { x: Math.max(0, clip.x), y: Math.max(0, clip.y) };
  const high = { x: Math.min(extent.width, clip.x + clip.width), y: Math.min(extent.height, clip.y + clip.height) };
  return {
    x0: outset && low.x <= 0 ? -outset.left : low.x, y0: outset && low.y <= 0 ? -outset.top : low.y,
    x1: outset && high.x >= extent.width ? extent.width + outset.right : high.x,
    y1: outset && high.y >= extent.height ? extent.height + outset.bottom : high.y,
  };
}

/**
 * Computes the padded, frame-clamped canvas-space bounding box of `draw` under `matrix`, writing `[x0, y0, x1, y1]`
 * into `out` at `offset` with zero allocations. Falls back to the full frame if any corner is non-finite or near/behind
 * the projective horizon (`w <= 1e-6`).
 */
export function writeProjectedBounds(out: Float32Array<ArrayBufferLike>, offset: number, matrix: DOMMatrixReadOnly,
  draw: { x0: number; y0: number; x1: number; y1: number }, frame: { width: number; height: number }, pad: number): void {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let fullFrame = false;
  if (matrix.is2D) {
    const a = matrix.a, b = matrix.b, c = matrix.c, d = matrix.d, e = matrix.e, f = matrix.f;
    for (let i = 0; i < 4; i++) {
      const x = (i & 1) ? draw.x1 : draw.x0;
      const y = (i & 2) ? draw.y1 : draw.y0;
      const px = a * x + c * y + e;
      const py = b * x + d * y + f;
      if (!Number.isFinite(px) || !Number.isFinite(py)) { fullFrame = true; break; }
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  } else {
    const m11 = matrix.m11, m21 = matrix.m21, m41 = matrix.m41;
    const m12 = matrix.m12, m22 = matrix.m22, m42 = matrix.m42;
    const m14 = matrix.m14, m24 = matrix.m24, m44 = matrix.m44;
    for (let i = 0; i < 4; i++) {
      const x = (i & 1) ? draw.x1 : draw.x0;
      const y = (i & 2) ? draw.y1 : draw.y0;
      const w = m14 * x + m24 * y + m44;
      if (!(w > 1e-6)) { fullFrame = true; break; }
      const px = (m11 * x + m21 * y + m41) / w;
      const py = (m12 * x + m22 * y + m42) / w;
      if (!Number.isFinite(px) || !Number.isFinite(py)) { fullFrame = true; break; }
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
  }
  out[offset] = fullFrame ? 0 : Math.max(0, minX - pad);
  out[offset + 1] = fullFrame ? 0 : Math.max(0, minY - pad);
  out[offset + 2] = fullFrame ? frame.width : Math.min(frame.width, maxX + pad);
  out[offset + 3] = fullFrame ? frame.height : Math.min(frame.height, maxY + pad);
}

/** Writes one layer's 14-vec4 uniform block at `offset` and returns its canvas-space matrix, clip, motion and draw box. */
function writeLayerBlock(values: Float32Array, offset: number, layer: CompositeLayer, shift: number, customIndex: number, compiled: boolean,
  materialIndex = -1, displacementIndex = -1) {
  // Compiled motion is evaluated in the shader, so the inverse matrix only carries the motion's origin,
  // while `worldMatrix` holds the full canvas-space transform (used for clipping and conservative bounds).
  const motion = compiled ? layer.compiledMotion?.() : undefined;
  const layerMatrix = layer.matrix();
  // `shift` is a horizontal canvas-space offset applied to the whole layer (0 outside diagnostic `frames()`).
  const worldMatrix = shift === 0 ? layerMatrix : new DOMMatrix().translate(shift, 0).multiply(layerMatrix);
  // The shader maps canvas -> layer-local, so it needs the inverse: the 2D rows of an affine matrix, or the inverse
  // homography of a tilted one (its third row divides).
  let r00: number, r01: number, r02: number;
  let r10: number, r11: number, r12: number;
  let r20 = 0, r21 = 0, r22 = 1;
  if (motion) {
    const ox = shift + motion.origin.x, oy = motion.origin.y;
    if (!Number.isFinite(ox) || !Number.isFinite(oy)) {
      throw new Error("Native geometry requires a finite invertible 2D transform");
    }
    r00 = 1; r01 = 0; r02 = -ox;
    r10 = 0; r11 = 1; r12 = -oy;
  } else {
    validateGeometry(worldMatrix, layer.extent);
    if (worldMatrix.is2D) {
      const a = worldMatrix.a, b = worldMatrix.b, c = worldMatrix.c, d = worldMatrix.d, e = worldMatrix.e, f = worldMatrix.f;
      const det = a * d - b * c;
      r00 = d / det; r01 = -c / det; r02 = (c * f - d * e) / det;
      r10 = -b / det; r11 = a / det; r12 = (b * e - a * f) / det;
    } else {
      const rows = invertRows(homography(worldMatrix));
      r00 = rows[0][0]; r01 = rows[0][1]; r02 = rows[0][2];
      r10 = rows[1][0]; r11 = rows[1][1]; r12 = rows[1][2];
      r20 = rows[2][0]; r21 = rows[2][1]; r22 = rows[2][2];
    }
  }
  const content = layer.contentExtent ?? { width: layer.extent.width, height: layer.extent.height,
    pixelWidth: layer.extent.width, pixelHeight: layer.extent.height };
  // vec4 0-1: inverse rows plus texels per CSS pixel; vec4 2: extent, opacity, custom effect slot
  // (the worker's decorative shader reads that `.w` as its opacity-preset flag, 1 or -1);
  // vec4 3: ripple amplitude, ripple time (wrapped to keep f32 precision) and captured pixel size.
  // With compiled motion the uniform opacity is 1; the shader applies the animated opacity instead.
  const ripple = layer.ripple?.();
  values[offset] = r00; values[offset + 1] = r01; values[offset + 2] = r02; values[offset + 3] = content.pixelWidth / Math.max(1, content.width);
  values[offset + 4] = r10; values[offset + 5] = r11; values[offset + 6] = r12; values[offset + 7] = content.pixelHeight / Math.max(1, content.height);
  values[offset + 8] = layer.extent.width; values[offset + 9] = layer.extent.height; values[offset + 10] = motion ? 1 : layer.opacity(); values[offset + 11] = customIndex;
  values[offset + 12] = ripple?.amplitude ?? 0; values[offset + 13] = (ripple?.seconds ?? 0) % 1000; values[offset + 14] = content.pixelWidth; values[offset + 15] = content.pixelHeight;
  // vec4 4-9: the effect chain, left empty while effects are disabled for the layer.
  effectUniforms(layer.effectsEnabled?.() === false ? [] : layer.effects?.(), displacementIndex, values, offset + 16);
  // vec4 10: clip rectangle in layer-local pixels; defaults to the whole content.
  const clip = layer.clip?.(worldMatrix) ?? { x: 0, y: 0, width: content.width, height: content.height };
  values[offset + 40] = clip.x; values[offset + 41] = clip.y; values[offset + 42] = clip.width; values[offset + 43] = clip.height;
  // vec4 11-12: the material, applied before the effect chain.
  const material = layer.material?.();
  materialUniforms(material, materialIndex, values, offset + 44);
  // Relief passes read the drawn rectangle from vec4 12; hits keep using the clip alone.
  const draw = drawRectangle(clip, layer.extent, isSceneMaterial(material) && material.scene.format === "strata-scene" ? material.scene.outset : undefined);
  if (isSceneMaterial(material)) {
    values[offset + 48] = draw.x0; values[offset + 49] = draw.y0; values[offset + 50] = draw.x1; values[offset + 51] = draw.y1;
  }
  // vec4 13: the inverse's projective row, (0, 0, 1) for an affine layer.
  values[offset + 52] = r20; values[offset + 53] = r21; values[offset + 54] = r22; values[offset + 55] = 0;
  return { matrix: worldMatrix, clip, motion, draw };
}

/**
 * Uniforms for the single-pass compositor: a 4-float header (`dpr`, `tint`), then `capacity` layer
 * blocks, then (when `compiled`) one 4-float motion slot per layer. `custom` lists the registered
 * custom effects, color functions and displacements; each block stores its layer's index into it for each, or -1
 * when none applies. Writes into `out` without allocating when provided.
 */
export function compositionUniforms(layers: CompositeLayer[], dpr: number, shift = 0, tint = 0, capacity = layers.length,
  custom: readonly (ApplicationEffect | undefined)[] = [], compiled = false, out?: Float32Array) {
  const length = 4 + capacity * (compiled ? BLOCK + 4 : BLOCK);
  if (out && out.length < length) throw new RangeError(`compositionUniforms output buffer requires at least ${length} floats`);
  const values = out ?? new Float32Array(length);
  if (out && layers.length < capacity) values.fill(0, 4 + layers.length * BLOCK, length);
  values[0] = dpr; values[1] = tint; values[2] = 0; values[3] = 0;
  layers.forEach((layer, index) => {
    const { motion } = writeLayerBlock(values, 4 + index * BLOCK, layer, shift,
      custom.indexOf(customDefinition(layer.effects?.(), "color")), compiled, -1, custom.indexOf(customDefinition(layer.effects?.(), "displacement")));
    if (compiled) {
      const slot = 4 + capacity * BLOCK + index * 4;
      values[slot] = motion ? motion.index + 1 : 0;
      values[slot + 1] = motion?.phase ?? 0;
      values[slot + 2] = 0;
      values[slot + 3] = 0;
    }
  });
  return values;
}

/**
 * WGSL block for one layer: samples `layer${index}`, applies compiled motion and
 * effects, and hands the straight-alpha `sample` with its coverage-weighted alpha
 * to `emit`. Its uniforms start at `state[base]`; `playback` is the compiled slot.
 */
function layerBody(index: number, base: number, playback: number | undefined, custom: readonly (ApplicationEffect | undefined)[],
  decorativeAnimation: boolean, emit: (alpha: string) => string, materials: readonly (ApplicationEffect | undefined)[] = [], relief = false) {
  return /* wgsl */ `{
      // Canvas to layer-local through the inverse homography; the third row is (0, 0, 1) for an affine layer.
      // Guard w near/behind the projective horizon without branching before dpdx/dpdy.
      let w = dot(state[${base + 13}].xyz, vec3f(p, 1.0));
      let validW = w > 1e-6;
      var local = vec2f(dot(state[${base}].xyz, vec3f(p, 1.0)),
        dot(state[${base + 1}].xyz, vec3f(p, 1.0))) / select(1.0, w, validW);
      var compiledOpacity = 1.0;
      ${playback !== undefined ? /* wgsl */ `let playback = state[${playback}];
      if (playback.x > 0.0) {
        let motion = compiled_sample(u32(playback.x), playback.y);
        let delta = local - motion.position;
        let angle = motion.rotation * 0.017453292519943295;
        local = vec2f(cos(angle) * delta.x + sin(angle) * delta.y,
          -sin(angle) * delta.x + cos(angle) * delta.y) / motion.scale;
        compiledOpacity = motion.opacity;
      }` : ""}
      let extent = state[${base + 2}].xy;
      let clip = state[${base + 10}];
      // Analytic edge coverage: distance (in output pixels) from the pixel centre to the
      // nearest layer/clip edge. Axis-aligned layers on the pixel grid get exactly 0 or 1,
      // so untransformed output is unchanged; rotated/scaled edges are antialiased.
      let low = max(vec2f(0.0), clip.xy);
      let high = min(extent, clip.xy + clip.zw);
      // Layer units per output pixel along each local axis (exact for affine maps).
      let footprint = max(vec2f(length(vec2f(dpdx(local.x), dpdy(local.x))), length(vec2f(dpdx(local.y), dpdy(local.y)))), vec2f(1e-6));
      let inside = min(local - low, high - local) / footprint;
      let coverage = select(0.0, clamp(min(inside.x, inside.y) + 0.5, 0.0, 1.0), validW);
      // A relief material also draws its shadow outset: drawCoverage covers the grown rectangle, and the captured
      // alpha is scaled so that layer pixels keep their coverage while outset pixels hold no content.
      var drawCoverage = coverage;
      ${relief ? /* wgsl */ `if (state[${base + 11}].x == 2.0) {
        let draw = state[${base + 12}];
        let inDraw = min(local - draw.xy, draw.zw - local) / footprint;
        drawCoverage = max(coverage, select(0.0, clamp(min(inDraw.x, inDraw.y) + 0.5, 0.0, 1.0), validW));
      }` : ""}
      if (drawCoverage > 0.0) {
        let wave = state[${base + 3}];
        var redAt = warp(local, extent, wave.x, wave.y);
        var greenAt = redAt;
        var blueAt = redAt;
        ${custom.some(displaces) ? "var displaced = false;" : ""}
        for (var operation = 0u; operation < 3u; operation++) {
          let control = state[${base + 4}u + operation * 2u];
          if (control.x == 0.0) { break; }
          let parameters = state[${base + 5}u + operation * 2u];
          if (control.x == 1.0) {
            redAt = warp(redAt, extent, parameters.x, control.y);
            greenAt = warp(greenAt, extent, parameters.x, control.y);
            blueAt = warp(blueAt, extent, parameters.x, control.y);
          }
          if (control.x == 2.0) {
            let delta = vec2f(parameters.x * cos(control.y * 3.0), parameters.x * sin(control.y * 3.0)) * edge(greenAt, extent);
            redAt += delta;
            blueAt -= delta;
          }
          ${custom.map((definition, customIndex) => displaces(definition)
            ? /* wgsl */ `if (control.x == 5.0 && control.z == ${customIndex}.0) {
            // The three channels sample one position unless a chromatic operation has parted them.
            let before = greenAt;
            greenAt = custom${customIndex}(before, extent, control.y, parameters);
            if (all(redAt == before)) { redAt = greenAt; } else { redAt = custom${customIndex}(redAt, extent, control.y, parameters); }
            if (all(blueAt == before)) { blueAt = greenAt; } else { blueAt = custom${customIndex}(blueAt, extent, control.y, parameters); }
            displaced = true;
          }`
            : "").join("\n          ")}
        }
        let grid = vec2f(state[${base}].w, state[${base + 1}].w);
        let captured = wave.zw;
        let green = filtered(layer${index}, sampler${index}, greenAt * grid, captured);
        var sample = green;
        if (!all(redAt == greenAt)) { sample.r = filtered(layer${index}, sampler${index}, redAt * grid, captured).r; }
        if (!all(blueAt == greenAt)) { sample.b = filtered(layer${index}, sampler${index}, blueAt * grid, captured).b; }
        ${custom.some(displaces) ? /* wgsl */ `// A displacement draws nothing from outside the layer's visible box: the edge is one captured pixel wide,
        // and an identity displacement leaves every pixel of an aligned layer whole.
        if (displaced) {
          let room = min(greenAt - low, high - greenAt) * grid;
          sample.a *= clamp(min(room.x, room.y) + 0.5, 0.0, 1.0);
        }` : ""}
        ${materials.some(Boolean) ? /* wgsl */ `// The material: one brightness factor per point, from the material on a neutral input (never the
        // captured colour), within interior.max, so text and its face change together (Strata Rendering Model 2.9).
        let materialControl = state[${base + 11}];
        if (materialControl.x == 1.0) {
          var lit = vec4f(0.5, 0.5, 0.5, 1.0);
          ${materials.map((definition, materialIndex) => definition
            ? `if (materialControl.z == ${materialIndex}.0) { lit = material${materialIndex}(vec4f(0.5, 0.5, 0.5, 1.0), local, extent, 0.0, state[${base + 12}]); }`
            : "").join("\n          ")}
          let budget = min(materialControl.y, ${MATERIAL_INTERIOR_CEILING.toFixed(2)});
          let factor = clamp(2.0 * dot(lit.rgb, vec3f(0.2126, 0.7152, 0.0722)), 1.0 - budget, 1.0 + budget);
          sample = vec4f(min(sample.rgb * factor, vec3f(1.0)), sample.a);
        }` : ""}
        ${relief ? /* wgsl */ `// The built-in relief material (Strata Rendering Model), shading the scene in the relief binding.
        if (state[${base + 11}].x == 2.0) { sample = reliefShade(local, vec4f(sample.rgb, sample.a * coverage / drawCoverage)); }` : ""}
        for (var operation = 0u; operation < 3u; operation++) {
          let control = state[${base + 4}u + operation * 2u];
          if (control.x == 0.0) { break; }
          let parameters = state[${base + 5}u + operation * 2u];
          if (control.x == 3.0) {
            let noise = fract(sin(dot(floor(local) + vec2f(control.y * parameters.y), vec2f(12.9898, 78.233))) * 43758.5453);
            let alpha = select(select(smoothstep(parameters.x - 0.03, parameters.x + 0.03, noise), 1.0, parameters.x == 0.0), 0.0, parameters.x == 1.0);
            sample.a *= alpha;
          }
          ${custom.map((definition, customIndex) => definition && !displaces(definition)
            ? `if (control.x == 4.0 && state[${base + 2}].w == ${customIndex}.0) { sample = clamp(custom${customIndex}(sample, local, extent, control.y, parameters), vec4f(0.0), vec4f(1.0)); }`
            : "").join("\n")}
        }
        ${decorativeAnimation ? /* wgsl */ `if (state[${base + 2}].w == 1.0) {
          sample.a *= 1.0 - 0.65 * (1.0 - abs(2.0 * fract(state[0].z / 2.0) - 1.0));
        }` : ""}
        ${emit(`sample.a * state[${base + 2}].z * compiledOpacity * drawCoverage`)}
      }
    }\n`;
}

const displaces = (definition: ApplicationEffect | undefined) => definition?.geometry === "displacement";
/** WGSL functions for the application's custom effects (or materials), named `${prefix}${index}` to match `layerBody`. */
function customDeclarations(custom: readonly (ApplicationEffect | undefined)[], prefix = "custom") {
  return custom.map((definition, index) => !definition ? ""
    : displaces(definition) ? `fn ${prefix}${index}(local: vec2f, extent: vec2f, seconds: f32, parameters: vec4f) -> vec2f { ${definition.wgsl} }\n`
    : `fn ${prefix}${index}(color: vec4f, local: vec2f, extent: vec2f, seconds: f32, parameters: vec4f) -> vec4f { ${definition.wgsl} }\n`).join("");
}

/** Shared WGSL helpers: edge falloff, the ripple `warp` and premultiplied bilinear `filtered` sampling. */
const helpers = /* wgsl */ `
      fn edge(local: vec2f, extent: vec2f) -> f32 { return smoothstep(0.0, 16.0, min(min(local.x, local.y), min(extent.x - local.x, extent.y - local.y))); }
      fn warp(local: vec2f, extent: vec2f, amplitude: f32, seconds: f32) -> vec2f {
        if (amplitude == 0.0) { return local; }
        let delta = local - extent * 0.5;
        return local + delta / max(length(delta), 1.0) * sin(length(delta) * 0.18 - seconds * 4.0) * amplitude * edge(local, extent);
      }
      fn premultipliedTexel(layer: texture_2d<f32>, tap: sampler, texel: vec2f, invDims: vec2f) -> vec4f {
        let value = textureSampleLevel(layer, tap, texel * invDims, 0.0);
        return vec4f(value.rgb * value.a, value.a);
      }
      // Bilinear filtering in premultiplied space over the straight-alpha native capture,
      // so transparent neighbours do not darken antialiased edges. Pixel-aligned samples
      // have zero fractional weight and take a single texel fetch instead of four.
      fn filtered(layer: texture_2d<f32>, tap: sampler, texel: vec2f, captured: vec2f) -> vec4f {
        let upper = max(captured - vec2f(0.5), vec2f(0.5));
        let position = clamp(texel, vec2f(0.5), upper) - vec2f(0.5);
        let base = floor(position);
        let weight = position - base;
        let invDims = 1.0 / vec2f(textureDimensions(layer));
        let low = base + vec2f(0.5);
        let high = min(base + vec2f(1.5), upper);
        let nearLow = weight <= vec2f(1e-4);
        let nearHigh = weight >= vec2f(1.0 - 1e-4);
        if (all(nearLow | nearHigh)) {
          let snapped = select(high, low, nearLow);
          let value = textureSampleLevel(layer, tap, snapped * invDims, 0.0);
          return select(vec4f(0.0), value, value.a > 1e-5);
        }
        let value = mix(
          mix(premultipliedTexel(layer, tap, low, invDims), premultipliedTexel(layer, tap, vec2f(high.x, low.y), invDims), weight.x),
          mix(premultipliedTexel(layer, tap, vec2f(low.x, high.y), invDims), premultipliedTexel(layer, tap, high, invDims), weight.x), weight.y);
        return select(vec4f(0.0), vec4f(value.rgb / value.a, value.a), value.a > 1e-5);
      }`;

/**
 * One fullscreen pass compositing `count` layers over white. Used by the
 * worker compositor; the main renderer draws one pass per layer.
 */
export function compositionShader(count: number, custom: readonly (ApplicationEffect | undefined)[] = [], compiledWGSL?: string, decorativeAnimation = false): Pick<EffectWrapperOptions, "bindings" | "fragmentWGSL"> {
  // Per layer: texture and sampler at bindings 2i and 2i+1; the uniform buffer follows at 2*count.
  const bindings: NonNullable<EffectWrapperOptions["bindings"]> = [];
  let declarations = (compiledWGSL ?? "") + customDeclarations(custom);
  let body = "";
  for (let index = 0; index < count; index++) {
    bindings.push({ binding: index * 2, kind: "texture", name: `layer${index}` },
      { binding: index * 2 + 1, kind: "sampler", textureBinding: `layer${index}` });
    declarations += /* wgsl */ `@group(0) @binding(${index * 2}) var layer${index}: texture_2d<f32>;
      @group(0) @binding(${index * 2 + 1}) var sampler${index}: sampler;\n`;
    // State layout in vec4s: [0] header, then 13 per layer, then (compiled only) one motion slot per layer.
    body += layerBody(index, 1 + index * BLOCK_VEC4S, compiledWGSL ? 1 + count * BLOCK_VEC4S + index : undefined, custom, decorativeAnimation,
      alpha => `color = mix(color, sample.rgb, ${alpha});`);
  }
  // Header floats (4) plus one block per layer, plus 4 floats per layer when compiled motion is present.
  bindings.push({ binding: count * 2, kind: "uniform", uniformByteLength: (4 + count * (compiledWGSL ? BLOCK + 4 : BLOCK)) * 4 });
  return {
    bindings,
    // `state` holds the header vec4 followed by the layer blocks (and compiled slots).
    fragmentWGSL: /* wgsl */ `${declarations}${helpers}
      @group(0) @binding(${count * 2}) var<uniform> state: array<vec4f, ${1 + count * (compiledWGSL ? BLOCK_VEC4S + 1 : BLOCK_VEC4S)}>;
      @fragment fn effectFragment(input: EffectVertexOutput) -> @location(0) vec4f {
        let p = input.position.xy / state[0].x;
        var color = vec3f(1.0);
        ${body}
        return vec4f(mix(color, color.bgr, state[0].y), 1.0);
      }`,
  };
}

/** Per-layer pass uniforms: header, bounding box, frame size, one layer block, compiled slot. */
// Header floats: dpr, tint, 2 spare; bounding box x0,y0,x1,y1; frame width, height, 2 spare.
const LAYER_HEADER = 12;
if (LAYER_PASS_FLOATS !== LAYER_HEADER + BLOCK + 4) throw new Error("Per-layer uniform layout mismatch");
/** GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT; literal so the shader can be generated outside a browser. */
const VERTEX_AND_FRAGMENT = 3;
/** GPUShaderStage.FRAGMENT. */
const FRAGMENT = 2;
/** Straight-alpha source-over onto the premultiplied output: the GPU equivalent of mix(dst, src, alpha). */
export const layerBlend: GPUBlendState = {
  color: { srcFactor: "src-alpha", dstFactor: "one-minus-src-alpha", operation: "add" },
  alpha: { srcFactor: "one", dstFactor: "one-minus-src-alpha", operation: "add" },
};

/**
 * Shader for drawing one layer as its own blended pass. The vertex stage emits a
 * single triangle covering the layer's canvas-space bounding box, so a layer only
 * shades the pixels it can touch; fragments outside the layer are discarded.
 */
export function layerShader(custom?: ApplicationEffect, compiledWGSL?: string, material?: ApplicationEffect | "relief",
  displacement?: ApplicationEffect): Pick<EffectWrapperOptions, "bindings" | "fragmentWGSL" | "vertexWGSL"> {
  // Fixed slots: the color function is custom 0 and the displacement custom 1 (`layerUniforms` writes the same).
  const definitions = displacement ? [custom, displacement] : custom ? [custom] : [];
  const relief = material === "relief";
  const materials = material && material !== "relief" ? [material] : [];
  return {
    bindings: [
      { binding: 0, kind: "texture", name: "layer0" },
      { binding: 1, kind: "sampler", textureBinding: "layer0" },
      { binding: 2, kind: "uniform", uniformByteLength: LAYER_PASS_FLOATS * 4, visibility: VERTEX_AND_FRAGMENT },
      ...(relief ? [{ binding: 3, kind: "uniform" as const, uniformByteLength: RELIEF_VEC4S * 16, visibility: FRAGMENT }] : []),
    ],
    vertexWGSL: /* wgsl */ `struct EffectVertexOutput { @builtin(position) position: vec4f, @location(0) uv: vec2f };
      @vertex fn effectFullscreenVertex(@builtin(vertex_index) vertex: u32) -> EffectVertexOutput {
        // state[1]: layer bounding box (x0, y0, x1, y1) and state[2].xy: frame size, in CSS pixels.
        let bounds = state[1];
        let size = max(state[2].xy, vec2f(1.0));
        let corner = vec2f(f32(vertex == 1u), f32(vertex == 2u)) * 2.0;
        let at = bounds.xy + corner * (bounds.zw - bounds.xy);
        var output: EffectVertexOutput;
        output.position = vec4f(at.x / size.x * 2.0 - 1.0, 1.0 - at.y / size.y * 2.0, 0.0, 1.0);
        output.uv = corner;
        return output;
      }`,
    fragmentWGSL: /* wgsl */ `${compiledWGSL ?? ""}${customDeclarations(definitions)}${customDeclarations(materials, "material")}${relief ? reliefWGSL : ""}
      @group(0) @binding(0) var layer0: texture_2d<f32>;
      @group(0) @binding(1) var sampler0: sampler;${helpers}
      @group(0) @binding(2) var<uniform> state: array<vec4f, ${LAYER_PASS_FLOATS / 4}>;
      @fragment fn effectFragment(input: EffectVertexOutput) -> @location(0) vec4f {
        let p = input.position.xy / state[0].x;
        ${layerBody(0, LAYER_HEADER / 4, compiledWGSL ? (LAYER_HEADER + BLOCK) / 4 : undefined, definitions, false,
          alpha => /* wgsl */ `let rgb = mix(sample.rgb, sample.bgr, state[0].y);
        return vec4f(rgb, ${alpha});`, materials, relief)}
        discard;
        return vec4f(0.0);
      }`,
  };
}

/**
 * Uniforms for one layer pass. Packs the pass's canvas-space bounding box (padded for
 * antialiasing, clamped to the frame) used by its vertex stage. Writes into `out` without
 * allocating when provided.
 */
export function layerUniforms(layer: CompositeLayer, dpr: number, frame: { width: number; height: number }, shift = 0, tint = 0,
  shaders?: PassShaders, compiled = false, out?: Float32Array) {
  if (out && out.length < LAYER_PASS_FLOATS) throw new RangeError(`layerUniforms output buffer requires at least ${LAYER_PASS_FLOATS} floats`);
  const values = out ?? new Float32Array(LAYER_PASS_FLOATS);
  // The per-layer pass only binds its own custom effects and material, so each slot is its fixed index (0, or 1 for
  // the displacement) when it matches and -1 otherwise.
  const definition = customDefinition(layer.effects?.(), "color");
  const displacement = customDefinition(layer.effects?.(), "displacement");
  const assigned = layer.material?.();
  const material = assigned?.kind === "custom" ? assigned.definition : undefined;
  const { matrix, motion, draw } = writeLayerBlock(values, LAYER_HEADER, layer, shift, shaders?.effect && definition === shaders.effect ? 0 : -1, compiled,
    shaders?.material && material === shaders.material ? 0 : -1, shaders?.displacement && displacement === shaders.displacement ? 1 : -1);
  const compiledSlot = LAYER_HEADER + BLOCK;
  values[compiledSlot] = compiled && motion ? motion.index + 1 : 0;
  values[compiledSlot + 1] = compiled ? (motion?.phase ?? 0) : 0;
  values[compiledSlot + 2] = 0;
  values[compiledSlot + 3] = 0;
  values[0] = dpr; values[1] = tint; values[2] = 0; values[3] = 0;
  // Project the draw box through the current canvas-space transform (`matrix`, which already includes the
  // CPU-evaluated compiled animation transform for native hit geometry). Use extra padding for compiled motion
  // to stay conservative across CPU/GPU f32 trig differences; fall back to full-frame if any corner is invalid
  // or near/behind the projective horizon (w <= 1e-6).
  writeProjectedBounds(values, 4, matrix, draw, frame, motion ? 4 : 2);
  values[8] = frame.width; values[9] = frame.height; values[10] = 0; values[11] = 0;
  return values;
}
