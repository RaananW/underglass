---
"@underglass/core": patch
---

Optimize `@underglass/core` worker frame throughput and memory by replacing per-frame stats history cloning with bounded `Float64Array` ring buffers and incremental frame ACK deltas, deferring mailbox `ImageBitmap` capture until the in-flight worker slot opens, and batching multi-layer texture resize replacements behind a single `waitForGpuIdle()` fence.
