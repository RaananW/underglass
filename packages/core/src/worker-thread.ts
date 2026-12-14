/**
 * Worker side of the worker compositor (`@underglass/core/worker/thread`,
 * re-exported as `@underglass/react/worker/thread`; see `docs/worker.md`). `startWorkerCompositor` runs in an application-owned module worker: it takes
 * the transferred `OffscreenCanvas`, uploads transferred element snapshots into textures and draws the
 * prebuilt compositor shader. Messages are described in `worker-protocol.ts`; the main-thread
 * controller is in `worker-controller.ts`.
 * Advanced: this entry may change in a minor release (`docs/api.md`, *Versioning and stability*).
 */
import {
  createEngine, disposeEngine, createDynamicTexture, releaseTexture, createEffectWrapper, disposeEffectWrapper,
  createEffectRenderer, disposeEffectRenderer, registerEffectRenderer, unregisterEffectRenderer,
  setEffectTexture, setEffectUniforms, setEngineSize, renderFrame, waitForGpuIdle, captureScreenshot, decodeError, startEngine, stopEngine,
  type EngineContext, type DynamicTexture2D, type EffectWrapper,
} from "@babylonjs/lite";
import {
  LAYER_BLOCK_FLOATS, WorkerSampleRing, validateWorkerProgram, validateWorkerFrame,
  type WorkerRequest, type WorkerResponse, type WorkerStats, type WorkerSnapshot,
} from "./worker-protocol.js";

// The part of the worker global scope this module uses: the message handler and `postMessage`.
interface WorkerScope {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse): void;
}
// A WebGPU queue that can upload a transferred element snapshot straight into a texture.
interface SnapshotQueue extends GPUQueue {
  drawElementImageToTexture(source: { source: WorkerSnapshot }, destination: { texture: GPUTexture }): void;
}

/**
 * Call once in the application's module worker; no DOM or engine-private API. Installs the
 * `onmessage` handler that serves `init`, `frame`, `clock`, `stats`, `lose` and `stop` requests and
 * replies with the matching `WorkerResponse`.
 */
