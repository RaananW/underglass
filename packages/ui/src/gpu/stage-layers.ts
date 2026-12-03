/**
 * The Scene level's decorative layers of `attachStrataGpu` (Phase 5): the lit backdrop behind the panels and the particle layer in front of them
 * while a `burst()` runs, and the physics step of the particles. Each is a hidden, inert layer of the stage's size, enrolled as decorative and
 * given a stage scene (rendering model 2C).
 */
import type { StageScene } from "../tokens/stage.ts";
import { advance, asParticle, launch, type BurstOptions, type Confetto } from "./scene.ts";
import type { StrataGpuController, StrataGpuOptions } from "./index.ts";
import { reader } from "./read.ts";

/** What the stage layers need of `attachStrataGpu`. */
export interface StageLayersDeps {
  controller: Pick<StrataGpuController, "enroll" | "setMaterial">;
  root: HTMLElement;
  options: Pick<StrataGpuOptions, "backdrop">;
  /** Whether the stage is at the Scene level now: presenting, and neither the page nor the adjust policy lowers it. */
  sceneLevel: () => boolean;
  /** Whether the helper has been detached. */
  detached: () => boolean;
}

export interface StageLayers {
  presentBackdrop(): void;
  withdrawBackdrop(): void;
  /** Ends the particle layer and resolves every pending burst. */
  endParticles(): void;
  /** Bursts confetti from an element's centre (or a stage point) over the UI (`StrataGpu.burst`). */
  burst(origin: Element | [number, number], options?: BurstOptions): Promise<void>;
  /** Releases the particles, then the backdrop. */
  dispose(): void;
}

export function createStageLayers({ controller, root, options, sceneLevel, detached }: StageLayersDeps): StageLayers {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  type StageLayer = { element: HTMLElement; release: () => void; handle?: ReturnType<StrataGpuController["setMaterial"]>; scene?: string };
  let backdrop: StageLayer | undefined, particles: (StageLayer & { confetti: Confetto[]; done: (() => void)[]; last: number; frame: number }) | undefined;
  /** A decorative, inert, hidden layer of the stage's size, added to the root and enrolled now. */
  function stageLayer(id: string, first: boolean): StageLayer | undefined {
    const element = document.createElement("div");
    element.className = "ug-stage-layer";
    element.id = id;
    element.inert = true;
    element.setAttribute("aria-hidden", "true");
    if (first) root.prepend(element); else root.append(element);
    try { return { element, release: controller.enroll(element, { id, decorative: true }) }; }
    catch (error) { element.remove(); console.warn(`Strata GPU: the ${id} layer was not enrolled: ${String(error)}`); return undefined; }
  }
  /** Lets a stage layer go now, then removes it: a presented layer is never removed while enrolled. */
  function dropLayer(layer: StageLayer) {
    layer.handle?.cancel(); layer.release(); layer.element.remove();
  }
  /** The stage scene for a stage layer: the application's light and camera, centred on the stage. */
  function stageScene(layer: HTMLElement, extra: Partial<StageScene>): StageScene {
    const tokens = reader(root);
    const width = layer.offsetWidth, height = layer.offsetHeight;
    return { format: "strata-stage", version: 3, extent: { width, height },
      light: { azimuth: tokens.number("light.azimuth", 323), elevation: tokens.number("light.elevation", 41) },
      camera: { distance: tokens.number("camera.distance", 1600), vanish: [width / 2, height / 2] }, particles: [], ...extra };
  }
  function setStage(layer: StageLayer, scene: StageScene) {
    const key = JSON.stringify(scene);
    if (layer.scene === key) return;
    try {
      if (layer.handle) layer.handle.update(scene);
      else {
        layer.handle = controller.setMaterial(layer.element.id,
          { kind: "stage", scene, bounds: "layer", interaction: "material", media: "identity", fallback: "static" });
      }
      layer.scene = key;
    } catch { layer.scene = undefined; }
  }
  function presentBackdrop() {
    backdrop ??= stageLayer("strata-backdrop", true);
    if (!backdrop) return;
    const tokens = reader(root), settings = options.backdrop ?? {};
    setStage(backdrop, stageScene(backdrop.element, {
      backdrop: { colour: tokens.colour("stage"), pool: settings.pool ?? 0.5, vignette: settings.vignette ?? 0.35,
        ...(settings.tint ? { tint: settings.tint, tintStrength: settings.tintStrength ?? 0.1 } : {}) },
    }));
  }
  function withdrawBackdrop() {
    if (!backdrop) return;
    dropLayer(backdrop);
    backdrop = undefined;
  }
  function endParticles() {
    if (!particles) return;
    cancelAnimationFrame(particles.frame);
    dropLayer(particles);
    for (const resolve of particles.done) resolve();
    particles = undefined;
  }
  /** One physics step and one scene per frame, until the last particle has gone. */
  function stepParticles(now: number) {
    if (!particles) return;
    particles.confetti = advance(particles.confetti, (now - particles.last) / 1000, particles.element.offsetHeight - 6);
    particles.last = now;
    if (!particles.confetti.length || !sceneLevel()) { endParticles(); return; }
    setStage(particles, stageScene(particles.element, { particles: particles.confetti.slice(-256).map(asParticle) }));
    particles.frame = requestAnimationFrame(stepParticles);
  }
  function burst(origin: Element | [number, number], burstOptions: BurstOptions = {}): Promise<void> {
    if (detached() || reduced.matches || !sceneLevel()) return Promise.resolve();
    if (!particles) {
      const layer = stageLayer("strata-particles", false);
      if (!layer) return Promise.resolve();
      particles = { ...layer, confetti: [], done: [], last: performance.now(), frame: 0 };
      particles.frame = requestAnimationFrame(stepParticles);
    }
    const box = particles.element.getBoundingClientRect();
    const [x, y] = Array.isArray(origin) ? origin : (() => {
      const rect = origin.getBoundingClientRect();
      return [rect.left + rect.width / 2 - box.left, rect.top + rect.height / 2 - box.top];
    })();
    const tokens = reader(root);
    const colours = burstOptions.colours
      ?? ["accent", "success", "warning", "danger", "info"].map(role => tokens.colour(role)).filter(colour => colour !== "#000000");
    particles.confetti.push(...launch(x, y, colours, burstOptions));
    return new Promise(resolve => particles!.done.push(resolve));
  }
  return { presentBackdrop, withdrawBackdrop, endParticles, burst, dispose: () => { endParticles(); withdrawBackdrop(); } };
}
