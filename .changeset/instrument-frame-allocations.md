---
"@underglass/core": patch
---

The Instrument pass does less work per frame: the shader materials' uniforms are written only when the values they come from change, the placement, hidden-object and composite checks compare numbers instead of building strings, the world matrix and the effect and material uniforms are written into reused arrays, and the budget checks moved into two pure, unit-tested functions. Nothing visible changes.
