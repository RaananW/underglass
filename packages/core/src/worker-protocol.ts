/**
 * Message and validation types shared by the main-thread controller (`worker-controller.ts`) and
 * the worker (`worker-thread.ts`) of the worker compositor (see `docs/worker.md`).
 * The controller validates the prebuilt program when it is mounted; the worker validates the program on
 * `init` and each frame, so a malformed message is refused before it reaches the GPU.
 */
import type { EffectWrapperOptions } from "@babylonjs/lite";
import type { ElementSnapshot } from "./native.js";
import { LAYER_BLOCK_FLOATS, LAYER_CLIP_OFFSET, LAYER_PROJECTIVE_OFFSET } from "./compiled.js";

export { LAYER_BLOCK_FLOATS };
/** Pixels a worker surface, a worker frame and each of its snapshots may have at most. */
export const WORKER_MAX_PIXELS = 2_000_000;
/** Maximum number of frame interval and frame work samples retained in worker stats histories. */
export const WORKER_STATS_HISTORY_LIMIT = 20_000;

/**
 * Fixed-capacity ring buffer of numeric timing samples (`Float64Array` backing, grown geometrically
 * up to `capacity`). Provides O(1) append without `Array.shift()`, O(delta) draining of newly
 * appended samples since the previous drain, and O(length) materialization to chronological arrays.
 */
export class WorkerSampleRing {
  private readonly capacity: number;
  private buffer: Float64Array | undefined;
  // `head` stays 0 while `count < capacity`; once full, `head` points to the oldest entry.
  private head = 0;
  private count = 0;
  private totalWritten = 0;
  private drainedAt = 0;

  constructor(capacity = WORKER_STATS_HISTORY_LIMIT) {
    if (!Number.isInteger(capacity) || capacity < 1) throw new Error("Invalid sample ring capacity");
    this.capacity = capacity;
  }

  get length(): number {
    return this.count;
  }

  push(value: number): void {
    if (this.count < this.capacity) {
      let buffer = this.buffer;
      if (!buffer) {
        buffer = this.buffer = new Float64Array(Math.min(256, this.capacity));
      } else if (this.count === buffer.length) {
        const grown = new Float64Array(Math.min(buffer.length * 2, this.capacity));
        grown.set(buffer);
        buffer = this.buffer = grown;
      }
      buffer[this.count++] = value;
    } else {
      this.buffer![this.head] = value;
      this.head = (this.head + 1) % this.capacity;
    }
    this.totalWritten++;
  }

  pushAll(values: ArrayLike<number>): void {
    const len = values.length;
    if (!len) return;
    const start = len > this.capacity ? len - this.capacity : 0;
    for (let i = start; i < len; i++) this.push(values[i]!);
  }

  replace(values: ArrayLike<number>): void {
    this.clear();
    this.pushAll(values);
  }

  clear(): void {
    this.buffer = undefined;
    this.head = 0;
    this.count = 0;
    this.totalWritten = 0;
    this.drainedAt = 0;
  }

  /** Returns only samples pushed since the previous drain/snapshot and advances the drain cursor. */
  drainDelta(): number[] {
    const unwritten = this.totalWritten - this.drainedAt;
    this.drainedAt = this.totalWritten;
    if (unwritten <= 0 || !this.buffer || this.count === 0) return [];
    const n = Math.min(unwritten, this.count);
    const result = new Array<number>(n);
    if (this.count < this.capacity) {
      const start = this.count - n;
      for (let i = 0; i < n; i++) result[i] = this.buffer[start + i]!;
    } else {
      const start = (this.head + this.capacity - n) % this.capacity;
      const firstLen = Math.min(n, this.capacity - start);
      for (let i = 0; i < firstLen; i++) result[i] = this.buffer[start + i]!;
      for (let i = firstLen; i < n; i++) result[i] = this.buffer[i - firstLen]!;
    }
    return result;
  }

  /** Returns all retained samples in chronological order as a fresh `number[]`. */
  toArray(): number[] {
    if (!this.buffer || this.count === 0) return [];
    const result = new Array<number>(this.count);
    if (this.count < this.capacity) {
      for (let i = 0; i < this.count; i++) result[i] = this.buffer[i]!;
    } else {
      const firstLen = this.capacity - this.head;
      for (let i = 0; i < firstLen; i++) result[i] = this.buffer[this.head + i]!;
      for (let i = firstLen; i < this.capacity; i++) result[i] = this.buffer[i - firstLen]!;
    }
    return result;
  }

  /** Returns all retained samples in chronological order and advances the drain cursor. */
  snapshotAndDrain(): number[] {
    this.drainedAt = this.totalWritten;
    return this.toArray();
  }
}

/**
 * Prebuilt compositor shader for the worker, generated at build time by `workerCompositorProgram`.
 * `capacity` layers use `capacity * 2 + 1` bindings: a texture and sampler per layer, then one uniform.
 */
export interface WorkerProgram {
  version: 1;
  capacity: number;
  shader: Pick<EffectWrapperOptions, "fragmentWGSL" | "bindings">;
}
/** Decorative animation presets the worker can run on a layer. */
export type WorkerAnimation = "none" | "opacity" | "ripple";
// The transferable ElementImage (HTML-in-Canvas) is not yet in TypeScript's Transferable union.
export type WorkerSnapshot = ElementSnapshot & Transferable;
/**
 * One frame sent to the worker. `uniforms` is the compositor uniform block (4 header floats plus
 * `LAYER_BLOCK_FLOATS` per layer); `images` are the freshly captured layer snapshots to upload, which are transferred
 * to the worker. `probe` marks an admission probe frame.
 */