export function startWorkerCompositor(scope: WorkerScope) {
  let engine: EngineContext | undefined, effect: EffectWrapper | undefined;
  let renderer: ReturnType<typeof createEffectRenderer> | undefined;
  let device: GPUDevice | undefined, queue: SnapshotQueue | undefined;
  let textures: DynamicTexture2D[] = [], uniforms: Float32Array | undefined, baseUniforms: Float32Array | undefined;
  // Every snapshot the worker currently owns, so none is leaked or closed twice.
  const snapshots = new Set<WorkerSnapshot>();
  let scheduled = 0, playing = false, reduced = false, stopping = false, lost = false;
  let capacity = 0, lastFrame: number | undefined, lastRAF: number | undefined, origin = 0;
  let frames = 0, uploads = 0, textureBytes = 0;
  const frameIntervals = new WorkerSampleRing();
  const frameWork = new WorkerSampleRing();
  const resources: WorkerStats["resources"] = {
    engines: 0, textures: 0, effects: 0, renderers: 0, scheduledFrames: 0, snapshots: 0,
  };
  // Builds a stats payload with full retained sample histories (advancing the incremental drain cursor).
  function fullStats(): WorkerStats {
    return {
      frames,
      uploads,
      textureBytes,
      frameIntervals: frameIntervals.snapshotAndDrain(),
      frameWork: frameWork.snapshotAndDrain(),
      resources: { ...resources },
    };
  }
  // Builds a stats payload carrying only the new samples since the previous reply (O(delta)).
  function incrementalStats(): WorkerStats {
    return {
      frames,
      uploads,
      textureBytes,
      frameIntervals: frameIntervals.drainDelta(),
      frameWork: frameWork.drainDelta(),
      resources: { ...resources },
    };
  }
  // Closes (releases) snapshots and forgets them.
  function closeSnapshots(images: Iterable<WorkerSnapshot>) {
    for (const image of [...images]) {
      snapshots.delete(image);
      try { image.close(); } catch { /* Best-effort release so remaining snapshots still close. */ }
    }
    resources.snapshots = snapshots.size;
  }
  function reply(id: number, type: WorkerResponse["type"], extra: Partial<WorkerResponse> = {}) {
    scope.postMessage({ id, type, ...extra });
  }
  // Cancels the pending animation frame; `resetClock` also forgets the frame timestamps.
  function cancel(resetClock = true) {
    if (scheduled) cancelAnimationFrame(scheduled);
    scheduled = 0;
    resources.scheduledFrames = 0;
    if (resetClock) { lastFrame = undefined; lastRAF = undefined; }
  }
  // Renders one frame: refreshes the time uniforms (zero under reduced motion), then draws.
  function draw(time = performance.now()) {
    if (!engine || !effect || !uniforms || stopping || lost) return;
    const start = performance.now();
    // Wrapped like the main renderer so f32 uniforms keep sub-frame resolution in long sessions.
    const seconds = ((time - origin) / 1000) % 1000;
    uniforms[2] = reduced ? 0 : seconds;
    // Layer blocks start at float 4 and are LAYER_BLOCK_FLOATS each; floats 12 and 13 of a block are the
    // ripple amplitude and ripple time.
    for (let slot = 0; slot < capacity; slot++) {
      uniforms[17 + slot * LAYER_BLOCK_FLOATS] = reduced ? 0 : seconds;
      uniforms[16 + slot * LAYER_BLOCK_FLOATS] = reduced ? 0 : baseUniforms![16 + slot * LAYER_BLOCK_FLOATS]!;
    }
    setEffectUniforms(effect, uniforms);
    renderFrame(engine, lastFrame === undefined ? 0 : Math.max(0, time - lastFrame) / 1000);
    lastFrame = time;
    frames++;
    frameWork.push(performance.now() - start);
  }
  // Starts the decorative animation loop when playing and not reduced; draws again every animation frame.
  function schedule() {
    if (scheduled || !playing || reduced || !uniforms || stopping || lost) return;
    resources.scheduledFrames = 1;
    scheduled = requestAnimationFrame(time => {
      scheduled = 0;
      resources.scheduledFrames = 0;
      if (lastRAF !== undefined) frameIntervals.push(time - lastRAF);
      lastRAF = time;
      try { draw(time); schedule(); }
      catch (error) { cancel(); reply(0, "error", { error: String(error) }); }
    });
  }
  // Messages are handled strictly one at a time, in arrival order, because handlers await GPU work.
  let serial = Promise.resolve();
  scope.onmessage = ({ data }) => {
    serial = serial.then(async () => {
      let frameReply: { id: number; type: "frame" | "error"; pixels?: number; error?: string } | undefined;
      let uploaded = false;
      // Own every transferred snapshot before any validation so each is closed exactly once.
      const owned: WorkerSnapshot[] = data?.type === "frame" && Array.isArray(data.images)
        ? data.images.flatMap(entry => typeof entry?.image?.close === "function" ? [entry.image] : []) : [];
      for (const image of owned) snapshots.add(image);
      resources.snapshots = snapshots.size;
      try {
        switch (data?.type) {
          case "init": {
            if (engine || stopping) throw new Error("Worker already initialized or stopped");
            validateWorkerProgram(data.program);
            capacity = data.program.capacity;
            engine = await createEngine(data.canvas);
            resources.engines = 1;
            const context = data.canvas.getContext("webgpu");
            device = context instanceof GPUCanvasContext ? context.getConfiguration()?.device : undefined;
            if (!device || typeof Reflect.get(device.queue, "drawElementImageToTexture") !== "function") {
              throw new Error("Worker native texture upload unavailable");
            }
            queue = device.queue as SnapshotQueue;
            // GPU errors and device loss after init are reported unprompted with request ID 0.
            device.addEventListener("uncapturederror", event => {
              cancel();
              reply(0, "error", { error: `Worker GPU validation: ${event.error.message}` });
            });
            void device.lost.then(info => {
              lost = true;
              cancel();
              if (stopping) return;
              reply(0, "lost", { error: `${info.reason}: ${info.message}` });
            });
            effect = createEffectWrapper(engine, { name: "prebuilt-worker-compositor", ...data.program.shader });
            resources.effects = 1;
            // One texture and sampler pair per layer slot, named to match the prebuilt shader's bindings.
            // Textures start at 1x1 and are replaced when a snapshot of another size arrives.
            for (let slot = 0; slot < capacity; slot++) {
              const texture = createDynamicTexture(engine, 1, 1, { minFilter: "nearest", magFilter: "nearest" });
              textures.push(texture);
              setEffectTexture(effect, `layer${slot}`, texture);
            }
            resources.textures = textures.length;
            textureBytes = textures.length * 4;
            renderer = createEffectRenderer(engine, effect);
            registerEffectRenderer(renderer);
            resources.renderers = 1;
            origin = performance.now();
            reply(data.id, "ready", { stats: fullStats() });
            break;
          }
          case "frame": {
            if (!engine || !effect || !queue || !device || stopping || lost) throw new Error("Worker not ready for snapshots");
            validateWorkerFrame(data, capacity, device.limits.maxTextureDimension2D);
            // Pause drawing while textures are replaced and uploaded, then resume with the new uniforms.
            cancel(false);
            unregisterEffectRenderer(renderer!);
            setEngineSize(engine, data.width, data.height);
            // Batch all layer texture resizes behind a single GPU idle fence before any upload runs.
            const resizes = data.images.filter(image => {
              const texture = textures[image.slot]!;
              return texture.texture.width !== image.width || texture.texture.height !== image.height;
            });
            if (resizes.length) {
              await waitForGpuIdle(engine);
              for (const image of resizes) {
                const previous = textures[image.slot]!;
                // Create and bind the replacement first: a failure must not leave a released texture in the slot table.
                const replacement = createDynamicTexture(engine, image.width, image.height, { minFilter: "nearest", magFilter: "nearest" });
                try {
                  setEffectTexture(effect, `layer${image.slot}`, replacement);
                } catch (error) {
                  releaseTexture(replacement);
                  throw error;
                }
                textures[image.slot] = replacement;
                releaseTexture(previous);
                textureBytes += (replacement.texture.width * replacement.texture.height - previous.texture.width * previous.texture.height) * 4;
              }
            }
            for (const image of data.images) {
              uploaded = true;
              queue.drawElementImageToTexture({ source: image.image }, { texture: textures[image.slot]!.texture });
              uploads++;
            }
            baseUniforms = data.uniforms;
            if (!uniforms || uniforms.length !== baseUniforms.length) uniforms = baseUniforms.slice();
            else uniforms.set(baseUniforms);
            registerEffectRenderer(renderer!);
            draw();
            // A first real readback is part of admission, never the steady-state benchmark.
            let pixels: number | undefined;
            if (data.probe) {
              let timer: ReturnType<typeof setTimeout> | undefined;
              const capture = captureScreenshot(engine);
              void capture.catch(() => undefined);
              startEngine(engine);
              resources.scheduledFrames = 1;
              let shot;
              try {
                shot = await Promise.race([capture, new Promise<never>((_, reject) => {
                  timer = setTimeout(() => reject(new Error("Worker functional readback timed out")), 5000);
                })]);
              } finally {
                clearTimeout(timer);
                stopEngine(engine);
                resources.scheduledFrames = 0;
              }
              // The probe layer is a solid 8x8 square at the origin; its pixel at (2, 2) must be that colour.
              const pixel = [...shot.data.slice((2 * shot.width + 2) * 4, (2 * shot.width + 2) * 4 + 4)];
              if (pixel.some((value, index) => Math.abs(value - [240, 30, 60, 255][index]!) > 2)) {
                throw new Error(`Worker functional capture probe failed: ${pixel}`);
              }
              pixels = 1;
            }
            frameReply = { id: data.id, type: "frame", pixels };
            schedule();
            break;
          }
          case "clock":
            playing = data.playing; reduced = data.reduced;
            cancel(); draw(); schedule();
            reply(data.id, "clock");
            break;
          case "stats":
            reply(data.id, "stats", data.incremental
              ? { stats: incrementalStats(), statsIncremental: true }
              : { stats: fullStats() });
            break;
          case "lose":
            if (!device) throw new Error("Worker device unavailable");
            device.destroy();
            reply(data.id, "stats", { stats: fullStats() });
            break;
          default:
            throw new Error(`Unknown worker message type: ${String((data as { type?: unknown } | undefined)?.type)}`);
          case "stop":
            stopping = true;
            cancel();
            try {
              if (engine && !lost) await waitForGpuIdle(engine);
            } catch {
              // A rejected queue fence (e.g. device loss) has settled; still release all worker resources.
            }
            closeSnapshots(snapshots);
            if (renderer) { unregisterEffectRenderer(renderer); disposeEffectRenderer(renderer); }
            if (effect) disposeEffectWrapper(effect);
            for (const texture of textures) releaseTexture(texture);
            if (engine) disposeEngine(engine);
            textures = []; uniforms = undefined; baseUniforms = undefined;
            engine = undefined; effect = undefined; renderer = undefined; device = undefined; queue = undefined;
            textureBytes = 0;
            for (const key of Object.keys(resources) as (keyof WorkerStats["resources"])[]) resources[key] = 0;
            reply(data.id, "stopped", { stats: fullStats() });
            break;
        }
      } catch (error) {
        // A failed frame is answered after its snapshots are released (below); others reply at once.
        cancel();
        if (data?.type === "frame") frameReply = { id: data.id, type: "error", error: decodeError(error) };
        else reply(data?.id ?? 0, "error", { error: decodeError(error) });
      } finally {
        if (data?.type === "frame") {
          // Release transferred native captures only after their submitted GPU work.
          try {
            if (uploaded && engine && !lost) await waitForGpuIdle(engine);
          } catch (error) {
            cancel();
            if (!frameReply || frameReply.type !== "error") {
              frameReply = { id: data.id, type: "error", error: decodeError(error) };
            }
          } finally {
            closeSnapshots(owned);
          }
        }
      }
      if (frameReply) {
        scope.postMessage({ ...frameReply, stats: incrementalStats(), statsIncremental: true });
      }
    }).catch(error => {
      cancel();
      reply(0, "error", { error: `Worker message cleanup failed: ${decodeError(error)}` });
    });
  };
}
