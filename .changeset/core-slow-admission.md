---
"@underglass/core": patch
---

A slow GPU no longer leaves the page in DOM mode. Starting GPU gave up when its check or its first shaders took over 1.5 seconds, as they can on a busy machine or a slow device. Now `state().reason` reports "GPU admission slow", the ordinary DOM stays presented and GPU starts when the work is done; only a GPU that gives no answer for 15 seconds still fails. `state().metrics.admission.slowSteps` counts the slow steps.
