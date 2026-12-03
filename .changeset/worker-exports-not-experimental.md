---
"@underglass/core": minor
"@underglass/react": minor
---

The worker compositor is no longer called experimental. `@underglass/core` and `@underglass/react` export it at the new paths `/worker` and `/worker/thread`, which are the documented names from now on. The old `/experimental-worker` and `/experimental-worker/thread` paths are deprecated aliases: they keep working and resolve to the same modules as the new paths (one file each, so a program that imports both gets one `WorkerCanvasController` class, not two). Switch the import path at your convenience; the aliases will go in a later breaking release. The diagnostic reasons of the worker backend lost the word "Experimental": `Worker backend; explicit enable required` and `Worker GPU; fixed native geometry; decorative animation only` replace the old texts, so code that matches the old strings must follow.
