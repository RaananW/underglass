/**
 * The built-in transition effects, for `controller.effectTransition` and `Presence`. Each takes a layer away as its
 * progress goes from 0 to 1 (and brings one in the other way), in the layer's own box: at 0 the chain is an exact
 * identity and at 1 it draws nothing. Their shaders size themselves from the layer (`extent`), so one definition
 * serves a toast and a page.
 *
 * Every definition is its own export behind a pure call, so a bundler drops the ones an application does not import.
 * The custom ones need WebGPU, like every custom effect; `dissolveTransition` uses a built-in effect only.
 */
import { defineEffect } from "./effects.js";
import { defineTransitionEffect } from "./effect-transition.js";

const webgpu = ["webgpu"] as const;
const amount = { amount: { min: 0, max: 1 } };
/** The glow of the edges: a warm light. */
const GLOW = "vec3f(1.0, 0.5, 0.32)";

/** A noise mask eats the layer: the built-in `dissolve`, still. */
export const dissolveTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "dissolve",
  operations: [{ kind: "dissolve" }],
  parameters: progress => [{ amount: progress, speed: 0 }],
});

/** The layer burns away along a noise front, with a glowing rim and charring just ahead of it. */
export const burnTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "burn",
  operations: [{ kind: "custom", definition: /* @__PURE__ */ defineEffect({
    name: "underglass-burn", parameters: amount, geometry: "color", bounds: "layer", capabilities: webgpu,
    wgsl: /* wgsl */ `
      let cell = local / 18.0;
      let i = floor(cell);
      let f = fract(cell);
      let u = f * f * (3.0 - 2.0 * f);
      let h = vec2f(12.9898, 78.233);
      let a = fract(sin(dot(i, h)) * 43758.5453);
      let b = fract(sin(dot(i + vec2f(1.0, 0.0), h)) * 43758.5453);
      let c = fract(sin(dot(i + vec2f(0.0, 1.0), h)) * 43758.5453);
      let d = fract(sin(dot(i + vec2f(1.0, 1.0), h)) * 43758.5453);
      let fine = fract(sin(dot(floor(local / 3.0), vec2f(39.346, 11.135))) * 43758.5453);
      let noise = mix(mix(a, b, u.x), mix(c, d, u.x), u.y) * 0.82 + fine * 0.18;
      let front = parameters.x * 1.1;
      let live = smoothstep(0.0, 0.04, front);
      let keep = smoothstep(front - 0.012, front + 0.012, noise);
      let rim = (1.0 - smoothstep(front, front + 0.1, noise)) * keep * live;
      let ash = (1.0 - smoothstep(front + 0.1, front + 0.26, noise)) * live;
      let hot = vec3f(1.0, 0.42, 0.08);
      let lit = mix(color.rgb * (1.0 - 0.55 * ash), hot, rim) + hot * rim * 0.5;
      return vec4f(min(lit, vec3f(1.0)), color.a * mix(1.0, keep, live));`,
  }) }],
  parameters: progress => [{ amount: progress }],
});

/** How far the iris's rim travels: from the layer's centre to past its corners. */
const reach = "let reach = length(extent) * 0.5 + 24.0;";
/**
 * An aperture opens from the layer's centre and takes it away, behind a shock wave that bends the layer around the
 * rim.
 */
export const irisTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "iris",
  operations: [
    { kind: "custom", definition: /* @__PURE__ */ defineEffect({
      name: "underglass-iris-wave", parameters: amount, geometry: "displacement", bounds: "layer", capabilities: webgpu,
      wgsl: /* wgsl */ `
        ${reach}
        let strength = 0.72 * clamp(parameters.x * 6.0, 0.0, 1.0) * clamp((1.0 - parameters.x) * 5.0, 0.0, 1.0);
        let v = local - extent * 0.5;
        let rho = max(length(v), 0.001);
        let d = rho - parameters.x * reach;
        let r = clamp(d / 56.0, -1.0, 1.0);
        let bend = 1.0 - r * r;
        return local - v / rho * d * strength * bend * bend;`,
    }) },
    { kind: "custom", definition: /* @__PURE__ */ defineEffect({
      name: "underglass-iris", parameters: amount, geometry: "color", bounds: "layer", capabilities: webgpu,
      wgsl: /* wgsl */ `
        ${reach}
        let live = smoothstep(0.0, 0.02, parameters.x);
        let d = distance(local, extent * 0.5) - parameters.x * reach;
        let keep = mix(1.0, smoothstep(-1.0, 1.0, d), live);
        let ring = exp(-abs(d) * 0.07) * live;
        return vec4f(color.rgb + ${GLOW} * ring * 0.8, color.a * keep);`,
    }) },
  ],
  parameters: progress => [{ amount: progress }, { amount: progress }],
});

