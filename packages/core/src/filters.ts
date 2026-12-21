/** Framework-neutral colour filters for decorative layers. */
import { defineEffect, type EffectDescriptor } from "./index.js";

/** Red, green and blue in 0..255 units. Extended endpoints allow deeper shadows or brighter highlights. */
export type RGB = readonly [number, number, number];
type Row = readonly [number, number, number, number];
/** Three rows dotted with straight [red, green, blue, 1] in 0..1 units. Alpha is unchanged. */
export type ColorMatrix = readonly [Row, Row, Row];
export interface ColorAdjustments {
  /** Blend from the original to the selected matrix (0..1, default 1). */
  strength?: number;
  /** Exposure in stops after blending (-3..3, default 0). */
  exposure?: number;
  /** Contrast about mid-grey after exposure (0..3, default 1). */
  contrast?: number;
}

function bounded(value: number, min: number, max: number, name: string) {
  if (!Number.isFinite(value) || value < min || value > max) throw new RangeError(`${name} requires ${min}..${max}`);
  return value;
}

function rows(row: (i: 0 | 1 | 2) => Row): ColorMatrix {
  return [row(0), row(1), row(2)];
}

/** Map Rec. 709 luma between two RGB endpoints (-255..510), optionally retaining original chroma (-2..2). */
export function duotone(dark: RGB, light: RGB, chroma = 0): ColorMatrix {
  if (!Array.isArray(dark) || dark.length !== 3 || !Array.isArray(light) || light.length !== 3) throw new TypeError("Expected two RGB triples");
  bounded(chroma, -2, 2, "Chroma");
  return rows(i => {
    const black = bounded(dark[i], -255, 510, "Shadow") / 255;
    const scale = bounded(light[i], -255, 510, "Highlight") / 255 - black - chroma;
    return [0.2126 * scale + (i === 0 ? chroma : 0), 0.7152 * scale + (i === 1 ? chroma : 0),
      0.0722 * scale + (i === 2 ? chroma : 0), black];
  });
}

/** 0 gives greyscale, 1 the original colour (-2..2). */
export function saturation(amount: number): ColorMatrix {
  return duotone([0, 0, 0], [255, 255, 255], amount);
}

function gain(scale: number, offset: number): ColorMatrix {
  return [[scale, 0, 0, offset], [0, scale, 0, offset], [0, 0, scale, offset]];
}

/** Multiply RGB by two to the power of `stops` (-3..3). */
export function exposure(stops: number): ColorMatrix {
  return gain(2 ** bounded(stops, -3, 3, "Exposure"), 0);
}

/** Scale RGB about mid-grey (0..3, identity at 1). */
export function contrast(amount: number): ColorMatrix {
  return gain(bounded(amount, 0, 3, "Contrast"), (1 - amount) / 2);
}

/**
 * Snapshot 1..36 matrices in one registered colour function. Define once, then change only
 * uniforms with `effect`. `matrix` returns the corresponding rows for an SVG fallback or export.
 * Coefficients in -8..8 are rounded to four decimal places on both paths.
 */
export function defineColorFilters(matrices: readonly ColorMatrix[]) {
  if (!Array.isArray(matrices) || !matrices.length || matrices.length > 36) throw new RangeError("Expected 1..36 colour matrices");
  // Fixed-point integer literals keep even 108 worst-case rows within defineEffect's 4096 characters.
  const scale = 10000;
  const encode = (n: number) => Math.round(bounded(n, -8, 8, "Matrix coefficient") * scale);
  const table = Array.from(matrices, (matrix: ColorMatrix) => {
    if (!Array.isArray(matrix) || matrix.length !== 3) throw new TypeError("Expected three colour rows");
    return rows(i => {
      const row = matrix[i];
      if (!Array.isArray(row) || row.length !== 4) throw new TypeError("Expected four coefficients per row");
      return [encode(row[0]), encode(row[1]), encode(row[2]), encode(row[3])];
    });
  });
  const definition = defineEffect({
    name: "color-filters", geometry: "color", bounds: "layer", capabilities: ["webgpu"],
    parameters: { look: { min: 0, max: table.length - 1 }, strength: { min: 0, max: 1 },
      exposure: { min: -3, max: 3 }, contrast: { min: 0, max: 3 } },
    wgsl: /* wgsl */ `let r = array(${table.flat().map(row => `vec4f(${row.join(",")})`).join(",")});
let i = u32(parameters.x) * 3u;
let c = vec4f(color.rgb, 1) / ${scale}.0;
let tint = vec3f(dot(r[i], c), dot(r[i+1u], c), dot(r[i+2u], c));
let lit = mix(color.rgb, tint, parameters.y) * exp2(parameters.z);
return vec4f((lit - 0.5) * parameters.w + 0.5, color.a);`,
  });
  function parameters(look: number, { strength = 1, exposure = 0, contrast = 1 }: ColorAdjustments = {}) {
    if (!Number.isInteger(look)) throw new RangeError("Expected an integer look index");
    const values = { look, strength, exposure, contrast };
    for (const key of ["look", "strength", "exposure", "contrast"] as const) {
      const { min, max } = definition.parameters[key];
      bounded(values[key], min, max, key);
    }
    return values;
  }
  function effect(look: number, adjustments?: ColorAdjustments) {
    return { kind: "custom", definition, parameters: parameters(look, adjustments), time: { seconds: 0 },
      bounds: "layer", interaction: "decorative", media: "identity", fallback: "static" } satisfies EffectDescriptor;
  }
  function matrix(look: number, adjustments?: ColorAdjustments): ColorMatrix {
    const { strength, exposure, contrast } = parameters(look, adjustments);
    const multiplier = 2 ** exposure * contrast;
    return rows(i => {
      const row = table[look][i];
      const channel = (j: number) => (row[j] / scale * strength + (i === j ? 1 - strength : 0)) * multiplier;
      return [channel(0), channel(1), channel(2), channel(3) + (1 - contrast) / 2];
    });
  }
  return { definition, effect, matrix };
}
