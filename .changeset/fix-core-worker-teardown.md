---
"@underglass/core": patch
---

Fix worker compositor teardown deadlocks on hidden tabs and faulted workers, close snapshots and reply cleanly when `waitForGpuIdle()` rejects in the worker thread, close untransferred admission-probe snapshots on error, and reset the `paintRequested` latch after failed or suspended paints.