/** Where the scan's bar is: it starts and ends its own reach (40 px) outside the layer, so neither end bends anything. */
const bar = "let d = local.y - (-40.0 + (extent.y + 80.0) * parameters.x);";
/** A bar of light crosses the layer from the top and takes it away; the bar is a glass rod that magnifies what it crosses. */
export const scanTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "scan",
  operations: [
    { kind: "custom", definition: /* @__PURE__ */ defineEffect({
      name: "underglass-scan-rod", parameters: amount, geometry: "displacement", bounds: "layer", capabilities: webgpu,
      wgsl: /* wgsl */ `
        ${bar}
        let r = clamp(d / 40.0, -1.0, 1.0);
        let bend = 1.0 - r * r;
        return vec2f(local.x, local.y - d * 0.62 * bend * bend);`,
    }) },
    { kind: "custom", definition: /* @__PURE__ */ defineEffect({
      name: "underglass-scan", parameters: amount, geometry: "color", bounds: "layer", capabilities: webgpu,
      wgsl: /* wgsl */ `
        ${bar}
        let light = max(1.0 - abs(d) / 40.0, 0.0);
        return vec4f(color.rgb + ${GLOW} * light * light * 0.9, color.a * smoothstep(-1.0, 1.0, d));`,
    }) },
  ],
  parameters: progress => [{ amount: progress }, { amount: progress }],
});

/**
 * The mosaic's tiles (a fifth of the layer's shorter side, 24 to 72 px) turn away one after the other along a
 * diagonal: leaves a tile's column and row in `cell` and how far it has turned in `turn` (0..1) and `facing` (1..0).
 */
const turning = /* wgsl */ `
      let tile = clamp(min(extent.x, extent.y) / 5.0, 24.0, 72.0);
      let cell = floor(local / tile);
      let order = fract(sin(dot(cell, vec2f(12.9898, 78.233))) * 43758.5453) * 0.35 + fract((cell.x + cell.y) * 0.047) * 0.65;
      let turn = clamp((parameters.x * 1.6 - order) / 0.6, 0.0, 1.0);
      let facing = cos(turn * 1.5707963);`;
/** The layer breaks into tiles that turn edge on and are gone, darkening as they turn, with a glint as they go. */
export const mosaicTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "mosaic",
  operations: [
    { kind: "custom", definition: /* @__PURE__ */ defineEffect({
      name: "underglass-mosaic-flip", parameters: amount, geometry: "displacement", bounds: "layer", capabilities: webgpu,
      wgsl: /* wgsl */ `${turning}
        if (turn <= 0.0) { return local; }
        let middle = (cell.x + 0.5) * tile;
        let x = middle + (local.x - middle) / max(facing, 0.001);
        if (turn >= 0.999 || abs(x - middle) > tile * 0.5) { return vec2f(-65536.0); }
        return vec2f(x, local.y);`,
    }) },
    { kind: "custom", definition: /* @__PURE__ */ defineEffect({
      name: "underglass-mosaic", parameters: amount, geometry: "color", bounds: "layer", capabilities: webgpu,
      wgsl: /* wgsl */ `${turning}
        let glint = pow(1.0 - facing, 4.0) * step(0.001, turn) * 0.6;
        return vec4f(color.rgb * mix(0.4, 1.0, facing) + ${GLOW} * glint, color.a);`,
    }) },
  ],
  parameters: progress => [{ amount: progress }, { amount: progress }],
});

/** The layer is overexposed until nothing is left of it: the type burns out first, a dark panel only lifts. */
export const exposureTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "exposure",
  operations: [{ kind: "custom", definition: /* @__PURE__ */ defineEffect({
    name: "underglass-exposure", parameters: amount, geometry: "color", bounds: "layer", capabilities: webgpu,
    wgsl: /* wgsl */ `
      let gain = smoothstep(0.0, 0.8, parameters.x);
      let lit = min(color.rgb * (1.0 + 9.0 * gain) + vec3f(0.5, 0.24, 0.14) * gain * gain, vec3f(1.0));
      return vec4f(lit, color.a * (1.0 - smoothstep(0.45, 1.0, parameters.x)));`,
  }) }],
  parameters: progress => [{ amount: progress }],
});

/** Venetian blinds: 24 px slats slide out to the right, one after the other. */
export const blindsTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "blinds",
  operations: [{ kind: "custom", definition: /* @__PURE__ */ defineEffect({
    name: "underglass-blinds", parameters: amount, geometry: "displacement", bounds: "layer", capabilities: webgpu,
    wgsl: /* wgsl */ `
      let turn = fract(floor(local.y / 24.0) * 0.37);
      let gone = clamp(parameters.x * 2.0 - turn, 0.0, 1.0);
      return local - vec2f(gone * extent.x, 0.0);`,
  }) }],
  parameters: progress => [{ amount: progress }],
});

/**
 * The layer goes under water: it ripples and its colours part as it fades. The ripple runs on its own clock, so the
 * water moves however slowly the transition does.
 */
export const waterTransition = /* @__PURE__ */ defineTransitionEffect({
  name: "water",
  operations: [
    { kind: "ripple", playing: true },
    { kind: "chromatic" },
    { kind: "custom", definition: /* @__PURE__ */ defineEffect({
      name: "underglass-water-fade", parameters: amount, geometry: "color", bounds: "layer", capabilities: webgpu,
      wgsl: /* wgsl */ `return vec4f(color.rgb, color.a * (1.0 - smoothstep(0.35, 1.0, parameters.x)));`,
    }) },
  ],
  parameters: (progress): Record<string, number>[] => {
    const depth = Math.min(1, progress / 0.6), eased = depth * depth * (3 - 2 * depth);
    return [{ amplitude: 12 * eased }, { displacement: 10 * eased }, { amount: progress }];
  },
});
