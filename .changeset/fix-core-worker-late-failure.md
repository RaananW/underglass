---
"@underglass/core": patch
---

Fix the worker compositor staying in `restoring` mode when its worker reports a failure while the controller is stopping, after the original DOM is already back.
