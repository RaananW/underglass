---
"@underglass/core": patch
---

A React commit that changes only content inside a layer is now drawn once instead of twice. The commit's reconcile used to ask for
a draw of the pixels already on screen, and the paint that uploads the new capture then drew again. The reconcile now asks for a
draw only when it applied or cleared native geometry, so typing into a native input costs one draw per character.