export interface WorkerFrame {
  type: "frame";
  id: number;
  width: number;
  height: number;
  uniforms: Float32Array;
  probe?: boolean;
  images: { slot: number; width: number; height: number; image: WorkerSnapshot }[];
}
/** Messages from the main thread to the worker; `id` correlates the worker's response. */
export type WorkerRequest =
  | { type: "init"; id: number; canvas: OffscreenCanvas; program: WorkerProgram }
  | WorkerFrame
  | { type: "clock"; id: number; playing: boolean; reduced: boolean }
  | { type: "stats"; id: number; incremental?: boolean }
  | { type: "stop" | "lose"; id: number };
/** Counters the worker reports for diagnostics; `resources` counts the resources it currently holds. */
export interface WorkerStats {
  frames: number;
  uploads: number;
  textureBytes: number;
  frameIntervals: number[];
  frameWork: number[];
  resources: { engines: number; textures: number; effects: number; renderers: number; scheduledFrames: number; snapshots: number };
}
/** Messages from the worker to the main thread: replies carry the request `id`; unprompted `error`/`lost` messages use `0`. */
export interface WorkerResponse {
  id: number;
  type: "ready" | "frame" | "clock" | "stats" | "stopped" | "error" | "lost";
  stats?: WorkerStats;
  /**
   * When true, `stats.frameIntervals` and `stats.frameWork` hold only the samples recorded since
   * the previous stats reply; scalar counters and `resources` always hold current totals.
   */
  statsIncremental?: boolean;
  error?: string;
  pixels?: number;
}
/**
 * Throws unless `program` has the expected version, a capacity of 1..8, a bounded shader source and
 * exactly the binding layout the compositor shader declares (texture and sampler per layer, then
 * the uniform block).
 */
export function validateWorkerProgram(program: WorkerProgram) {
  if (!program || program.version !== 1 || !Number.isInteger(program.capacity) || program.capacity < 1 || program.capacity > 8
    || !program.shader || typeof program.shader.fragmentWGSL !== "string" || !program.shader.fragmentWGSL.length
    || program.shader.fragmentWGSL.length > 200_000 || !Array.isArray(program.shader.bindings)
    || program.shader.bindings.length !== program.capacity * 2 + 1) throw new Error("Invalid prebuilt worker program");
  for (let slot = 0; slot < program.capacity; slot++) {
    const texture = program.shader.bindings[slot * 2]!, sampler = program.shader.bindings[slot * 2 + 1]!;
    if (!texture || texture.kind !== "texture" || texture.binding !== slot * 2 || texture.name !== `layer${slot}`
      || !sampler || sampler.kind !== "sampler" || sampler.binding !== slot * 2 + 1 || sampler.textureBinding !== `layer${slot}`) {
      throw new Error("Invalid worker texture bindings");
    }
  }
  const uniform = program.shader.bindings.at(-1)!;
  if (!uniform || uniform.kind !== "uniform" || uniform.binding !== program.capacity * 2
    || uniform.uniformByteLength !== (4 + program.capacity * LAYER_BLOCK_FLOATS) * 4) throw new Error("Invalid worker uniform layout");
}
/**
 * Throws unless `frame` is within bounds: integer sizes up to `maxDimension` and 2,000,000 pixels,
 * a finite uniform block of the right length for `capacity`, and unique in-range snapshot slots
 * each carrying a closable image.
 */
export function validateWorkerFrame(frame: WorkerFrame, capacity: number, maxDimension: number) {
  if (![frame.width, frame.height].every(value => Number.isInteger(value) && value > 0 && value <= maxDimension)
    || frame.width * frame.height > WORKER_MAX_PIXELS || !(frame.uniforms instanceof Float32Array)
    || frame.uniforms.length !== 4 + capacity * LAYER_BLOCK_FLOATS || !frame.uniforms.every(Number.isFinite)
    || frame.uniforms[0]! <= 0 || !Array.isArray(frame.images) || frame.images.length > capacity) {
    throw new Error("Invalid bounded worker frame");
  }
  const slots = new Set<number>();
  for (const image of frame.images) {
    if (!Number.isInteger(image.slot) || image.slot < 0 || image.slot >= capacity || slots.has(image.slot)
      || ![image.width, image.height].every(value => Number.isInteger(value) && value > 0 && value <= maxDimension)
      || image.width * image.height > WORKER_MAX_PIXELS || typeof image.image?.close !== "function") throw new Error("Invalid worker snapshot");
    slots.add(image.slot);
  }
}
/**
 * Writes one worker layer into the frame's uniform block at `slot` (after the 4 header floats): the inverse of the
 * translation to (`x`, `y`) with the captured texels per CSS pixel, the extent, opacity 1, the opacity-preset selector
 * (1, or -1 for none), the ripple amplitude, the captured pixel size, the clip (the whole extent) and the inverse's
 * projective row. Worker layers are never tilted. The admission probe and every published frame use it.
 */
export function writeWorkerLayer(uniforms: Float32Array, slot: number, x: number, y: number, width: number, height: number,
  capturedWidth: number, capturedHeight: number, preset: number, ripple: number) {
  const at = 4 + slot * LAYER_BLOCK_FLOATS;
  uniforms.set([1, 0, -x, capturedWidth / width, 0, 1, -y, capturedHeight / height, width, height, 1, preset, ripple, 0, capturedWidth, capturedHeight], at);
  uniforms.set([0, 0, width, height], at + LAYER_CLIP_OFFSET);
  uniforms.set([0, 0, 1, 0], at + LAYER_PROJECTIVE_OFFSET);
}
