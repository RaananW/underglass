---
"@underglass/core": patch
---

A GPU frame now measures the frame size and each layer's matrix and clip once, rather than in every step that asks
for them (the presentation policy, the native hit geometry, the uniforms, the lights and the instrument pass). The
measurement lives for one frame's policy pass and draw only, and a reconcile, a resize, a scroll or a transform
write in between measures again. On a page of 8 layers at 2 device pixels per pixel, the frame's size is read 2
times a frame instead of 86, and a frame's work costs about 13% less (mean 1.6 ms instead of 1.85 ms at a 4x CPU
slowdown).
