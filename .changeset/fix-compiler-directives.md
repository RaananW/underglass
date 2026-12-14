---
"@underglass/css-compiler": patch
---

Fix the Vite plugin placing its compiled programs before `"use client"`, `"use server"` or a directive that follows a comment when a chunk uses them more than once, which turned the directive off.
